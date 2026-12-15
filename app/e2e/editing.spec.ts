import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { radio, CLEAR, INK } from '../../prototype/test/radio.ts'
import { analyze, originalStyle } from '../../prototype/src/lib/core/pipeline.ts'
import { decodeImage, encodePng } from '../../prototype/src/lib/decode.ts'

// Phones keep Details in the More menu.
async function openDetails(page: Page) {
  const details = page.getByRole('button', { name: 'Details', exact: true })
  if (await details.isVisible()) return details.click()
  await page.getByRole('button', { name: 'More', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Details' }).click()
}

// A continuous ramp without a grid (it opens at a starting size), or exact blocks for auto-sized replacements.
function gradient(name: string, block = 1) {
  const width = 64, height = 64, data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const u = x - x % block, v = y - y % block
    data.set([u * 4, v * 4, 255 - u - v, 255], (y * width + x) * 4)
  }
  const image = { width, height, data }
  const buffer = Buffer.from(encodePng(image))
  if (block === 1) expect(analyze(image, {}, buffer).grid.class).toBe('none')
  return { name, mimeType: 'image/png', buffer }
}

async function openRaster(page: Page) {
  await page.goto('/')
  await page.locator('input[type=file]').setInputFiles(gradient('ramp.png'))
  const width = page.getByRole('spinbutton', { name: 'Width' })
  const height = page.getByRole('spinbutton', { name: 'Height' })
  const save = page.locator('#save')
  await expect(width).toHaveValue('64') // never above the picture
  await expect(height).toHaveValue('64')
  await expect(save).toBeEnabled()
  return { width, height, save }
}

async function savePng(page: Page, width: number, height: number) {
  return (await saveImage(page, width, height)).name
}

async function saveImage(page: Page, width: number, height: number) {
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#save').click()])
  const { img } = await decodeImage(await readFile(await download.path()), 'image/png')
  expect([img.width, img.height]).toEqual([width, height])
  return { name: download.suggestedFilename(), img }
}

test('unlinked dimensions change on their own and an invalid edit blocks stale PNG and recipe saves', async ({ page }) => {
  const { width, height, save } = await openRaster(page)
  await page.getByRole('button', { name: 'Keep shape' }).click()
  await width.fill('37')
  await expect(height).toHaveValue('64')
  await height.fill('53')
  await height.press('Enter')
  await expect(page.getByRole('img', { name: /^Pixel art, 37 by 53 pixels/ })).toBeVisible()
  await expect(save).toBeEnabled()

  const downloads: string[] = []
  page.on('download', file => downloads.push(file.suggestedFilename()))
  await width.fill('1025')
  await expect(width).toHaveAttribute('aria-invalid', 'true')
  await expect(save).toBeDisabled()
  // An aria-disabled button still receives clicks. Exercise its guard, bypassing Playwright's check.
  await save.dispatchEvent('click')
  await openDetails(page)
  await expect(page.getByRole('button', { name: 'Save recipe (.json)' })).toBeDisabled()
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await width.fill('37')
  await width.press('Enter')
  await expect(height).toHaveValue('53')
  const name = await savePng(page, 37, 53)
  expect(downloads).toEqual([name])
})

test('a manual grid sets the size, and dropping it returns to the starting size', async ({ page }) => {
  const { width, height, save } = await openRaster(page)
  await expect(page.locator('#grid-state')).toContainText('No pixel grid found')
  await page.locator('#grid-toggle').click()
  const across = page.getByRole('spinbutton', { name: 'Across' })
  const down = page.getByRole('spinbutton', { name: 'Down' })
  await across.fill('16')
  await expect(down).toHaveValue('16') // squares stay square
  await page.locator('#grid-override').getByRole('button', { name: 'Keep shape' }).click()
  await down.fill('8')
  await down.press('Enter')
  await expect(save).toHaveAccessibleName('Save PNG · 16 × 8')
  await expect(save).toBeEnabled()
  await openDetails(page)
  const [recipe] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Save recipe (.json)' }).click(),
  ])
  const json = await readFile(await recipe.path(), 'utf8')
  expect(JSON.parse(json)).toMatchObject({
    grid: { cols: 16, rows: 8, source: 'override' },
    options: { manualPeriod: [4, 8] },
  })
  await page.getByRole('button', { name: 'Close', exact: true }).click()

  await across.fill('65')
  await expect(across).toHaveAttribute('aria-invalid', 'true')
  await expect(save).toBeDisabled()
  await page.getByRole('button', { name: 'Stop using this grid' }).click()
  await expect(width).toHaveValue('64')
  await expect(height).toHaveValue('64')
  await expect(save).toHaveAccessibleName('Save PNG · 64 × 64')
  await expect(save).toBeEnabled()
})

test('failed replacement keeps enlargement and the newest successful file wins at 1×', async ({ page }) => {
  await page.goto('/')
  const picker = page.locator('input[type=file]')
  await picker.setInputFiles(gradient('first.png', 4))
  await expect(page.getByRole('img', { name: /^Pixel art, 16 by 16 pixels/ })).toBeVisible()
  const scale = page.getByRole('group', { name: 'Enlarge' })
  if (!await scale.isVisible()) await page.getByRole('button', { name: /^Save options,/ }).click()
  await scale.getByRole('button', { name: '4×', exact: true }).click()
  await picker.setInputFiles({ name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('invalid') })
  await expect(page.getByRole('alert')).toContainText('broken.png')
  expect(await savePng(page, 64, 64)).toMatch(/^first-.*-16x16@4x\.png$/)

  // Hold only the older read. Awaiting its own promise on release lets openFile resume before we save.
  const release = await page.evaluateHandle(() => {
    const read = File.prototype.arrayBuffer
    let resume: () => void
    const hold = new Promise<void>(resolve => { resume = resolve })
    let pending: Promise<ArrayBuffer> | undefined
    File.prototype.arrayBuffer = function () {
      if (this.name !== 'slow.png') return read.call(this)
      pending = hold.then(() => read.call(this))
      return pending
    }
    return async () => {
      if (!pending) throw new Error('The delayed file was never read')
      resume()
      await pending
    }
  })
  await picker.setInputFiles(gradient('slow.png'))
  await picker.setInputFiles(gradient('latest.png', 2))
  const latest = page.getByRole('img', { name: /^Pixel art, 32 by 32 pixels/ })
  await expect(latest).toBeVisible()
  await release.evaluate(finish => finish())
  await expect(latest).toBeVisible()
  expect(await savePng(page, 32, 32)).toMatch(/^latest-.*-32x32\.png$/)
})

test('a replacement worker failure restores the previous image and enlargement', async ({ page }) => {
  await page.goto('/')
  const picker = page.locator('input[type=file]')
  await picker.setInputFiles(gradient('kept.png', 4))
  await expect(page.locator('#save')).toBeEnabled()
  await page.getByRole('button', { name: /^Save options,/ }).click()
  await page.getByRole('button', { name: '2×', exact: true }).click()

  // Interrupt exactly the next worker's opening job. Subsequent exports and edits use real workers.
  await page.evaluate(() => {
    const post = Worker.prototype.postMessage
    Worker.prototype.postMessage = function (this: Worker) {
      Worker.prototype.postMessage = post
      queueMicrotask(() => this.dispatchEvent(new ErrorEvent('error', { cancelable: true })))
    }
  })
  await picker.setInputFiles(gradient('interrupted.png', 2))
  await expect(page.getByRole('alert')).toContainText('Opening interrupted.png was interrupted')
  await expect(page.getByRole('img', { name: /^Pixel art, 16 by 16 pixels/ })).toBeVisible()
  expect(await savePng(page, 32, 32)).toMatch(/^kept-.*-16x16@2x\.png$/)
  await page.getByRole('button', { name: 'Dismiss' }).click()
  await picker.setInputFiles(gradient('retry.png', 2))
  await expect(page.locator('#save')).toHaveAccessibleName('Save PNG · 32 × 32')
  expect(await savePng(page, 32, 32)).toMatch(/^retry-.*-32x32\.png$/)
})

test('an enlargement that finishes after a scale change cannot download stale pixels', async ({ page }) => {
  await page.goto('/')
  await page.locator('input[type=file]').setInputFiles(gradient('enlarged.png', 4))
  await expect(page.locator('#save')).toBeEnabled()
  await page.getByRole('button', { name: /^Save options,/ }).click()
  await page.getByRole('button', { name: '2×', exact: true }).click()
  const downloads: string[] = []
  page.on('download', file => downloads.push(file.suggestedFilename()))
  const release = await page.evaluateHandle(() => {
    const post = Worker.prototype.postMessage
    let send: (() => void) | undefined
    Worker.prototype.postMessage = function (this: Worker, message: unknown) {
      Worker.prototype.postMessage = post
      send = () => this.postMessage(message)
    }
    return () => {
      if (!send) throw new Error('Export was never requested')
      send()
    }
  })
  await page.locator('#save').click()
  await page.getByRole('button', { name: /^Save options,/ }).click()
  await page.getByRole('group', { name: 'Enlarge' }).getByRole('button', { name: '1×' }).click()
  await release.evaluate(send => send())
  await expect(page.getByRole('status')).toContainText('changed during export')
  const name = await savePng(page, 16, 16)
  expect(downloads).toEqual([name])
})

test('animated input uses the same still for comparison and conversion', async ({ page }) => {
  await page.goto('/')
  // A one-pixel GIF89a with two frames, red then blue.
  const frame = (code: number) => [
    0x21, 0xf9, 4, 0, 5, 0, 0, 0,
    0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, code, 1, 0,
  ]
  const buffer = Buffer.from([
    ...Buffer.from('GIF89a'), 1, 0, 1, 0, 0x80, 0, 0, 255, 0, 0, 0, 0, 255,
    ...frame(0x44), ...frame(0x4c), 0x3b,
  ])
  const sources = await page.evaluateHandle(() => {
    const create = URL.createObjectURL
    const types = new Map<string, string>()
    URL.createObjectURL = obj => {
      const url = create(obj)
      if (obj instanceof Blob) types.set(url, obj.type)
      return url
    }
    return types
  })
  await page.locator('input[type=file]').setInputFiles({ name: 'animated.gif', mimeType: 'image/gif', buffer })
  await expect(page.getByRole('button', { name: /Image and examples, animated.gif/ })).toBeVisible()
  const save = page.locator('#save')
  const size = page.getByRole('spinbutton', { name: 'Width' })
  await size.fill('1')
  await size.press('Enter')
  await expect(save).toBeEnabled()
  await page.getByRole('button', { name: 'Before', exact: true }).click()
  const src = await page.getByRole('img', { name: /^Original image/ }).getAttribute('src')
  expect(await sources.evaluate((types, url) => types.get(url!), src)).toBe('image/png')
  const [download] = await Promise.all([page.waitForEvent('download'), save.click()])
  const { img } = await decodeImage(await readFile(await download.path()), 'image/png')
  expect(Array.from(img.data)).toEqual([255, 0, 0, 255])
  await openDetails(page)
  await expect(page.getByRole('dialog')).toContainText('Only the first frame is used.')
})

async function showStyles(page: Page) {
  if (!await page.locator('.styles').isVisible()) await page.getByRole('button', { name: 'Style', exact: true }).click()
  await expect(page.locator('.styles .name')).toHaveText(['Clean', 'Faithful', 'Smooth', 'Nearest', 'Bilinear'])
}

test('five styles remain selectable for identical outputs and save the selected pixels', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('#save')).toBeEnabled()
  await showStyles(page)
  const tiles = page.locator('.styles .swatch')
  await expect(tiles.locator('canvas')).toHaveCount(5)
  const sizes = await tiles.evaluateAll(nodes => nodes.map(n => [n.clientWidth, n.clientHeight]))
  // the plain resizes sit in a smaller second row
  expect(new Set(sizes.slice(0, 3).map(String)).size).toBe(1)
  expect(new Set(sizes.slice(3).map(String)).size).toBe(1)
  expect(sizes[3][0]).toBeLessThan(sizes[0][0])
  await expect(page.locator('.styles .plain .name')).toHaveText(['Nearest', 'Bilinear'])
  await expect(page.locator('.styles .on .best')).toBeVisible()
  const description = page.locator('.descriptions .on')
  await expect(page.locator('.export-bar')).toHaveClass(/primary/)
  await expect(page.locator('header .open')).not.toHaveClass(/primary/)
  await expect(page.locator('.style-info')).toHaveCount(0) // nothing to warn about
  await expect(description).toContainText('Follows the pixel grid found in your image')
  const original = page.locator('.styles input[value=original]')
  const best = page.getByRole('radio', { name: /^Faithful, best match/ })
  await original.locator('..').click()
  await expect(original).toBeChecked()
  await expect(description).toContainText('bilinear resize')
  await expect(best).not.toBeChecked()
  // D78: Original follows the chosen size (the detected 144 × 96), not the 576 × 384 source.
  await expect(page.locator('#save')).toHaveAccessibleName(/144\s*×\s*96/)
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#save').click()])
  const { img } = await decodeImage(await readFile(await download.path()), 'image/png')
  const { img: src } = await decodeImage(await readFile(new URL('../public/samples/lighthouse.png', import.meta.url)), 'image/png')
  expect(Buffer.from(img.data).equals(Buffer.from(originalStyle(src, { targetW: 144, targetH: 96 }).image.data))).toBe(true)
  await page.getByRole('button', { name: 'Use recommended' }).click()
  await expect(best).toBeChecked()

  await page.locator('input[type=file]').setInputFiles(gradient('blocks.png', 4))
  await expect(page.locator('#save')).toHaveAccessibleName(/16\s*×\s*16/)
  await showStyles(page)
  const stage = page.getByRole('group', { name: 'Preview', exact: true })
  for (const [i, id] of ['clean', 'grid', 'smooth', 'nearest', 'original'].entries()) {
    await stage.press(String(i + 1))
    await expect(page.locator('.styles input').nth(i)).toBeChecked()
    expect(await savePng(page, 16, 16)).toContain('-' + ({ grid: 'faithful', original: 'bilinear' }[id] ?? id) + '-')
  }
})

test('Bilinear resizes to the chosen size when shrinking, enlarging and filling', async ({ page }) => {
  const { width, height } = await openRaster(page)
  const source = gradient('ramp.png')
  const { img: src } = await decodeImage(new Uint8Array(source.buffer), 'image/png')
  const pickOriginal = async () => {
    if (!await page.locator('.styles').isVisible()) await page.getByRole('button', { name: 'Style', exact: true }).click()
    await page.locator('.styles input[value=original]').locator('..').click()
    await expect(page.locator('.styles input[value=original]')).toBeChecked()
  }
  const showSize = async () => { if (!await width.isVisible()) await page.locator('.mobile-tools button').first().click() }
  // The starting size is the size of this small picture.
  await pickOriginal()
  expect(await savePng(page, 64, 64)).toContain('-bilinear-64x64')
  for (const n of [24, 300]) {
    await showSize()
    await width.fill(String(n))
    await width.press('Enter')
    await expect(height).toHaveValue(String(n))
    await expect(page.locator('#save')).toHaveAccessibleName(new RegExp(`${n}\\s*×\\s*${n}`))
    await pickOriginal()
    const { name, img } = await saveImage(page, n, n)
    expect(name).toContain(`-bilinear-${n}x${n}`)
    expect(Buffer.from(img.data).equals(Buffer.from(originalStyle(src, { targetW: n, targetH: n }).image.data))).toBe(true)
  }
  await showSize()
  await page.getByRole('button', { name: 'Keep shape' }).click()
  await width.fill('48')
  await height.fill('16')
  await height.press('Enter')
  await page.getByRole('button', { name: 'Fill', exact: true }).click()
  await expect(page.locator('#save')).toHaveAccessibleName(/48\s*×\s*16/)
  await pickOriginal()
  const { img } = await saveImage(page, 48, 16)
  expect(Buffer.from(img.data).equals(Buffer.from(originalStyle(src, { targetW: 48, targetH: 16, fit: 'cover' }).image.data))).toBe(true)
})

// 16 x 16 squares; the drawing covers 6 x 9 of them
async function openCutout(page: Page) {
  const k = 12, n = 16, data = new Uint8ClampedArray((n * k) ** 2 * 4)
  for (let y = 0; y < n * k; y++) for (let x = 0; x < n * k; x++) {
    const cx = Math.floor(x / k), cy = Math.floor(y / k)
    if (cx >= 4 && cx < 10 && cy >= 3 && cy < 12) data.set([(cx * 41 + cy * 13) % 256, (cx * 17 + cy * 59) % 256, cx * cy % 256, 255], 4 * (y * n * k + x))
  }
  await page.goto('/')
  await expect(page.locator('#save')).toBeEnabled()
  await page.locator('input[type=file]').setInputFiles({ name: 'cut.png', mimeType: 'image/png', buffer: Buffer.from(encodePng({ width: n * k, height: n * k, data })) })
  const save = page.locator('#save'), width = page.locator('#size-w'), height = page.locator('#size-h')
  const section = async (id: string) => {
    if (!await page.locator('#panel-' + id).isVisible()) await page.locator('[aria-controls=panel-' + id + ']').click()
  }
  const crop = async () => { await section('tools'); await page.getByText('Crop empty space', { exact: true }).click() }
  await expect(save).toHaveAccessibleName('Save PNG · 16 × 16')
  return { save, width, height, section, crop }
}

test('Crop empty space cuts without enlarging, and turning it off brings the whole picture back', async ({ page }) => {
  const { save, width, section, crop } = await openCutout(page)
  await section('tools')
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))) // Fit follows the panel
  const zoom = await page.locator('.zoom .level').textContent()
  await crop()
  await expect(save).toHaveAccessibleName('Save PNG · 6 × 9')
  await expect(page.locator('#crop-result')).toHaveText('16 × 16 → 6 × 9 px')
  await expect(page.locator('.zoom .level')).toHaveText(zoom!) // the drawing stays as large as it was
  await crop()
  await expect(save).toHaveAccessibleName('Save PNG · 16 × 16')
  await section('size')
  await width.fill('32')
  await width.press('Enter')
  await expect(page.locator('#grid-state')).toHaveText('Exactly 2× the pixel grid')
  await crop()
  await expect(save).toHaveAccessibleName('Save PNG · 12 × 18')
  await section('size')
  await page.getByRole('button', { name: 'Match grid 6 × 9' }).click()
  await expect(save).toHaveAccessibleName('Save PNG · 6 × 9')
  await crop()
  await expect(save).toHaveAccessibleName('Save PNG · 16 × 16')
})

test('the crop survives quick toggling, an unlinked size and a new grid', async ({ page }) => {
  const { save, width, height, section, crop } = await openCutout(page)
  await crop()
  await expect(save).toHaveAccessibleName('Save PNG · 6 × 9')
  // off and on again before the first conversion can finish: the finished crop and its size return together
  await page.getByRole('switch', { name: 'Crop empty space' }).evaluate((el: HTMLInputElement) => { el.click(); el.click() })
  await expect(save).toHaveAccessibleName('Save PNG · 6 × 9')
  await section('size')
  await expect(width).toHaveValue('6')
  await expect(height).toHaveValue('9')
  // a typed size stays exact when the grid changes under it
  await width.fill('12')
  await width.press('Enter')
  await expect(save).toHaveAccessibleName('Save PNG · 12 × 18')
  await page.locator('#grid-toggle').click()
  await page.getByRole('spinbutton', { name: 'Across' }).fill('8')
  await page.getByRole('spinbutton', { name: 'Across' }).press('Enter')
  await expect(page.getByRole('button', { name: 'Go back to 16 × 16' })).toBeVisible()
  await expect(save).toBeEnabled()
  await expect(save).toHaveAccessibleName('Save PNG · 12 × 18')
  // an unlinked size is cut as well
  await page.getByRole('button', { name: 'Go back to 16 × 16' }).click()
  await crop()
  await section('size')
  await page.getByRole('button', { name: 'Match grid 16 × 16' }).click()
  await expect(save).toHaveAccessibleName('Save PNG · 16 × 16')
  await section('size')
  await page.locator('.sizing').getByRole('button', { name: 'Keep shape' }).first().click()
  await crop()
  await expect(save).toHaveAccessibleName('Save PNG · 6 × 9')
})

test('leaving the Size panel closes the grid editor', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('#save')).toBeEnabled()
  const toggle = page.locator('#grid-toggle'), phone = !await toggle.isVisible()
  if (phone) await page.locator('.mobile-tools button').first().click()
  await toggle.click()
  await expect(page.locator('.cuts')).toBeVisible()
  await page.getByRole('button', { name: phone ? 'Done' : 'Hide settings', exact: true }).click()
  await expect(page.getByRole('button', { name: 'After', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.cuts')).toBeHidden()
})

test('adjusting the pixel grid shows its lines on the original and then returns to the result', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('#save')).toBeEnabled()
  const toggle = page.locator('#grid-toggle'), view = (name: string) => page.getByRole('button', { name, exact: true })
  if (!await toggle.isVisible()) await page.locator('.mobile-tools button').first().click()
  await toggle.click()
  await expect(view('Before')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.cuts')).toBeVisible()
  await page.getByRole('button', { name: 'Across: one less' }).click()
  await expect(page.locator('#save')).toHaveAccessibleName('Save PNG · 143 × 95')
  await page.getByRole('button', { name: 'Go back to 144 × 96' }).click()
  await expect(page.locator('#save')).toHaveAccessibleName('Save PNG · 144 × 96')
  await toggle.click()
  await expect(view('After')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.cuts')).toBeHidden()
})

test('direct styles bypass a manual grid without clearing it or changing the recommendation', async ({ page }) => {
  const { width } = await openRaster(page)
  if (!await page.locator('.styles').isVisible()) await page.getByRole('button', { name: 'Style', exact: true }).click()
  await page.locator('.styles input[value=original]').locator('..').click()
  expect(await savePng(page, 64, 64)).toContain('-bilinear-')
  if (!await width.isVisible()) await page.locator('.mobile-tools button').first().click()
  await page.locator('#grid-toggle').click()
  const across = page.getByRole('spinbutton', { name: 'Across' })
  const down = page.getByRole('spinbutton', { name: 'Down' })
  await across.fill('16')
  await down.fill('16')
  await down.press('Enter')
  await expect(width).toHaveValue('16')
  await expect(page.locator('#save')).toBeEnabled()
  await showStyles(page)
  await expect(page.locator('.styles input[value=original]')).toBeChecked()
  const best = page.getByRole('radio', { name: /best match/ })
  const label = await best.getAttribute('aria-label')
  await page.locator('.styles input[value=nearest]').locator('..').click()
  await expect(best).toHaveAttribute('aria-label', label!)
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#save').click()])
  const { img } = await decodeImage(await readFile(await file.path()), 'image/png')
  expect([img.width, img.height]).toEqual([16, 16])
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const i = 4 * (y * 16 + x)
    expect(Array.from(img.data.slice(i, i + 4))).toEqual([16*x, 16*y, 255 - 4*x - 4*y, 255])
  }
  await openDetails(page)
  const [recipe] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save recipe (.json)' }).click()])
  expect(JSON.parse(await readFile(await recipe.path(), 'utf8'))).toMatchObject({
    grid: null, options: { manualPeriod: null, colors: 'auto' }, style: { chosen: 'nearest' },
  })
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await page.getByRole('button', { name: 'Use recommended' }).click()
  await expect(best).toBeChecked()
  if (!await width.isVisible()) await page.locator('.mobile-tools button').first().click()
  if (!await across.isVisible()) await page.locator('#grid-toggle').click() // phones close the editor with its panel
  await expect(across).toHaveValue('16')
  await expect(down).toHaveValue('16')
})

test('Clean exports a continuous antenna and respects an intentional source cut', async ({ page }) => {
  await page.goto('/')
  for (const cut of [false, true]) {
    const buffer = Buffer.from(encodePng(radio(39, 30, CLEAR, 0, 2, cut)))
    await page.locator('input[type=file]').setInputFiles({ name: 'radio.png', mimeType: 'image/png', buffer })
    await expect(page.locator('#save')).toHaveAccessibleName(/39\s*×\s*30/)
    const width = page.getByRole('spinbutton', { name: 'Width' })
    if (!await width.isVisible()) await page.locator('.mobile-tools button').first().click()
    await width.fill('13')
    await width.press('Enter')
    await expect(page.locator('#save')).toHaveAccessibleName(/13\s*×\s*10/)
    await showStyles(page)
    await page.locator('.styles input[value=clean]').locator('..').click()
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#save').click()])
    const { img } = await decodeImage(await readFile(await download.path()), 'image/png')
    expect([img.width, img.height]).toEqual([13, 10])
    for (const x of [6, 7]) {
      const p = (3 * img.width + x) * 4
      expect([...img.data.slice(p, p + 4)]).toEqual(cut ? CLEAR : INK)
    }
    await openDetails(page)
    const dialog = page.getByRole('dialog')
    if (cut) await expect(dialog).not.toContainText('missing stroke pixels')
    else await expect(dialog).toContainText('Restored 2 missing stroke pixels.')
    await page.getByRole('button', { name: 'Close', exact: true }).click()
  }
})

test('dropping a manual grid keeps the selected colour limit on Bilinear', async ({ page }) => {
  const { save } = await openRaster(page)
  await page.locator('#grid-toggle').click()
  await page.getByRole('spinbutton', { name: 'Across' }).fill('16')
  const down = page.getByRole('spinbutton', { name: 'Down' })
  await expect(down).toHaveValue('16')
  await down.press('Enter')
  await expect(page.locator('#save')).toHaveAccessibleName(/16\s*×\s*16/)
  const section = async (id: string) => {
    if (!await page.locator('#panel-' + id).isVisible()) await page.locator('[aria-controls=panel-' + id + ']').click()
  }
  await section('colours')
  const four = page.getByRole('group', { name: 'Colors' }).getByRole('button', { name: '4', exact: true })
  await four.click()
  await expect(save).toBeEnabled()
  await section('style')
  await page.locator('.styles input[value=original]').locator('..').click()
  await section('size')
  const drop = page.getByRole('button', { name: 'Stop using this grid' })
  if (!await drop.isVisible()) await page.locator('#grid-toggle').click()
  await drop.click()
  await expect(page.getByRole('spinbutton', { name: 'Width' })).toHaveValue('64')
  await expect(page.locator('#save')).toHaveAccessibleName(/64\s*×\s*64/)
  await expect(page.locator('#panel-colours button[aria-pressed=true]')).toHaveText('4')
  const [download] = await Promise.all([page.waitForEvent('download'), save.click()])
  const { img } = await decodeImage(await readFile(await download.path()), 'image/png')
  expect(new Set(new Uint32Array(img.data.buffer, img.data.byteOffset, 64 * 64)).size).toBe(4)
  await expect(page.locator('#panel-colours')).toContainText('4 colors used')
})

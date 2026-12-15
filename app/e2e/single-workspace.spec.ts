import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { analyze } from '../../prototype/src/lib/core/pipeline.ts'
import { decodeImage, encodePng } from '../../prototype/src/lib/decode.ts'

const example = '**/samples/lighthouse.png'
const preview = (page: Page) => page.getByRole('group', { name: 'Preview', exact: true })
const gridPreview = (page: Page) => preview(page).getByRole('img', { name: /^Pixel art, 16 by 16 pixels/ })

// Owned 16 × 16 colour grid, with each cell enlarged to a solid 4 × 4 block.
function gridFile() {
  const width = 64, height = 64, data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const u = Math.floor(x / 4), v = Math.floor(y / 4)
    data.set([u * 16, v * 16, 255 - u - v, 255], (y * width + x) * 4)
  }
  return { name: 'grid.png', mimeType: 'image/png', buffer: Buffer.from(encodePng({ width, height, data })) }
}

test.beforeEach(async ({ page }) => {
  // Catch a brief return to the landing screen even if it disappears before the worker replies.
  await page.addInitScript(() => {
    const watch = new MutationObserver(() => {
      if (!document.querySelector('main.welcome, main .intro')) return
      Reflect.set(window, '__sawLanding', true)
      watch.disconnect()
    })
    watch.observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] })
  })
})

test.afterEach(async ({ page }) => {
  expect(await page.evaluate(() => Boolean(Reflect.get(window, '__sawLanding'))), 'landing screen appeared').toBe(false)
})

async function importGrid(page: Page) {
  const header = page.locator('header.top')
  const open = header.getByRole('button', { name: 'Open image', exact: true })
  const save = page.locator('#save')
  const parts = [header, page.locator('main.stage-area'), page.locator('aside.dock'), preview(page), open, save]
  const mounted = await Promise.all(parts.map(async locator => {
    await expect(locator).toBeInViewport()
    // Keep the original nodes. Locators alone would also match newly mounted replacements.
    const node = await locator.elementHandle()
    const center = locator === open || locator === save ? await node.evaluate(el => {
      const { x, y, width, height } = el.getBoundingClientRect()
      return { x: x + width / 2, y: y + height / 2 }
    }) : null
    return { locator, node, center }
  }))

  await expect(open).toBeEnabled()
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), open.click()])
  await chooser.setFiles(gridFile())
  await expect(gridPreview(page)).toBeVisible()
  await expect(save).toBeEnabled()

  for (const { locator, node, center } of mounted) {
    await expect(locator).toBeInViewport()
    expect(await locator.evaluate((current, original) => current === original, node), `${locator} remounted`).toBe(true)
    if (center) {
      // The label may resize a button, but its previous click point must still work.
      const hit = await node.evaluate((el, point) => el.contains(document.elementFromPoint(point.x, point.y)), center)
      expect(hit, `${locator} moved or became covered`).toBe(true)
    }
  }
}

test('magnified Before and Split preserve original colours without smoothing', async ({ page }) => {
  await page.goto('/')
  await page.locator('input[type=file]').setInputFiles(gridFile())
  await expect(gridPreview(page)).toBeVisible()
  for (const name of ['Before', 'Split']) {
    await page.getByRole('button', { name, exact: true }).click()
    const source = preview(page).locator('img.src')
    await source.evaluate((img: HTMLImageElement) => img.decode())
    await expect(source).toHaveCSS('image-rendering', /pixelated|crisp-edges/)
    const { img } = await decodeImage(await preview(page).locator('.art').screenshot(), 'image/png')
    // Sample the source side clear of the divider, handle, rounded screenshot edges and the toolbar's shadow.
    let blended = 0
    for (let y = 8; y < img.height - 2; y++) for (let x = 2; x < img.width / 2 - 32; x++) {
      const i = 4 * (y * img.width + x)
      const [red, green, blue] = [img.data[i], img.data[i + 1], img.data[i + 2]]
      if (red % 16 || green % 16 || blue !== 255 - red / 16 - green / 16) blended++
    }
    expect(blended).toBe(0)
  }
})

async function savePng(page: Page) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#save').click()])
  const { img } = await decodeImage(await readFile(await file.path()), 'image/png')
  return [img.width, img.height]
}

test('the local example opens as exportable pixel art and Open image keeps the same workspace', async ({ page }) => {
  const [response] = await Promise.all([page.waitForResponse(example), page.goto('/')])
  expect(response.ok()).toBe(true)
  expect(new URL(response.url()).origin).toBe(new URL(page.url()).origin)
  expect(response.headers()['content-type']).toContain('image/png')
  const bytes = await readFile(new URL('../public/samples/lighthouse.png', import.meta.url))
  const { img: source } = await decodeImage(bytes, 'image/png')
  const art = preview(page).getByRole('img', { name: /^Pixel art,/ })
  await expect(art).toBeVisible({ timeout: 15_000 })
  // The ready image must retain the placeholder's fitted zoom even if the source took longer to load.
  await expect.poll(async () => (await art.boundingBox())?.width ?? 0).toBeGreaterThan(250)
  expect(page.workers().length).toBeGreaterThan(0)
  await expect(page.locator('#save')).toBeEnabled()
  const [width, height] = await savePng(page)
  expect([width, height]).toEqual(analyze(source, {}, bytes).grid.suggestedSize)
  expect([width, height]).not.toEqual([16, 16])
  await expect(art).toHaveAccessibleName(new RegExp(`^Pixel art, ${width} by ${height} pixels`))
  await importGrid(page)
  expect(await savePng(page)).toEqual([16, 16])
})

test('Fit uses the full canvas under the controls without blending the example palette', async ({ page }) => {
  await page.goto('/')
  const canvas = preview(page).locator('.art canvas')
  await expect(canvas).toBeVisible({ timeout: 15_000 })
  const { img: reference } = await decodeImage(await readFile(new URL('../public/samples/lighthouse-thumb.png', import.meta.url)), 'image/png')
  const colour = (data: Uint8ClampedArray, i: number) => (data[i] << 16) | (data[i + 1] << 8) | data[i + 2]
  const palette = new Set<number>()
  for (let i = 0; i < reference.data.length; i += 4) palette.add(colour(reference.data, i))
  const { img } = await decodeImage(await canvas.screenshot(), 'image/png')
  const extra = new Set<number>()
  // Rounding a fractional CSS bounding box to the screenshot can include one edge pixel.
  for (let y = 1; y < img.height - 1; y++) for (let x = 1; x < img.width - 1; x++) {
    const rgb = colour(img.data, (y * img.width + x) * 4)
    if (!palette.has(rgb)) extra.add(rgb)
  }
  expect(extra.size).toBe(0)

  for (const [width, height] of [[1440, 900], [1280, 720], [390, 844], [375, 812], [320, 568], [568, 320]]) {
    await page.setViewportSize({ width, height })
    await expect.poll(() => canvas.evaluate(el => {
      const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect()
      const stage = box('.stage'), view = box('.bar .glass-segmented'), zoom = box('.zoom')
      const image = el.getBoundingClientRect()
      const gap = Math.min((stage.width - image.width) / 2, (stage.height - image.height) / 2)
      return {
        top: Math.max(zoom.bottom, view.bottom) <= stage.top,
        aligned: stage.width < 480 || // phones: the views, then the zoom tools
           (view.right < zoom.left && Math.abs(view.top - zoom.top) < 5),
        centred: Math.abs(image.left + image.right - stage.left - stage.right) < 2 &&
          Math.abs(image.top + image.bottom - stage.top - stage.bottom) < 2,
        fitted: gap >= 7.9 && gap <= 12.1 && Math.abs(image.width - 1.5 * image.height) < 1,
      }
    }), { message: `Fit at ${width} × ${height}` }).toEqual({ top: true, aligned: true, centred: true, fitted: true })
  }
})

test('a late startup example cannot replace an image opened while it was loading', async ({ page }) => {
  let release!: () => void
  const hold = new Promise<void>(resolve => { release = resolve })
  await page.route(example, async route => {
    await hold
    await route.continue()
  })
  const [request] = await Promise.all([page.waitForRequest(example), page.goto('/', { waitUntil: 'domcontentloaded' })])
  try {
    await expect(page.locator('#save')).toBeDisabled()
    await importGrid(page)
  } finally {
    release()
  }
  const response = await request.response()
  expect(response?.ok()).toBe(true)
  expect(await response?.finished()).toBeNull()
  expect(await savePng(page)).toEqual([16, 16])
  await expect(gridPreview(page)).toBeVisible()
})

test('Open image recovers from a failed startup example in the same workspace', async ({ page }) => {
  await page.route(example, route => route.fulfill({ status: 503 }))
  await page.goto('/')
  const alert = page.getByRole('alert')
  await expect(alert).toBeVisible()
  await page.getByRole('button', { name: 'Dismiss' }).click()
  await expect(page.getByRole('button', { name: 'Retry example' })).toBeVisible()
  await expect(page.locator('.style-loading, .stage .sample')).toHaveCount(0)
  await expect(page.locator('#save')).toBeDisabled()
  await importGrid(page)
  await expect(alert).toBeHidden()
  expect(await savePng(page)).toEqual([16, 16])
})

test('drop and paste replace the example even when a local filename matches it', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('#save')).toBeEnabled()
  const transfer = await page.evaluateHandle(bytes => {
    const data = new DataTransfer()
    data.items.add(new File([Uint8Array.from(bytes)], 'lighthouse.png', { type: 'image/png' }))
    return data
  }, [...gridFile().buffer])
  const main = page.locator('main')
  await main.dispatchEvent('dragover', { dataTransfer: transfer })
  await expect(page.locator('.drop')).toBeVisible()
  await main.dispatchEvent('drop', { dataTransfer: transfer })
  await expect(page.locator('.drop')).toBeHidden()
  await expect(gridPreview(page)).toBeVisible()
  const menu = page.getByRole('button', { name: /^Image and examples,/ })
  await expect(menu).toHaveText('lighthouse.png')
  await expect(page.locator('.export-bar')).toHaveClass(/primary/)

  await page.evaluate(data => document.body.dispatchEvent(new ClipboardEvent('paste', {
    clipboardData: data, bubbles: true, cancelable: true,
  })), transfer)
  await transfer.dispose()
  await expect(menu).toHaveText('Pasted image')
  await expect(page.locator('#save')).toBeEnabled()
  expect(await savePng(page)).toEqual([16, 16])
})

test('native pixels stay aligned when switching to Before at Fit', async ({ page }) => {
  const width = 128, height = 128, data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const dx = x % 22 - 6, dy = y % 22 - 6
    if (dx * dx + dy * dy > 9) continue
    const c = (x + 3 * y) % 13 === 0 ? 120 : 220
    data.set([c, c, c, 255], (y * width + x) * 4)
  }
  await page.goto('/')
  await page.locator('input[type=file]').setInputFiles({
    name: 'native.png', mimeType: 'image/png', buffer: Buffer.from(encodePng({ width, height, data })),
  })
  await expect(page.locator('#save')).toHaveAccessibleName(/128\s*×\s*128/)
  const art = preview(page).locator('.art')
  await page.getByRole('button', { name: 'After', exact: true }).click()
  const pixels = async () => {
    await art.scrollIntoViewIfNeeded()
    const box = (await art.boundingBox())!
    const clip = { ...box, x: Math.round(box.x), y: Math.round(box.y) }
    const shot = await page.screenshot({ clip, animations: 'disabled' })
    return Buffer.from((await decodeImage(shot, 'image/png')).img.data)
  }
  const after = await pixels()
  await page.getByRole('button', { name: 'Before', exact: true }).click()
  await expect(art.locator('img.src')).toBeAttached()
  expect((await pixels()).equals(after)).toBe(true)

  const widthInput = page.getByRole('spinbutton', { name: 'Width' })
  if (!await widthInput.isVisible()) await page.getByRole('button', { name: /^Size,/ }).click()
  await widthInput.fill('256')
  await expect(page.locator('#save')).toHaveAccessibleName(/256\s*×\s*256/)
  await expect(page.getByRole('status').first()).toContainText('Nearest, best match')
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#save').click()])
  const { img } = await decodeImage(await readFile(await file.path()), 'image/png')
  expect([img.width, img.height]).toEqual([256, 256])
  let mismatches = 0
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    const src = ((y >> 1) * width + (x >> 1)) * 4
    for (let k = 0; k < 4; k++) if (img.data[4 * (y * 256 + x) + k] !== data[src + k]) mismatches++
  }
  expect(mismatches).toBe(0)
})

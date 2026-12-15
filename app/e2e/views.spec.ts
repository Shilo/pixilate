import { expect, test, type Page } from '@playwright/test'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const loopSide = (page: Page) => page.locator('.loop-side .on')

async function ready(page: Page) {
  await page.goto('/')
  await expect(page.locator('#save')).toBeEnabled()
  await expect(page.locator('.stage .pic canvas')).toBeVisible()
}
async function showSize(page: Page) {
  if (!await page.locator('#size-w').isVisible()) await page.locator('[aria-controls=panel-size]').click()
}

test('only the Size header closes the presets, and both headers open on their whole line', async ({ page }) => {
  await ready(page)
  await showSize(page)
  const header = button(page, 'Size Presets'), presets = page.locator('.presets')
  await expect(presets).toBeHidden()
  await header.click({ position: { x: 60, y: 12 } })
  await expect(header).toHaveAttribute('aria-expanded', 'true')
  await presets.getByRole('button').first().click()
  await expect(page.locator('#size-w')).toHaveValue('16')
  await expect(presets).toBeVisible()
  await button(page, 'Width: one more').click()
  await button(page, 'Width: one more').click()
  await expect(page.locator('#save')).toHaveAccessibleName('Save PNG · 18 × 12')
  await expect(presets).toBeVisible()
  await presets.getByRole('button', { name: 'Double' }).click()
  await expect(page.locator('#save')).toHaveAccessibleName('Save PNG · 36 × 24')
  await presets.getByRole('button', { name: 'Half' }).click()
  await expect(page.locator('#save')).toHaveAccessibleName('Save PNG · 18 × 12')
  const tops = await presets.getByRole('button').evaluateAll(nodes => nodes.map(n => [n.getBoundingClientRect().top, n.getBoundingClientRect().width].map(Math.round).join()))
  expect(tops).toHaveLength(9) // three full rows of equal buttons
  expect(new Set(tops.map(v => v.split(',')[0])).size).toBe(3)
  // a number typed a moment ago survives the link button
  await page.locator('#size-w').fill('40')
  await page.locator('.sizing').getByRole('button', { name: 'Keep shape' }).first().click()
  await expect(page.locator('#save')).toHaveAccessibleName('Save PNG · 40 × 27')
  await header.click()
  await expect(presets).toBeHidden()

  const grid = page.locator('#grid-toggle')
  await expect(grid).toContainText('144 × 96 squares')
  await grid.click({ position: { x: 60, y: 12 } })
  await expect(grid).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator('#grid-w')).toHaveValue('144')
  // a view picked while the editor is open stays after closing it
  await button(page, 'Loop').click()
  await grid.click()
  await expect(page.locator('#grid-w')).toBeHidden()
  await expect(button(page, 'Loop')).toHaveAttribute('aria-pressed', 'true')
})

test('Loop shows After and Before in turn, and a picked style starts on After', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await ready(page)
  await button(page, 'Loop').click()
  await expect(loopSide(page)).toHaveText('After')
  await expect(loopSide(page)).toHaveText('Before')
  await expect(page.locator('.stage .source')).toHaveCSS('clip-path', /inset\(0px( 0px)*\)|calc/)
  await expect(loopSide(page)).toHaveText('After')
  await expect(loopSide(page)).toHaveText('Before')
  await page.keyboard.press('3')
  expect(await loopSide(page).textContent()).toBe('After')
  await expect(button(page, 'Loop')).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('a')
  await expect(loopSide(page)).toHaveCount(0)
})

test('with reduced motion every press of Loop switches the picture and nothing moves by itself', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await ready(page)
  await button(page, 'Loop').click()
  await page.waitForTimeout(1500)
  await expect(loopSide(page)).toHaveText('After')
  await button(page, 'Loop').click()
  await expect(loopSide(page)).toHaveText('Before')
  await page.keyboard.press('l')
  await expect(loopSide(page)).toHaveText('After')
})

test('single keys work anywhere except in a field, and can be limited to the preview', async ({ page }) => {
  await ready(page)
  if (!await page.locator('.styles').isVisible()) await page.locator('[aria-controls=panel-style]').click()
  await page.locator('.styles input[value=smooth]').locator('..').click()
  await page.keyboard.press('s') // a style has the focus
  await expect(button(page, 'Split')).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('1')
  await expect(page.locator('.styles input[value=clean]')).toBeChecked()
  await showSize(page)
  await page.locator('#size-w').focus()
  await page.keyboard.press('2')
  await expect(page.locator('.styles input[value=clean]')).toBeChecked()

  await button(page, 'More').click()
  await page.getByRole('menuitem', { name: 'How it works' }).click()
  await page.getByRole('switch', { name: 'Use single-key shortcuts anywhere' }).locator('..').click()
  await button(page, 'Close').click()
  await button(page, 'Split').focus()
  await page.keyboard.press('b')
  await expect(button(page, 'Split')).toHaveAttribute('aria-pressed', 'true')
  await page.locator('.stage').focus()
  await page.keyboard.press('b')
  await expect(button(page, 'Before')).toHaveAttribute('aria-pressed', 'true')
  await page.reload()
  await expect(page.locator('.stage .pic canvas')).toBeVisible()
  await button(page, 'Split').focus()
  await page.keyboard.press('b')
  await expect(button(page, 'After')).toHaveAttribute('aria-pressed', 'true')
})

test('the magnifier follows the mouse, shows its pixel and stays out of every gesture', async ({ page }, testInfo) => {
  test.skip(!!testInfo.project.use.hasTouch, 'needs a mouse')
  await ready(page)
  const lens = page.locator('.lens'), box = (await page.locator('.stage').boundingBox())!
  const x = Math.round(box.x + box.width / 2) - 30, y = Math.round(box.y + box.height / 2) + 20
  await page.mouse.move(x, y)
  await expect(lens).toHaveCount(0)
  await page.keyboard.press('m')
  await expect(button(page, 'Magnifier')).toHaveAttribute('aria-pressed', 'true')
  await page.mouse.move(x + 1, y)
  await expect(lens).toBeVisible()
  const same = () => page.evaluate(([px, py]) => {
    const art = document.querySelector<HTMLCanvasElement>('.stage .pic canvas')!, glass = document.querySelector<HTMLCanvasElement>('.lens')!
    const r = art.getBoundingClientRect()
    const a = art.getContext('2d')!.getImageData(Math.floor((px - r.left) / r.width * art.width), Math.floor((py - r.top) / r.height * art.height), 1, 1).data
    const b = glass.getContext('2d')!.getImageData(glass.width / 2, glass.height / 2, 1, 1).data
    return [...a].every((v, i) => v === b[i])
  }, [x + 1, y])
  expect(await same()).toBe(true)

  // dragging moves the picture without the lens, which comes back with the next move
  await page.mouse.down()
  await expect(lens).toHaveCount(0)
  await page.mouse.move(x + 40, y + 10)
  await expect(lens).toHaveCount(0)
  await page.mouse.up()
  await page.mouse.move(x + 1, y)
  await expect(lens).toBeVisible()
  expect(await same()).toBe(true)

  // the wheel zooms under the pointer as always
  const level = page.locator('.zoom .level'), before = await level.textContent()
  await page.mouse.wheel(0, -100)
  await expect(lens).toHaveCount(0)
  await expect(level).not.toHaveText(before!)
  await expect(lens).toBeVisible()

  await page.keyboard.press('s')
  await page.mouse.move(x, y)
  await expect(lens).toBeVisible()
  const slider = page.getByRole('slider'), value = await slider.inputValue()
  await page.mouse.down()
  await page.mouse.move(x + 60, y)
  await expect(lens).toHaveCount(0)
  expect(await slider.inputValue()).not.toBe(value)
  await page.mouse.up()
  await page.mouse.move(x + 50, y)
  await expect(lens).toBeVisible()

  await page.mouse.move(box.x + box.width / 2, box.y - 20)
  await expect(lens).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(button(page, 'Magnifier')).toHaveAttribute('aria-pressed', 'false')
})

test('without a mouse the magnifier stays in the middle and the picture moves under it', async ({ page }) => {
  await ready(page)
  await button(page, 'Zoom in').click()
  await button(page, 'Magnifier').click()
  const lens = page.locator('.lens')
  await expect(lens).toBeVisible()
  const picture = () => lens.evaluate((el: HTMLCanvasElement) => el.toDataURL()), place = await lens.boundingBox(), first = await picture()
  await page.locator('.stage').focus()
  await page.keyboard.press('Shift+ArrowRight')
  await expect.poll(picture).not.toBe(first)
  expect(await lens.boundingBox()).toEqual(place)
})

test('the left and right arrows step through the views and wrap around', async ({ page }) => {
  await ready(page)
  await page.locator('.stage').focus()
  const on = (name: string) => expect(button(page, name)).toHaveAttribute('aria-pressed', 'true')
  await on('After')
  for (const name of ['Split', 'Loop', 'Before', 'After']) { await page.keyboard.press('ArrowRight'); await on(name) }
  for (const name of ['Before', 'Loop']) { await page.keyboard.press('ArrowLeft'); await on(name) }
  // after picking a style with the pointer the arrows still belong to the views
  if (!await page.locator('.styles').isVisible()) await page.locator('[aria-controls=panel-style]').click()
  await page.locator('.styles input[value=smooth]').locator('..').click()
  await page.keyboard.press('ArrowLeft')
  await on('Split')
  await expect(page.locator('.styles input[value=smooth]')).toBeChecked()
})

test('a refused background removal explains itself behind an icon without moving the panel', async ({ page }) => {
  await ready(page)
  if (!await page.locator('#panel-tools').isVisible()) await page.locator('[aria-controls=panel-tools]').click()
  const panel = page.locator('#panel-tools'), height = () => panel.evaluate(el => el.getBoundingClientRect().height), before = await height()
  const toggle = page.getByRole('switch', { name: 'Remove background' }), why = button(page, 'Remove background: why nothing changed')
  await toggle.locator('..').click()
  await expect(why).toBeVisible()
  await expect(toggle).not.toBeChecked()
  expect(await height()).toBe(before)
  const text = page.locator('#background-why')
  await expect(text).toBeHidden()
  await why.click()
  await expect(text).toHaveText('Couldn\'t remove the background because there\'s no single background color.')
  await expect(text).toBeInViewport({ ratio: 1 })
})

test('Before shows the same cut as the other views', async ({ page }) => {
  await ready(page)
  await page.locator('[popovertarget=image-options]').click()
  await button(page, 'Magic potion').click()
  await expect(page.locator('#save')).toBeEnabled()
  if (!await page.locator('#panel-tools').isVisible()) await page.locator('[aria-controls=panel-tools]').click()
  const crop = page.getByRole('switch', { name: 'Crop empty space' })
  await crop.locator('..').click()
  await expect(page.locator('#crop-result')).toBeVisible()
  const box = () => page.locator('.stage .frame').boundingBox(), after = await box()
  await button(page, 'Before').click()
  expect(await box()).toEqual(after)
  await expect(page.locator('.stage .crop')).toHaveCSS('overflow', 'clip')
})

test('every style, Nearest and Bilinear included, loses the background', async ({ page }) => {
  await ready(page)
  // a red square on plain white
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas'), g = c.getContext('2d')!
    c.width = c.height = 320
    g.fillStyle = '#fff'; g.fillRect(0, 0, 320, 320); g.fillStyle = '#c22'; g.fillRect(93, 91, 141, 137)
    return c.toDataURL().split(',')[1]
  })
  await page.locator('input[type=file]').setInputFiles({ name: 'square.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await expect(page.locator('.document')).toContainText('square')
  await expect(page.locator('#save')).toBeEnabled()
  if (!await page.locator('#panel-tools').isVisible()) await page.locator('[aria-controls=panel-tools]').click()
  const toggle = page.getByRole('switch', { name: 'Remove background' })
  const panel = page.locator('#panel-tools'), height = () => panel.evaluate(el => el.getBoundingClientRect().height), before = await height()
  await toggle.locator('..').click()
  await expect(toggle).toBeChecked()
  expect(await height()).toBe(before) // Crop empty space becomes available without moving the panel
  await showSize(page)
  await page.locator('#size-w').fill('32')
  await expect(page.locator('#save')).toHaveAccessibleName('Save PNG · 32 × 32')
  if (!await page.locator('.styles').isVisible()) await page.locator('[aria-controls=panel-style]').click()
  const corners = () => page.locator('.stage .pic canvas').first().evaluate((el: HTMLCanvasElement) => {
    const g = el.getContext('2d')!, a = (x: number, y: number) => g.getImageData(x, y, 1, 1).data[3]
    return [a(0, 0), a(el.width - 1, el.height - 1), a(el.width >> 1, el.height >> 1)]
  })
  for (const id of ['clean', 'grid', 'smooth', 'adaptive', 'nearest', 'original']) {
    await page.locator(`.styles input[value=${id}]`).locator('..').click()
    await expect.poll(corners, id).toEqual([0, 0, 255])
  }
})

test('switching an option in How it works never scrolls the window around it', async ({ page }) => {
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 560 })
  await ready(page)
  await button(page, 'More').click()
  await page.getByRole('menuitem', { name: 'How it works' }).click()
  const option = page.getByRole('switch', { name: 'Use single-key shortcuts anywhere' }), panel = page.locator('dialog[open] .glass-modal')
  await option.locator('..').click()
  await option.focus()
  expect(await panel.evaluate(el => [el.scrollTop, el.scrollHeight - el.clientHeight])).toEqual([0, 0])
  await expect(page.locator('#help-title')).toBeInViewport({ ratio: 1 })
})

test('Crop empty space fits every style by itself, without moving the drawing or losing a size', async ({ page }) => {
  await ready(page)
  await page.locator('[popovertarget=image-options]').click()
  await button(page, 'Calico cat').click()
  const save = page.locator('#save'), name = (size: string) => expect(save).toHaveAccessibleName('Save PNG · ' + size)
  await name('36 × 30')
  await showSize(page)
  await page.locator('#size-w').fill('64')
  await name('64 × 53')
  if (!await page.locator('#panel-tools').isVisible()) await page.locator('[aria-controls=panel-tools]').click()
  const crop = page.getByRole('switch', { name: 'Crop empty space' }).locator('..')
  const style = async (id: string) => {
    if (!await page.locator('.styles').isVisible()) await page.locator('[aria-controls=panel-style]').click()
    await page.locator(`.styles input[value=${id}]`).locator('..').click()
  }
  await crop.click()
  await expect(save).not.toHaveAccessibleName('Save PNG · 64 × 53')
  // where the picture starts on screen, and how large one of its pixels is
  const place = () => page.locator('.stage .art').evaluate((el) => {
    const r = el.getBoundingClientRect(), c = el.querySelector('canvas')!
    return { x: r.left, y: r.top, p: r.width / c.width }
  })
  await style('grid')
  await name('60 × 49')
  const faithful = await place()
  await style('smooth') // keeps one more column on the left and one more row below
  await name('61 × 50')
  const smooth = await place()
  expect(smooth.p).toBeCloseTo(faithful.p, 3)
  expect(Math.abs(smooth.x + smooth.p - faithful.x)).toBeLessThan(1.1)
  expect(Math.abs(smooth.y - faithful.y)).toBeLessThan(1.1)
  for (const [id, size] of [['grid', '60 × 49'], ['smooth', '61 × 50'], ['clean', '60 × 49']]) { await style(id); await name(size) }
  await showSize(page)
  await expect(page.locator('#size-w')).toHaveValue('60')
  await expect(page.locator('#size-h')).toHaveValue('49')
  if (!await page.locator('#panel-tools').isVisible()) await page.locator('[aria-controls=panel-tools]').click()
  await crop.click()
  await name('64 × 53')
  await style('smooth')
  await name('64 × 53')
})

test('opening the pixel grid keeps the zoom when its squares are easy to see', async ({ page }, testInfo) => {
  test.skip(!!testInfo.project.use.hasTouch, 'the squares are smaller on a phone')
  await page.setViewportSize({ width: 1920, height: 950 })
  await ready(page)
  const level = page.locator('.zoom .level'), grid = page.locator('#grid-toggle'), art = page.locator('.stage .art')
  const settle = () => page.evaluate(() => new Promise(done => { let n = 5; const next = () => n-- ? requestAnimationFrame(next) : done(0); next() }))
  const before = await level.textContent(), box = await art.boundingBox()
  await grid.click()
  await settle()
  await expect(button(page, 'Split')).toHaveAttribute('aria-pressed', 'true')
  await expect(level).toHaveText(before!)
  expect(await art.boundingBox()).toEqual(box)
  // a zoom picked while it is open stays
  await button(page, 'Zoom in').click()
  const chosen = await level.textContent()
  await grid.click()
  await settle()
  await expect(level).toHaveText(chosen!)
  // too small to see: closer while it is open, back afterwards
  await page.setViewportSize({ width: 900, height: 600 })
  await page.locator('.stage').focus()
  await page.keyboard.press('0')
  await settle()
  const small = await level.textContent()
  await grid.click()
  await expect(level).toHaveText('6×')
  await grid.click()
  await expect(level).toHaveText(small!)
})

test('grid lines are one setting for every view, also from the pixel grid panel', async ({ page }, testInfo) => {
  test.skip(!!testInfo.project.use.hasTouch, 'the squares are smaller on a phone')
  await page.setViewportSize({ width: 1920, height: 950 })
  await ready(page)
  const lines = page.locator('.zoom').getByRole('button', { name: 'Grid lines' }), grid = page.locator('#grid-toggle')
  const on = page.locator('.cuts'), out = page.locator('.pixgrid')
  const view = async (name: string, cuts: number, pixels: number) => {
    await button(page, name).click()
    await expect(lines).toHaveAttribute('aria-pressed', 'true')
    await expect(on).toHaveCount(cuts)
    await expect(out).toHaveCount(pixels)
  }
  await lines.click()
  await view('After', 0, 1)
  await view('Split', 1, 1)
  await view('Before', 1, 0)
  await page.locator('.stage').focus()
  await button(page, 'After').click()
  await page.locator('.stage').focus()
  await page.keyboard.down('Space')
  await expect(on).toBeVisible()
  await page.keyboard.up('Space')
  // zoomed out the lines go, the setting stays
  await page.locator('.zoom .level').click()
  await expect(out).toHaveCount(0)
  await expect(lines).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'Fit image to preview').click()
  await lines.click()
  await expect(out).toHaveCount(0)

  // opening the pixel grid turns them on and closing puts them back
  await grid.click()
  await expect(lines).toHaveAttribute('aria-pressed', 'true')
  await grid.click()
  await expect(lines).toHaveAttribute('aria-pressed', 'false')
  // unless they were switched meanwhile, here with the button next to the numbers
  await grid.click()
  const near = page.locator('#grid-override').getByRole('button', { name: 'Grid lines' })
  await near.click()
  await expect(on).toHaveCount(0)
  await expect(lines).toHaveAttribute('aria-pressed', 'false')
  await near.click()
  await grid.click()
  await expect(lines).toHaveAttribute('aria-pressed', 'true')
})

test('Half and Double change both grid counts at once', async ({ page }) => {
  await ready(page)
  const grid = page.locator('#grid-toggle'), save = page.locator('#save'), panel = page.locator('#grid-override')
  if (!await grid.isVisible()) await page.locator('.mobile-tools button').first().click()
  await grid.click()
  await panel.getByRole('button', { name: 'Keep shape' }).click()
  await panel.getByRole('button', { name: 'Half' }).click()
  await expect(save).toHaveAccessibleName('Save PNG · 72 × 48')
  await expect(page.locator('#grid-w')).toHaveValue('72')
  await expect(page.locator('#grid-h')).toHaveValue('48')
  await panel.getByRole('button', { name: 'Double' }).click()
  await expect(save).toHaveAccessibleName('Save PNG · 144 × 96')
  await expect(panel.getByRole('button', { name: 'Go back to' })).toHaveCount(0) // the detected grid again
  // a number typed a moment ago counts
  await page.locator('#grid-w').fill('100')
  await panel.getByRole('button', { name: 'Half' }).click()
  await expect(page.locator('#grid-w')).toHaveValue('50')
  await page.locator('#grid-w').fill('1000')
  await expect(panel.getByRole('button', { name: 'Double' })).toBeDisabled()
})

test('the pixel grid shows the whole picture while empty space is cropped', async ({ page }, testInfo) => {
  test.skip(!!testInfo.project.use.hasTouch, 'phones close the editor when Tools opens')
  await ready(page)
  await page.locator('[popovertarget=image-options]').click()
  await button(page, 'Calico cat').click()
  const save = page.locator('#save'), grid = page.locator('#grid-toggle')
  await expect(save).toHaveAccessibleName('Save PNG · 36 × 30')
  const pressed = (name: string) => expect(button(page, name)).toHaveAttribute('aria-pressed', 'true')
  await grid.click()
  await pressed('Split')
  await page.getByRole('switch', { name: 'Crop empty space' }).locator('..').click()
  await expect(save).not.toHaveAccessibleName('Save PNG · 36 × 30')
  await pressed('Before')
  // a picked style is shown at once
  await page.locator('.styles input[value=smooth]').locator('..').click()
  await pressed('Split')
  await grid.click()
  await pressed('After')
  await grid.click()
  await pressed('Before')
  await grid.click()
  await pressed('After')
})

test('Reset edits is in reach only when there is something to reset, and moves nothing', async ({ page }, testInfo) => {
  test.skip(!!testInfo.project.use.hasTouch, 'phones have it in Tools')
  await ready(page)
  const reset = button(page, 'Reset edits'), save = page.locator('#save'), name = page.locator('.filename')
  await expect(reset).toHaveCount(0)
  const places = async () => [await save.boundingBox(), await name.boundingBox()], before = await places()
  await page.locator('.styles input[value=smooth]').locator('..').click()
  await expect(reset).toBeVisible()
  expect(await places()).toEqual(before)
  await reset.click()
  await expect(page.locator('.styles input[value=grid]')).toBeChecked()
  await expect(reset).toHaveCount(0)
  await expect(page.locator('.stage')).toBeFocused()
  await page.keyboard.press('b') // the keyboard never draws a ring around the picture
  await expect(page.locator('.stage')).toHaveCSS('outline-style', 'none')
})

for (const locale of ['en', 'fr', 'tr', 'ja']) test.describe(locale, () => {
  test.use({ locale })
  test('a four-digit size is readable in every panel width', async ({ page }) => {
    for (const [width, height] of [[1440, 900], [860, 600], [700, 390], [568, 320], [390, 844], [320, 568]]) {
      await page.setViewportSize({ width, height })
      await ready(page)
      await showSize(page)
      const room = await page.locator('#size-w').evaluate((el: HTMLInputElement) => {
        const s = getComputedStyle(el), g = document.createElement('canvas').getContext('2d')!
        g.font = s.font
        return el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) - g.measureText('1024').width
      })
      expect(room, width + ' × ' + height).toBeGreaterThanOrEqual(0)
    }
  })
})

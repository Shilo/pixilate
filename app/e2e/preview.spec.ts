import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { decodeImage } from '../../prototype/src/lib/decode.ts'

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true })
const art = (page: Page) => page.locator('.art')
const bounds = async (page: Page) => (await art(page).boundingBox())!

async function lighthouse(page: Page) {
  await page.goto('/')
  await expect(art(page).locator('canvas')).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('#save')).toBeEnabled()
}

test('Split keeps every rendered pixel on the After side of the Lighthouse', async ({ page }, info) => {
  // Reproduce fractional 6.5× Fit on desktop. Compare screen pixels, not the unscaled canvas buffer.
  if (!info.project.use.hasTouch) await page.setViewportSize({ width: 1280, height: 800 })
  await lighthouse(page)
  const box = await bounds(page)
  const capture = async () => (await decodeImage(await art(page).screenshot(), 'image/png')).img
  const after = await capture()
  await button(page, 'Split').click()
  await art(page).locator('.source img').evaluate(img => (img as HTMLImageElement).decode())
  const split = await capture()
  expect(await bounds(page)).toEqual(box)
  expect([split.width, split.height]).toEqual([after.width, after.height])
  let leftChanges = 0, rightChanges = 0
  // Exclude the handle and its shadow. Require actual source content on the left too.
  for (let y = 1; y < after.height - 1; y++) for (let x = 1; x < after.width - 1; x++) {
    if (Math.abs(x - after.width / 2) < 27) continue
    const i = (y * after.width + x) * 4
    if (after.data[i] === split.data[i] && after.data[i + 1] === split.data[i + 1] && after.data[i + 2] === split.data[i + 2]) continue
    if (x < after.width / 2) leftChanges++
    else rightChanges++
  }
  expect(leftChanges).toBeGreaterThan(0)
  expect(rightChanges).toBe(0)
})

test('tapping anywhere in Split places the divider precisely without panning', async ({ page }, info) => {
  await lighthouse(page)
  await button(page, 'Split').click()
  const tap = (x: number, y: number) => info.project.use.hasTouch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y)
  for (const zoomed of [false, true]) {
    if (zoomed) await button(page, 'Zoom in').click()
    const box = await bounds(page)
    const cx = Math.round(box.x + box.width / 2), cy = Math.round(box.y + box.height / 2)
    // Outside the slider track, on the track, then inside the handle's hit target.
    for (const [x, y] of [[cx - 87, cy - 49], [cx + 64, cy], [cx + 76, cy + 50]]) {
      await tap(x, y)
      await expect.poll(async () => {
        const line = (await art(page).locator('.divider').boundingBox())!
        return Math.abs(line.x + line.width / 2 - x)
      }).toBeLessThan(1)
      expect(await bounds(page)).toEqual(box)
    }
  }
})

test('pressing in Split moves the divider under the pointer at once and dragging carries it', async ({ page }, info) => {
  await lighthouse(page)
  await button(page, 'Split').click()
  const lineX = async () => { const line = (await art(page).locator('.divider').boundingBox())!; return line.x + line.width / 2 }
  const near = (x: number) => expect.poll(async () => Math.abs(await lineX() - x)).toBeLessThan(1)
  const slider = page.getByRole('slider', { name: 'Before and after divider' })
  const touch = info.project.use.hasTouch
  const session = touch ? await page.context().newCDPSession(page) : null
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: number[][]) =>
    session!.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) })
  const press = (x: number, y: number) => touch ? send('touchStart', [[x, y]]) : page.mouse.move(x, y).then(() => page.mouse.down())
  const drag = async (x: number, y: number) => { if (touch) await send('touchMove', [[x, y]]); else await page.mouse.move(x, y, { steps: 4 }) }
  const release = () => touch ? send('touchEnd', []) : page.mouse.up()
  try {
    for (const zoomed of [false, true]) {
      if (zoomed) await button(page, 'Zoom in').click()
      const box = await bounds(page)
      const cx = Math.round(box.x + box.width / 2), cy = Math.round(box.y + box.height / 2)
      // Far from the line: it jumps on press, before release, then follows the drag.
      await press(cx - 90, cy - 40)
      await near(cx - 90)
      await drag(cx - 30, cy + 30)
      await near(cx - 30)
      // A movement inside the tap slop still moves the line exactly.
      await drag(cx - 28, cy + 30)
      await near(cx - 28)
      await release()
      await near(cx - 28)
      // Near the line, within the old grab tolerance: it still lands under the pointer.
      await press(cx - 14, cy)
      await near(cx - 14)
      await drag(cx + 50, cy)
      await near(cx + 50)
      await release()
      // Dragging past an edge clamps to the visible image and never pans.
      const clip = (await art(page).locator('.comparison').boundingBox())!
      await press(cx, cy)
      await drag(Math.max(0, Math.round(clip.x) - 40), cy)
      await release()
      await near(clip.x)
      expect(await bounds(page)).toEqual(box)
    }
    const box = await bounds(page)
    const cx = Math.round(box.x + box.width / 2), cy = Math.round(box.y + box.height / 2)
    await press(cx + 40, cy)
    await release()
    await near(cx + 40)
    if (touch) {
      // A second finger turns the press into a pinch: the line returns to where it was.
      await send('touchStart', [[cx - 80, cy]])
      await near(cx - 80)
      await send('touchStart', [[cx - 80, cy], [cx + 80, cy]])
      await near(cx + 40)
      await send('touchMove', [[cx - 100, cy], [cx + 100, cy]])
      await send('touchEnd', [])
      await expect.poll(async () => (await bounds(page)).width).toBeGreaterThan(box.width)
    } else {
      // Middle and right drags still pan and leave the line alone.
      for (const b of ['middle', 'right'] as const) {
        const before = await bounds(page), value = await slider.inputValue()
        await page.mouse.move(cx, cy)
        await page.mouse.down({ button: b })
        await page.mouse.move(cx + 40, cy - 20, { steps: 5 })
        await page.mouse.up({ button: b })
        const after = await bounds(page)
        expect(Math.abs(after.x - before.x - 40)).toBeLessThan(1)
        expect(Math.abs(after.y - before.y + 20)).toBeLessThan(1)
        expect(await slider.inputValue()).toBe(value)
      }
      await expect(page.locator('.stage')).toHaveCSS('cursor', 'ew-resize')
    }
  } finally { await session?.detach() }
})

test('zoom follows the pointer or pinch midpoint and dragging pans the preview', async ({ page }, info) => {
  await lighthouse(page)
  const initial = await bounds(page)
  const x = Math.round(initial.x + initial.width * 0.4), y = Math.round(initial.y + initial.height * 0.4)
  const anchored = async (dx: number, dy: number) => {
    const box = await bounds(page)
    const sx = box.x + (x - initial.x) * box.width / initial.width
    const sy = box.y + (y - initial.y) * box.height / initial.height
    expect(Math.abs(sx - x - dx)).toBeLessThan(1.5)
    expect(Math.abs(sy - y - dy)).toBeLessThan(1.5)
  }
  if (info.project.use.hasTouch) {
    // Chromium multi-touch uses the same pointer events as the normal one-finger path.
    const session = await page.context().newCDPSession(page)
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: number[][]) =>
      session.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) })
    try {
      await touch('touchStart', [[x - 60, y], [x + 60, y]])
      await touch('touchMove', [[x - 80, y + 15], [x + 100, y + 15]])
      await touch('touchEnd', [])
      await expect.poll(async () => (await bounds(page)).width / initial.width).toBeCloseTo(1.5, 2)
      await anchored(10, 15)
      await touch('touchStart', [[x, y]])
      await touch('touchMove', [[x - 40, y - 20]])
      await touch('touchEnd', [])
      await anchored(-30, -5)
    } finally { await session.detach() }
    await page.touchscreen.tap(x, y)
    await page.touchscreen.tap(x, y)
    await expect.poll(() => bounds(page)).toEqual(initial)
  } else {
    await page.mouse.move(x, y)
    await page.mouse.wheel(0, -120)
    await expect.poll(async () => (await bounds(page)).width).toBeGreaterThan(initial.width)
    await anchored(0, 0)
    const enlarged = await bounds(page)
    await page.mouse.wheel(0, 120)
    await expect.poll(async () => (await bounds(page)).width).toBeLessThan(enlarged.width)
    await anchored(0, 0)
    await button(page, 'Fit image to preview').click()
    for (const button of ['left', 'middle', 'right'] as const) {
      const before = await bounds(page)
      await page.mouse.move(x, y)
      await page.mouse.down({ button })
      await page.mouse.move(x + 40, y - 20, { steps: 5 })
      await page.mouse.up({ button })
      const after = await bounds(page)
      expect(Math.abs(after.x - before.x - 40)).toBeLessThan(1)
      expect(Math.abs(after.y - before.y + 20)).toBeLessThan(1)
    }
  }
})

test('the side inspector slides away, gives the preview its space and reveals an invalid field on Save', async ({ page }, info) => {
  if (info.project.use.hasTouch) await page.setViewportSize({ width: 568, height: 320 })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await lighthouse(page)
  const field = page.getByRole('spinbutton', { name: 'Width' })
  await field.fill('1025')
  const stageWidth = () => page.locator('.stage').evaluate(el => el.clientWidth)
  const initial = await stageWidth()
  const app = page.locator('#app')
  await app.evaluate(el => el.addEventListener('transitionrun', e => {
    if (e.target === el && (e as TransitionEvent).propertyName === 'grid-template-columns') el.dataset.sliding = 'yes'
  }))
  await button(page, 'Hide settings').click()
  await expect(button(page, 'Show settings')).toBeFocused()
  await expect(page.locator('#inspector')).toHaveAttribute('inert', '')
  await expect(app).toHaveAttribute('data-sliding', 'yes')
  await expect.poll(stageWidth).toBe(page.viewportSize()!.width)
  await button(page, 'Show settings').click()
  await expect.poll(stageWidth).toBe(initial)
  await expect(field).toHaveValue('1025')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await button(page, 'Hide settings').click()
  await expect(app).toHaveCSS('transition-duration', '0s')
  await page.locator('#save').dispatchEvent('click')
  await expect(field).toBeFocused()
  await expect(field).toBeInViewport()
})

test('Save PNG in Save options downloads the selected scale and returns focus', async ({ page }) => {
  await lighthouse(page)
  const options = button(page, /^Save options,/)
  await options.click()
  await button(page, '2×').click()
  const save = page.locator('#export-options').getByRole('button', { name: 'Save PNG', exact: true })
  const copy = button(page, 'Copy')
  if (await copy.isVisible()) expect((await save.boundingBox())!.x).toBeGreaterThan((await copy.boundingBox())!.x)
  const [file] = await Promise.all([page.waitForEvent('download'), save.click()])
  await expect(page.locator('#export-options')).toBeHidden()
  await expect(options).toBeFocused()
  const { img } = await decodeImage(await readFile(await file.path()), 'image/png')
  const original = await art(page).locator('canvas').evaluate((el: HTMLCanvasElement) => [el.width, el.height])
  expect([img.width, img.height]).toEqual(original.map(d => 2 * d))
})

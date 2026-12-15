import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { decodeImage, encodePng } from '../../prototype/src/lib/decode.ts'
import { originalStyle } from '../../prototype/src/lib/core/pipeline.ts'

// The colour limit applies to every style, the shown count is the exported one, and the thumbnails follow it.
const STYLES = ['original', 'nearest', 'grid', 'clean', 'smooth', 'outline']
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true })
const limit = (page: Page, n: string) => page.getByRole('group', { name: 'Colors' }).getByRole('button', { name: n, exact: true })

async function openLighthouse(page: Page) {
  await page.goto('/')
  await button(page, /^Image and examples,/).click()
  await button(page, 'Lighthouse').click()
  await expect(page.getByRole('img', { name: /^Pixel art, 144 by 96 pixels/ })).toBeVisible()
  await expect(page.locator('#save')).toBeEnabled()
}

const visible = (data: Uint8ClampedArray | Uint8Array) => {
  const seen = new Set<string>()
  for (let p = 0; p < data.length; p += 4) if (data[p + 3]) seen.add(`${data[p]},${data[p + 1]},${data[p + 2]},${data[p + 3]}`)
  return seen
}

async function thumbnail(page: Page, style: string) {
  return page.locator(`label:has(input[name=style][value=${style}]) canvas.thumb`).evaluate((canvas: HTMLCanvasElement) =>
    Array.from(canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data))
}

async function exported(page: Page, style: string) {
  if (!await page.locator('#panel-style').isVisible()) await page.locator('[aria-controls=panel-style]').click()
  await page.locator(`label:has(input[name=style][value=${style}])`).click()
  await expect(page.locator(`input[name=style][value=${style}]`)).toBeChecked()
  await expect(page.locator('#save')).toBeEnabled()
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#save').click()])
  return (await decodeImage(await readFile(await download.path()), 'image/png')).img
}

test('every style follows the colour limit after rapid switching, with matching count and thumbnails', async ({ page }, testInfo) => {
  test.setTimeout(120_000)
  await openLighthouse(page)
  if (testInfo.project.name === 'phone') await page.locator('[aria-controls=panel-colours]').click()
  const autoOriginal = await thumbnail(page, 'original')
  // rapid switching: only the last choice may end up on screen
  for (const n of ['4', '16', 'Auto', '64', '8']) await limit(page, n).click()
  await expect(limit(page, '8')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('#save')).toBeEnabled()
  for (const style of STYLES) {
    const img = await exported(page, style)
    const colours = visible(img.data)
    expect(colours.size, style).toBeLessThanOrEqual(8)
    // D78: Original follows the size like every other style.
    expect([img.width, img.height]).toEqual([144, 96])
    await expect(page.locator('#panel-colours')).toContainText(`${colours.size} color`)
    await expect(page.locator('#panel-colours .swatches span')).toHaveCount(colours.size)
    // the thumbnail shows this style's own limited pixels
    for (const c of visible(Uint8ClampedArray.from(await thumbnail(page, style)))) expect(colours.has(c), `${style} thumbnail ${c}`).toBe(true)
  }
  // Same region: the 8-colour Original thumbnail is the auto one with fewer colours, not another part of the picture.
  const limited = await thumbnail(page, 'original')
  let diff = 0
  for (let i = 0; i < limited.length; i++) diff += Math.abs(limited[i] - autoOriginal[i])
  expect(diff / limited.length).toBeLessThan(24)
  expect(limited).not.toEqual(autoOriginal)

  if (testInfo.project.name === 'phone') await page.locator('[aria-controls=panel-colours]').click()
  await limit(page, 'Auto').click()
  await expect(page.locator('#save')).toBeEnabled()
  await expect.poll(() => thumbnail(page, 'original')).toEqual(autoOriginal)
})

for (const [kind, width, height] of [
  ['gradient', 128, 96], ['soft', 64, 64], ['one', 1, 1], ['strip', 3000, 200], ['exact', 48, 16],
] as const) test(`limited direct exports on ${kind}`, async ({ page }) => {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const alpha = kind === 'soft' ? [0, 127, 128, 255][Math.min(3, x, y, 63 - x, 63 - y)] : 255
    data.set(kind === 'exact' ? [x % 4 * 70, 100, 90, 255] : [x % 256, y * 2, (x + y) % 256, alpha], (y * width + x) * 4)
  }
  await page.goto('/')
  await expect(page.locator('#save')).toBeEnabled()
  const buffer = Buffer.from(encodePng({ width, height, data }))
  await page.locator('input[type=file]').setInputFiles({ name: kind + '.png', mimeType: 'image/png', buffer })
  const section = async (id: string) => {
    if (!await page.locator('#panel-' + id).isVisible()) await page.locator('[aria-controls=panel-' + id + ']').click()
  }
  await expect(page.locator('#size-w')).not.toHaveValue('144')
  await section('size')
  const field = page.locator('#size-w')
  await field.fill(String(Math.min(32, width)))
  await field.press('Enter')
  await expect(page.locator('#save')).toBeEnabled({ timeout: 15000 })
  await section('colours')
  await limit(page, '4').click()
  await expect(page.locator('#save')).toBeEnabled({ timeout: 15000 })
  if (kind === 'soft') {
    await section('tools')
    await page.getByText('Crop empty space', { exact: true }).click()
    await expect(page.locator('#save')).toBeEnabled()
    await page.getByText('Remove background', { exact: true }).click()
    await expect(page.locator('#save')).toBeEnabled()
  }
  if (kind === 'gradient') {
    await section('size')
    await button(page, 'Keep shape').click()
    const heightField = page.getByRole('spinbutton', { name: 'Height' })
    await heightField.fill('15')
    await heightField.press('Enter')
    await button(page, 'Fill').click()
    await button(page, 'Stretch').click()
  }
  let size: [number, number] = [0, 0]
  for (const style of ['nearest', 'original']) {
    const img = await exported(page, style)
    const count = visible(img.data).size
    expect(count).toBeLessThanOrEqual(4)
    await expect(page.locator('#panel-colours .swatches span')).toHaveCount(count)
    if (style === 'nearest' && kind === 'gradient') expect([img.width, img.height]).toEqual([32, 15])
    if (style === 'nearest') size = [img.width, img.height]
    if (style === 'original') {
      // D78: the source resized to the same size and fit as Nearest, then limited; Crop empty space then cuts it.

      expect([img.width, img.height]).toEqual(size)
      const fit = kind === 'gradient' ? 'stretch' : 'contain'
      const [w, h] = kind === 'soft' ? [32, 32] : size, x0 = (w - size[0]) / 2, y0 = (h - size[1]) / 2
      const engine = originalStyle({ width, height, data }, { targetW: w, targetH: h, fit, colors: 4 }).image
      const cut = Buffer.concat(Array.from({ length: size[1] }, (_, y) => Buffer.from(engine.data.slice(4 * ((y + y0) * w + x0), 4 * ((y + y0) * w + x0 + size[0])))))
      if (kind === 'soft') expect(size[0]).toBeLessThan(32)
      expect(Buffer.from(img.data).equals(cut)).toBe(true)
      if (kind === 'one') expect(Buffer.from(img.data).equals(Buffer.from(data))).toBe(true)
      if (kind === 'soft') expect(img.data.every((v, i) => i % 4 !== 3 || v === 0 || v === 255)).toBe(true)
    }
  }
  await button(page, 'Before').click()
  const source = page.locator('img.src')
  const sourceCount = await source.evaluate(async (img: HTMLImageElement) => {
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, 0, 0)
    return new Set(new Uint32Array(ctx.getImageData(0, 0, canvas.width, canvas.height).data.buffer)).size
  })
  if (kind !== 'one' && kind !== 'exact') expect(sourceCount).toBeGreaterThan(4)
})

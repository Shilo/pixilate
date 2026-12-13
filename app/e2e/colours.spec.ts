import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { decodeImage } from '../../prototype/src/lib/decode.ts'

// The colour limit applies to every style, the shown count is the exported one, and the thumbnails follow it.
const STYLES = ['original', 'nearest', 'grid', 'clean', 'smooth']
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
  await page.locator(`label:has(input[name=style][value=${style}])`).click()
  await expect(page.locator(`input[name=style][value=${style}]`)).toBeChecked()
  await expect(page.locator('#save')).toBeEnabled()
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#save').click()])
  return (await decodeImage(await readFile(await download.path()), 'image/png')).img
}

test('every style follows the colour limit after rapid switching, with matching count and thumbnails', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'phone', 'the phone layout folds these panels; the desktop run covers the pixels')
  test.setTimeout(120_000)
  await openLighthouse(page)
  const autoOriginal = await thumbnail(page, 'original')
  // rapid switching: only the last choice may end up on screen
  for (const n of ['4', '16', 'Auto', '64', '8']) await limit(page, n).click()
  await expect(limit(page, '8')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('#save')).toBeEnabled()
  for (const style of STYLES) {
    const img = await exported(page, style)
    const colours = visible(img.data)
    expect(colours.size, style).toBeLessThanOrEqual(8)
    if (style === 'original') expect([img.width, img.height]).toEqual([576, 384])
    else expect([img.width, img.height]).toEqual([144, 96])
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

  await limit(page, 'Auto').click()
  await expect(page.locator('#save')).toBeEnabled()
  await expect.poll(() => thumbnail(page, 'original')).toEqual(autoOriginal)
})

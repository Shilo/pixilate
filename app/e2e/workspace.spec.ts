import { expect, test, type Page } from '@playwright/test'
import { encodePng } from '../../prototype/src/lib/decode.ts'

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true })

const imageMenu = (page: Page) => button(page, /^Image and examples,/)
async function sample(page: Page, name: string) {
  await imageMenu(page).click()
  await button(page, name).click()
}

async function openCat(page: Page) {
  await page.goto('/')
  await sample(page, 'Calico cat')
  await expect(page.getByRole('img', { name: /^Pixel art, 36 by 30 pixels/ })).toBeVisible()
  await expect(page.locator('#save')).toBeEnabled()
}

test('samples follow the real import path and help and theme controls work', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('response', response => { if (response.status() >= 400) errors.push(response.url()) })
  await page.goto('/')
  const brand = page.getByRole('heading', { name: 'Pixilate', exact: true }).locator('img')
  const small = await page.evaluate(() => matchMedia('(max-width: 67rem)').matches)
  await expect(brand).toHaveJSProperty('currentSrc', new URL(small ? 'brand/mark.svg' : 'brand/inline.svg', page.url()).href)
  const more = button(page, 'More')
  await more.click()
  await page.getByRole('menuitem', { name: 'How it works' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(more).toBeFocused()
  await more.click()
  await page.getByRole('menuitem', { name: 'Switch to light mode' }).click()
  await page.reload()
  await expect(brand).toHaveJSProperty('currentSrc', new URL(small ? 'brand/mark-light.svg' : 'brand/inline-light.svg', page.url()).href)
  await expect.poll(() => brand.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  await more.click()
  await expect(page.getByRole('menuitem', { name: 'Switch to dark mode' })).toBeVisible()
  await page.keyboard.press('Escape')
  await sample(page, 'Floating island')
  await expect(page.getByRole('img', { name: /^Pixel art, 36 by 34 pixels/ })).toBeVisible()
  await sample(page, 'Mountain lake')
  await expect(page.locator('#save')).toHaveAccessibleName('Save PNG · 256 × 160', { timeout: 15000 })
  await expect(page.locator('#grid-state')).toBeVisible() // phones open Size when the size is only a start
  await button(page, '64 × 40').click()
  await expect(page.getByRole('img', { name: /^Pixel art, 64 by 40 pixels/ })).toBeVisible({ timeout: 15000 })
  await expect(page.locator('#save')).toHaveAccessibleName('Save PNG · 64 × 40')
  if (!await page.locator('.styles').isVisible()) await button(page, 'Style').click()
  await expect(page.locator('.styles .on .best')).toBeVisible()
  await expect(page.locator('.styles .on .name')).toHaveText('Clean') // D104
  const warnings = page.locator('.style-info .notes.on'), description = page.locator('.descriptions .on')
  await expect(page.locator('.style-info')).toHaveCount(0) // a WebP alone is nothing to warn about
  // Switching styles never moves the rest of the panel, with the warnings closed or open.
  for (const open of [false, true]) {
    if (open) {
      // 4 × 4 blocks whose colors also repeat in no larger block, so 2 × 2 fits as well
      const n = 64, data = new Uint8ClampedArray(n * n * 4)
      for (let i = 0; i < n * n; i++) {
        const x = i % n >> 2, y = Math.floor(i / n) >> 2
        data.set([[200, 40, 40, 255], [40, 200, 40, 255], [40, 40, 200, 255]][(x * x + 3 * y * y + x * y) % 3], i * 4)
      }
      await page.locator('input[type=file]').setInputFiles({ name: 'blocks.png', mimeType: 'image/png', buffer: Buffer.from(encodePng({ width: n, height: n, data })) })
      await expect(page.locator('.filename')).toContainText('blocks.png')
      await expect(page.locator('#save')).toBeEnabled()
      if (!await page.locator('.styles').isVisible()) await button(page, 'Style').click()
      await page.locator('.styles input[value=grid]').locator('..').click() // the recommended Nearest has nothing to warn about
      await expect(warnings).toBeHidden()
      await page.locator('.style-info summary').click()
    }
    const heights = new Set<number>(), texts = new Set<string>()
    for (const id of ['original', 'nearest', 'adaptive', 'grid', 'smooth', 'clean']) {
      await page.locator(`.styles input[value=${id}]`).locator('..').click()
      await expect(page.locator(`.styles input[value=${id}]`)).toBeChecked()
      await expect(description).toHaveCount(1)
      texts.add(await description.innerText())
      heights.add(await page.locator('#panel-style').evaluate(node => node.getBoundingClientRect().height))
    }
    expect(texts.size).toBe(6)
    expect([...heights]).toHaveLength(1)
  }
  await expect(warnings).toContainText('Several grid sizes fit this image')
  expect(errors).toEqual([])
})

test('compare, zoom and style selection preserve the inspected area', async ({ page }) => {
  await openCat(page)
  const preview = page.getByRole('group', { name: 'Preview', exact: true })
  const scroll = () => preview.evaluate(el => el.scrollLeft)
  await button(page, 'Zoom in').click()
  await button(page, 'Zoom in').click()
  await preview.focus()
  await preview.press('Shift+ArrowRight')
  const x = await scroll()
  expect(x).toBeGreaterThan(0)
  await preview.press('b')
  await expect(button(page, 'Before')).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(scroll).toBeCloseTo(x, 0)
  await preview.press('2')
  await expect(button(page, 'After')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('radio', { name: /^Faithful/ })).toBeChecked()
  await expect.poll(scroll).toBeCloseTo(x, 0)

  await button(page, 'Split').click()
  const handle = page.getByRole('slider', { name: 'Before and after divider' })
  await expect(handle).toHaveValue('50')
  await handle.press('Home')
  await expect(handle).toHaveAttribute('aria-valuetext', '0% original, 100% pixel art')
  await handle.press('ArrowRight')
  await expect.poll(() => handle.evaluate(el => (el as HTMLInputElement).valueAsNumber)).toBeGreaterThan(0)
  const rect = (await handle.boundingBox())!
  await handle.click({ position: { x: rect.width * 0.7, y: rect.height / 2 } })
  await expect.poll(() => handle.evaluate(el => (el as HTMLInputElement).valueAsNumber)).toBeGreaterThan(60)
  await expect.poll(scroll).toBeCloseTo(x, 0)
  await preview.focus()
  await page.keyboard.down('Space')
  await expect(button(page, 'Before')).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Tab')
  await page.keyboard.up('Space')
  await expect(button(page, 'Split')).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'Fit image to preview').click()
  await expect.poll(scroll).toBe(0)
  await button(page, 'Grid lines').click()
  await expect(page.locator('.pixgrid')).toBeVisible()
  await expect(page.locator('#save')).toHaveAccessibleName('Save PNG · 36 × 30')
})

test('preview controls and export remain reachable in small portrait and landscape windows', async ({ page }) => {
  await openCat(page)
  for (const [width, height] of [[320, 568], [568, 320], [844, 390], [1024, 768]]) {
    await page.setViewportSize({ width, height })
    await expect(button(page, 'Fit image to preview')).toBeVisible()
    await expect.poll(() => page.evaluate(() => {
      const clipped = Array.from(document.querySelectorAll('.bar button, .export-bar button, .mobile-tools button'))
        .filter(el => el.clientWidth > 0)
        .filter(el => {
          const rect = el.getBoundingClientRect()
          return rect.left < -1 || rect.right > innerWidth + 1 || el.scrollWidth > el.clientWidth + 1
        })
      return clipped.map(el => el.getAttribute('aria-label') || el.textContent)
    })).toEqual([])
    const level = button(page, /Zoom level.*Show at actual size/)
    await level.click()
    await expect(level).toHaveText('1×')
    await expect(page.locator('#save')).toHaveAccessibleName('Save PNG · 36 × 30')
    await button(page, 'Fit image to preview').click()
    await expect(page.locator('#save')).toBeEnabled()
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
  }
})

test('short landscape can reach Size, Tools, enlargement and download by touch or keyboard', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 568, height: 320 })
  await openCat(page)
  const touch = testInfo.project.use.hasTouch
  const width = page.getByRole('spinbutton', { name: 'Width' })
  if (touch) await width.tap()
  else {
    await button(page, 'Size Presets').focus()
    await page.keyboard.press('Tab')
  }
  await expect(width).toBeFocused()
  await expect(width).toBeInViewport({ ratio: 1 })

  const limit = page.getByRole('group', { name: 'Colors' }).getByRole('button', { name: '8', exact: true })
  if (touch) await limit.tap()
  else await limit.press('Enter')
  await expect(page.locator('#panel-colours .swatches span')).toHaveCount(8)
  await expect(page.locator('#panel-colours')).toContainText('8 colors used')
  const crop = page.getByRole('switch', { name: 'Crop empty space' })
  await crop.scrollIntoViewIfNeeded()
  await expect(crop).toBeInViewport()
  await button(page, 'Reset edits').click()
  await expect(page.locator('#panel-colours .swatches span')).toHaveCount(12)
  await expect(page.getByRole('group', { name: 'Preview', exact: true })).toBeInViewport({ ratio: 1 })

  const options = button(page, /^Save options,/)
  if (touch) await options.tap()
  else await options.press('Enter')
  await expect(page.getByRole('heading', { name: 'Save options' })).toBeInViewport()
  const twice = button(page, '2×')
  if (touch) await twice.tap()
  else await twice.press('Enter')
  const save = page.locator('#save')
  await expect(save).toHaveAccessibleName('Save PNG · 72 × 60')
  const [file] = await Promise.all([page.waitForEvent('download'), touch ? save.tap() : save.press('Enter')])
  await expect(save).toBeInViewport({ ratio: 1 })
  expect(file.suggestedFilename()).toMatch(/-36x30@2x\.png$/)
})

test('the focused size field stays above a resized viewport and keeps its draft', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openCat(page)
  await button(page, /^Size,/).press('Enter')
  const heading = page.getByRole('heading', { name: 'Size Presets', exact: true })
  await expect(heading).toBeFocused()
  await expect(heading).toHaveCSS('outline-style', 'solid')
  const width = page.getByRole('spinbutton', { name: 'Width' })
  await width.focus()
  await width.fill('1025')
  // Simulate the space left above a software keyboard. This does not install a native keyboard.
  await page.setViewportSize({ width: 390, height: 424 })
  await expect(width).toBeInViewport({ ratio: 1 })
  await expect(width).toBeFocused()
  await expect(width).toHaveValue('1025')
  await expect(page.locator('#size-w-err')).toBeInViewport({ ratio: 1 })
  await expect(page.locator('#save')).toBeDisabled()
  await width.fill('48')
  await width.press('Enter')
  await expect(page.locator('#save')).toHaveAccessibleName('Save PNG · 48 × 40')
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(width).toBeInViewport({ ratio: 1 })
  await expect(width).toHaveValue('48')
  await width.fill('1025')
  await button(page, 'Done').click()
  await page.locator('#save').dispatchEvent('click')
  await expect(width).toBeFocused()
  await expect(width).toHaveValue('1025')
})

test('large text reflows on narrow screens without blocking comparison or export', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto('/')
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%' })
  const fits = () => page.evaluate(() => ({
    width: document.documentElement.scrollWidth,
    clipped: [...document.querySelectorAll('.top button, .bar button, .mobile-tools button')]
      .filter(el => {
        if (!el.clientWidth) return false
        const r = el.getBoundingClientRect()
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
        return el.scrollWidth > el.clientWidth + 1 || !el.contains(hit)
      })
      .map(el => el.getAttribute('aria-label') || el.textContent),
  }))
  await expect.poll(fits).toEqual({ width: 320, clipped: [] })
  await sample(page, 'Calico cat')
  await expect(page.locator('#save')).toBeEnabled()
  for (const [width, height] of [[320, 568], [390, 844]]) {
    await page.setViewportSize({ width, height })
    await expect.poll(fits).toEqual({ width, clipped: [] })
    await button(page, 'Before').click()
    await button(page, 'After').click()
    await expect(page.locator('#save')).toBeInViewport({ ratio: 1 })
  }
})

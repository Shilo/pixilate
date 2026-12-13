import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

const catalog = async (id: string) => JSON.parse(await readFile(new URL('../src/locales/' + id + '.json', import.meta.url), 'utf8'))
const languages = ['en', 'de', 'es', 'fr', 'id', 'ja', 'ko', 'pt-BR', 'tr', 'zh-Hans']
const stored = (page: Page) => page.evaluate(() => localStorage.getItem('pixilate.locale'))
const current = (page: Page) => page.locator('html')
const picker = (page: Page) => page.getByRole('combobox')
const more = (page: Page) => page.locator('.more-btn')

for (const theme of ['dark', 'light']) test(`themed language picker supports keyboard selection in ${theme} mode`, async ({ page, isMobile }) => {
  await page.addInitScript(mode => localStorage.setItem('pixilate-theme', mode), theme)
  if (!isMobile && theme === 'dark') await page.setViewportSize({ width: 1920, height: 951 })
  await page.goto('/')
  await expect(page.locator('#save')).toBeEnabled()
  await expect(current(page)).toHaveAttribute('data-theme', theme)
  await more(page).click()
  const select = picker(page)
  await select.click()
  await expect(select).toHaveCSS('appearance', 'base-select')
  const option = select.locator('option:checked')
  await expect(option).toBeInViewport()
  const active = await page.locator('.language:visible').evaluate(el => getComputedStyle(el).backgroundColor)
  expect(active).not.toBe('rgba(0, 0, 0, 0)')
  await expect(option).toHaveCSS('background-color', active)
  const box = await option.boundingBox()
  expect(box!.x).toBeGreaterThan(0)
  expect(box!.x + box!.width).toBeLessThan(page.viewportSize()!.width)
  expect(box!.height).toBeGreaterThanOrEqual(isMobile ? 44 : 38)
  expect(box!.y).toBeGreaterThan(0)
  // The picker opens in place of the More menu: right-aligned under its button, or held 12px inside the screen.
  const button = (await page.locator('.more-btn').boundingBox())!
  const right = box!.x + box!.width + 8 // option inset including the menu border
  const vw = page.viewportSize()!.width
  const edge = Math.min(Math.max(button.x + button.width, Math.min(280, vw - 24) + 12), vw - 12)
  expect(Math.abs(right - edge)).toBeLessThan(2)
  expect(box!.y).toBeGreaterThan(button.y + button.height)
  expect(box!.y).toBeLessThan(isMobile ? 140 : 80)
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  const last = await select.locator('option').last().getAttribute('value')
  await expect(current(page)).toHaveAttribute('lang', last!)
})

async function selectLanguage(page: Page, id: string, expected = id) {
  await more(page).click()
  await picker(page).selectOption(id)
  await expect(current(page)).toHaveAttribute('lang', expected)
  await expect(picker(page)).toHaveValue(id)
  await page.keyboard.press('Escape')
}

test('all ten languages update the active workspace without resetting the preview or changing the PNG', async ({ page }) => {
  await page.goto('/')
  const canvas = page.locator('.art canvas')
  await expect(canvas).toBeVisible()
  const original = await canvas.elementHandle()
  await expect(page.getByText('Drop or paste an image', { exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Zoom in' }).click()
  await page.getByRole('button', { name: 'Split', exact: true }).click()
  const slider = page.getByRole('slider')
  await slider.press('Home')
  await slider.press('ArrowRight')
  const position = await slider.inputValue()
  const zoom = await page.locator('.zoom .level').textContent()
  const download = async () => {
    const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#save').click()])
    return { name: file.suggestedFilename(), data: await readFile(await file.path()) }
  }
  const before = await download()
  const options = page.locator('.more select option')
  expect((await options.evaluateAll(nodes => nodes.map(el => el.getAttribute('value')))).sort()).toEqual(['', ...languages].sort())
  for (const id of languages) {
    const words = await catalog(id)
    await selectLanguage(page, id)
    await expect(page).toHaveTitle(words.pageTitle)
    await expect(page.locator('.open')).toHaveAccessibleName(words.openImage)
    await expect(page.locator('.filename')).toContainText(words.samples_lighthouse)
    await expect(page.locator('.bar .glass-segmented__item').nth(1)).toHaveText(words.split)
    await expect(slider).toHaveAccessibleName(words.splitPosition)
    await expect(slider).toHaveValue(position)
    await expect(page.locator('.zoom .level')).toHaveText(zoom!)
    await expect(page.locator('#h-size')).toHaveText(words.outputSize)
    await expect(page.locator('#save .full')).toHaveText(words.savePng)
    expect(await canvas.evaluate((el, previous) => el === previous, original)).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  const after = await download()
  expect(after.name).toEqual(before.name)
  expect(after.data.equals(before.data)).toBe(true)
})

test('language changes translate existing validation and retain the draft', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('#save')).toBeEnabled()
  const width = page.locator('#size-w')
  if (!await width.isVisible()) await page.getByRole('button', { name: /^Size,/ }).click()
  await width.fill('1025')
  await expect(page.locator('#size-w-err')).toHaveText('Max 1024 px. Enlarge on save.')
  await selectLanguage(page, 'fr')
  await expect(width).toHaveValue('1025')
  await expect(width).toHaveAccessibleName('Largeur')
  await expect(page.locator('#size-w-err')).toHaveText((await catalog('fr')).errOver)
  await expect(page.locator('#save')).toBeDisabled()
  await width.fill('48')
  await width.press('Enter')
  await expect(page.locator('#save')).toBeEnabled()
  await expect(page.locator('#size-h')).toHaveValue('32')
  await selectLanguage(page, 'en')
  await expect(page.locator('#save')).toHaveAccessibleName('Save PNG · 48 × 32')
  await expect(page.locator('.size')).toContainText('Height 32 keeps')
})

test('long translations fit on a small screen even when preferences cannot be stored', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Storage disabled', 'SecurityError') } })
  })
  await page.goto('/')
  await expect(page.locator('#save')).toBeEnabled()
  for (const id of ['fr', 'es', 'pt-BR', 'de']) {
    await selectLanguage(page, id)
    const clipped = await page.locator('.top .example, .top button, .bar button, .mobile-tools button, .mobile-tools button > span:last-child')
      .evaluateAll(elements => elements.filter(el => {
        const rect = el.getBoundingClientRect()
        return rect.width && (el.scrollWidth > el.clientWidth + 1 || rect.left < 0 || rect.right > innerWidth + 1)
      }).map(el => el.textContent))
    expect(clipped, id).toEqual([])
    const tools = page.locator('.mobile-tools button:last-child > span:last-child')
    expect(await tools.evaluate(el => el.clientHeight <= 1.5 * parseFloat(getComputedStyle(el).fontSize))).toBe(true)
  }
})

test.describe('automatic language', () => {
  test.use({ locale: 'pt-PT' })

  test('detects regional variants, remembers an override and returns to Automatic', async ({ page }) => {
    await page.goto('/')
    await expect(current(page)).toHaveAttribute('lang', 'pt-BR')
    expect(await stored(page)).toBeNull()
    await selectLanguage(page, 'ja')
    expect(await stored(page)).toBe('ja')
    await page.reload()
    await expect(current(page)).toHaveAttribute('lang', 'ja')
    await expect(page.locator('.open')).toHaveAccessibleName('画像を開く')
    await selectLanguage(page, '', 'pt-BR')
    expect(await stored(page)).toBeNull()
    await page.reload()
    await expect(current(page)).toHaveAttribute('lang', 'pt-BR')
    await expect(page.locator('#save')).toBeEnabled()
  })
})

test('a failed language download keeps the working language and image', async ({ page }) => {
  await page.route('**/assets/de-*.js', route => route.fulfill({ status: 503 }))
  await page.goto('/')
  await expect(page.locator('.art canvas')).toBeVisible()
  await more(page).click()
  await picker(page).selectOption('de')
  await expect(page.getByRole('alert')).toContainText('Couldn’t load that language')
  await expect(current(page)).toHaveAttribute('lang', 'en')
  await expect(picker(page)).toHaveValue('')
  expect(await stored(page)).toBeNull()
  await expect(page.locator('#save')).toBeEnabled()
})

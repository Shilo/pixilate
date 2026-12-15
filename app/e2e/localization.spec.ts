import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

const catalog = async (id: string) => JSON.parse(await readFile(new URL('../src/locales/' + id + '.json', import.meta.url), 'utf8'))
const languages = ['en', 'de', 'es', 'fr', 'id', 'ja', 'ko', 'pt-BR', 'tr', 'zh-Hans']
const stored = (page: Page) => page.evaluate(() => localStorage.getItem('pixilate.locale'))
const current = (page: Page) => page.locator('html')
const more = (page: Page) => page.locator('.more-btn')
const languageRow = (page: Page) => page.locator('#more-menu [aria-haspopup="menu"]')
const choices = (page: Page) => page.locator('#more-menu [role="menuitemradio"]')
// Automatic is the first choice; every language is labelled in its own script.
const choice = (page: Page, id: string) => id ? choices(page).filter({ has: page.locator(`[lang="${id}"]`) }) : choices(page).first()

async function openLanguages(page: Page) {
  await more(page).click()
  await languageRow(page).click()
}

for (const theme of ['dark', 'light']) test(`language menu supports keyboard selection in ${theme} mode`, async ({ page, isMobile }) => {
  await page.addInitScript(mode => localStorage.setItem('pixilate-theme', mode), theme)
  if (!isMobile && theme === 'dark') await page.setViewportSize({ width: 1920, height: 951 })
  await page.goto('/')
  await expect(page.locator('#save')).toBeEnabled()
  await expect(current(page)).toHaveAttribute('data-theme', theme)
  await more(page).click()
  await expect(languageRow(page)).toBeFocused()
  await page.keyboard.press('ArrowRight')
  const checked = choices(page).and(page.locator('[aria-checked="true"]'))
  await expect(checked).toBeFocused()
  await expect(checked).toBeInViewport()
  const box = (await checked.boundingBox())!
  expect(box.x).toBeGreaterThan(0)
  expect(box.x + box.width).toBeLessThan(page.viewportSize()!.width)
  expect(box.height).toBeGreaterThanOrEqual(isMobile ? 44 : 38)
  // Escape steps back to the Language row without closing the menu.
  await page.keyboard.press('Escape')
  await expect(languageRow(page)).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('End')
  const last = await choices(page).last().locator('[lang]').getAttribute('lang')
  await page.keyboard.press('Enter')
  await expect(current(page)).toHaveAttribute('lang', last!)
  await expect(page.locator('#more-menu')).toBeHidden()
  await expect(more(page)).toBeFocused()
})

test.describe('language submenu with a mouse', () => {
  test.skip(({ isMobile }) => isMobile, 'hover needs a fine pointer')
  const flyout = (page: Page) => page.locator('#more-menu .child')

  test('hovering opens the flyout and Escape closes only the flyout', async ({ page }) => {
    await page.goto('/')
    await more(page).click()
    await languageRow(page).hover()
    await expect(flyout(page)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(flyout(page)).toBeHidden()
    await expect(page.locator('#more-menu')).toBeVisible()
  })

  test('hovering away from a keyboard-opened flyout returns focus to its row', async ({ page }) => {
    await page.goto('/')
    await more(page).click()
    await expect(languageRow(page)).toBeFocused()
    await page.keyboard.press('ArrowRight')
    await expect(choices(page).and(page.locator('[aria-checked="true"]'))).toBeFocused()
    await page.getByRole('menuitem', { name: 'How it works' }).hover()
    await expect(flyout(page)).toBeHidden()
    await expect(languageRow(page)).toBeFocused()
  })

  test('without room beside the menu a hover keeps the menu in place', async ({ page }) => {
    await page.setViewportSize({ width: 568, height: 800 })
    await page.goto('/')
    await more(page).click()
    await languageRow(page).hover()
    await page.waitForTimeout(400)
    await expect(languageRow(page)).toBeVisible()
    await expect(page.locator('#more-menu .back')).toHaveCount(0)
    await languageRow(page).click()
    await expect(page.locator('#more-menu .back')).toBeVisible()
  })
})

async function selectLanguage(page: Page, id: string, expected = id) {
  await openLanguages(page)
  await choice(page, id).click()
  await expect(current(page)).toHaveAttribute('lang', expected)
  await expect(page.locator('#more-menu')).toBeHidden()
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
  await openLanguages(page)
  expect((await choices(page).evaluateAll(rows => rows.map(row => row.querySelector('[lang]')?.getAttribute('lang') ?? ''))).sort())
    .toEqual(['', ...languages].sort())
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(page.locator('#more-menu')).toBeHidden()
  for (const id of languages) {
    const words = await catalog(id)
    await selectLanguage(page, id)
    await expect(page).toHaveTitle(words.pageTitle)
    await expect(page.locator('.open')).toHaveAccessibleName(words.openImage)
    await expect(page.locator('.filename')).toContainText(words.samples_lighthouse)
    await expect(page.locator('.bar .glass-segmented__item').nth(2)).toHaveText(words.split)
    await expect(slider).toHaveAccessibleName(words.splitPosition)
    await expect(slider).toHaveValue(position)
    await expect(page.locator('.zoom .level')).toHaveText(zoom!)
    await expect(page.locator('#h-size')).toContainText(words.size)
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
  await expect(page.locator('#grid-state')).toContainText('Smaller than the pixel grid')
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
  await openLanguages(page)
  await choice(page, 'de').click()
  await expect(page.getByRole('alert')).toContainText('Couldn’t load that language')
  await expect(current(page)).toHaveAttribute('lang', 'en')
  await openLanguages(page)
  await expect(choice(page, '')).toHaveAttribute('aria-checked', 'true')
  expect(await stored(page)).toBeNull()
  await expect(page.locator('#save')).toBeEnabled()
})

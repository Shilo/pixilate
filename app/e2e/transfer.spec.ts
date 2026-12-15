import { readFile } from 'node:fs/promises'
import { expect, test, type Locator, type Page, type Request } from '@playwright/test'
import { decodeImage } from '../../prototype/src/lib/decode.ts'

const sample = (name: string) => readFile(new URL(`../public/samples/${name}.png`, import.meta.url))
const menu = (page: Page) => page.getByRole('button', { name: /^Image and examples,/ })
const discord = 'https://cdn.discordapp.com/**'
const headers = { 'access-control-allow-origin': '*' }
const signed = 'https://cdn.discordapp.com/attachments/111111111111111111/222222222222222222/cat.png' +
  '?ex=7fffffff&is=7ffeadff&hm=' + '1234abcd'.repeat(8)

async function savedSize(page: Page) {
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#save').click()])
  const { img } = await decodeImage(await readFile(await download.path()), 'image/png')
  return [img.width, img.height]
}

// Synthetic clipboard events do not insert text. Cancellation tells us whether native paste is allowed.
async function transfer(target: Locator, type: 'paste' | 'drop', data: Buffer | Record<string, string>) {
  return target.evaluate((el, { type, payload }) => {
    const transfer = new DataTransfer()
    if (Array.isArray(payload)) {
      transfer.items.add(new File([Uint8Array.from(payload)], 'island.png', { type: 'image/png' }))
    } else {
      for (const [mime, text] of Object.entries(payload)) transfer.setData(mime, text)
    }
    const init = { bubbles: true, cancelable: true }
    if (type === 'paste') return !el.dispatchEvent(new ClipboardEvent(type, { ...init, clipboardData: transfer }))
    const drag = { ...init, dataTransfer: transfer }
    return !el.dispatchEvent(new DragEvent('dragover', drag)) && !el.dispatchEvent(new DragEvent('drop', drag))
  }, { type, payload: Buffer.isBuffer(data) ? [...data] : data })
}

test.beforeEach(async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin
  await page.route(url => url.origin !== origin && /^https?:$/.test(url.protocol), route => route.abort())
  await page.goto('/')
  await expect(page.locator('#save')).toBeEnabled({ timeout: 15_000 })
})

test('a focused Size field keeps numeric paste native and accepts a pasted image', async ({ page }) => {
  const width = page.getByRole('spinbutton', { name: 'Width' })
  if (!await width.isVisible()) await page.getByRole('button', { name: /^Size,/ }).click()
  await width.focus()
  expect(await transfer(width, 'paste', { 'text/plain': '48' })).toBe(false)
  await expect(width).toBeFocused()
  expect(await transfer(width, 'paste', await sample('island-thumb'))).toBe(true)
  await expect(menu(page)).toHaveText('Pasted image')
  await expect(page.getByRole('img', { name: /^Pixel art, 36 by 34 pixels/ })).toBeVisible()
  await expect(page.locator('#save')).toBeEnabled()
})

test('an image dropped on Help wins over an earlier link dropped on the toolbar', async ({ page }) => {
  let release!: () => void
  const hold = new Promise<void>(resolve => { release = resolve })
  let pending!: Request
  await page.route(discord, async route => {
    pending = route.request()
    await hold
    await route.fulfill({ headers, contentType: 'image/png', body: await sample('cat-thumb') })
  })
  const island = page.getByRole('img', { name: /^Pixel art, 36 by 34 pixels/ })
  try {
    expect(await transfer(menu(page), 'drop', { 'text/uri-list': signed })).toBe(true)
    await expect.poll(() => pending?.url()).toBe(signed)
    const help = page.getByRole('menuitem', { name: 'How it works' })
    await page.getByRole('button', { name: 'More', exact: true }).click()
    await help.click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    expect(await transfer(dialog, 'drop', await sample('island-thumb'))).toBe(true)
    await expect(dialog).toBeHidden()
    await expect(island).toBeVisible()
  } finally {
    release()
  }
  // The newer import can either cancel the fetch or discard its late response.
  const response = await pending.response()
  if (response) expect(await response.finished()).toBeNull()
  else expect(pending.failure()).toBeTruthy()
  expect(await savedSize(page)).toEqual([36, 34])
  await expect(island).toBeVisible()
  await expect(page.getByRole('alert')).toBeHidden()
})

test('signed Discord paste closes the popover and a failed link keeps the result downloadable', async ({ page }) => {
  const expired = signed.replace('cat.png', 'expired.png')
  const requests: string[] = []
  await page.route(discord, async route => {
    const url = route.request().url()
    requests.push(url)
    if (url === expired) return route.fulfill({ headers, status: 403 })
    await route.fulfill({ headers, contentType: 'image/png', body: await sample('cat') })
  })
  await menu(page).click()
  const choice = page.getByRole('button', { name: 'Floating island' })
  await choice.focus()
  expect(await transfer(choice, 'paste', { 'text/plain': signed })).toBe(true)
  await expect(choice).toBeHidden()
  const cat = page.getByRole('img', { name: /^Pixel art, 36 by 30 pixels/ })
  await expect(cat).toBeVisible()
  expect(requests).toEqual([signed])
  expect(await page.locator('body').innerHTML()).not.toMatch(/cdn\.discordapp\.com|1234abcd/)

  expect(await transfer(menu(page), 'paste', { 'text/plain': expired })).toBe(true)
  await expect(page.getByRole('alert')).toBeVisible()
  expect(requests).toEqual([signed, expired])
  expect(await page.locator('body').innerHTML()).not.toMatch(/cdn\.discordapp\.com|1234abcd/)
  await expect(cat).toBeVisible()
  expect(await savedSize(page)).toEqual([36, 30])
})

test('rich drops use the image inside a link and embedded pixels stay local', async ({ page }) => {
  const media = 'https://media.discordapp.net/attachments/123/456/potion.png?width=272&height=264'
  const requests: string[] = []
  await page.route('https://media.discordapp.net/**', async route => {
    requests.push(route.request().url())
    await route.fulfill({ headers, contentType: 'application/octet-stream', body: await sample('potion-thumb') })
  })
  const dock = page.locator('aside.dock')
  expect(await transfer(dock, 'drop', {
    'text/html': `<a href="https://discord.com/channels/123/456"><img src="${media.replace('&', '&amp;')}"></a>`,
    'text/uri-list': 'https://discord.com/channels/123/456',
  })).toBe(true)
  await expect(page.getByRole('img', { name: /^Pixel art, 34 by 33 pixels/ })).toBeVisible()

  const encoded = (await sample('island-thumb')).toString('base64')
  expect(await transfer(page.locator('main'), 'paste', {
    'text/html': `<img src="data:image/png;base64,${encoded}">`,
    'text/plain': media,
  })).toBe(true)
  await expect(page.getByRole('img', { name: /^Pixel art, 36 by 34 pixels/ })).toBeVisible()
  expect(await savedSize(page)).toEqual([36, 34])
  expect(requests).toEqual([media])
})

test('dragging a selection inside the editor never advertises an image import', async ({ page }) => {
  const selection = page.locator('header h1')
  await selection.evaluate(el => {
    const dataTransfer = new DataTransfer()
    dataTransfer.setData('text/plain', 'Pixilate')
    const drag = (type: string) => new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer })
    el.dispatchEvent(drag('dragstart'))
    document.body.dispatchEvent(drag('dragenter'))
    document.body.dispatchEvent(drag('dragover'))
  })
  await expect(page.locator('.drop')).toHaveCount(0)
  await page.dispatchEvent('body', 'dragend')
  await page.evaluate(() => {
    const dataTransfer = new DataTransfer()
    dataTransfer.items.add(new File(['test'], 'photo.png', { type: 'image/png' }))
    document.body.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer }))
  })
  await expect(page.locator('.drop')).toBeVisible()
})

test('Paste image opens a copied picture or link, and says calmly when there is none', async ({ page }) => {
  // The button reads the clipboard itself. Stand in for the part that needs a permission.
  await page.evaluate(bytes => {
    const item = (parts: Record<string, Blob>) => ({ types: Object.keys(parts), getType: async (type: string) => parts[type] })
    const state = { mode: 'none' }
    Object.assign(window, { clip: state })
    Object.defineProperty(navigator.clipboard, 'read', { value: async () => {
      if (state.mode === 'denied') throw new DOMException('no', 'NotAllowedError')
      if (state.mode === 'text') return [item({ 'text/plain': new Blob(['just words']) })]
      return state.mode === 'image' ? [item({ 'text/html': new Blob(['<b>x</b>']), 'image/png': new Blob([Uint8Array.from(bytes)], { type: 'image/png' }) })] : []
    } })
  }, [...await sample('island-thumb')])
  const toast = page.locator('.toast'), paste = async (mode: string) => {
    await page.evaluate(mode => { (window as unknown as { clip: { mode: string } }).clip.mode = mode }, mode)
    await menu(page).click()
    await page.getByRole('button', { name: 'Paste image' }).click()
  }
  for (const mode of ['none', 'text']) {
    await paste(mode)
    await expect(toast).toHaveText('There’s no image to paste. Copy an image first.')
  }
  await paste('denied')
  await expect(toast).toContainText('Allow pasting')
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(menu(page)).toContainText('Lighthouse')
  await paste('image')
  await expect(menu(page)).toHaveText('Pasted image')
  await expect(page.getByRole('img', { name: /^Pixel art, 36 by 34 pixels/ })).toBeVisible()
})

test('Paste image is missing where a button cannot read the clipboard', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }))
  await page.reload()
  await expect(page.locator('#save')).toBeEnabled({ timeout: 15_000 })
  await menu(page).click()
  await expect(page.getByRole('button', { name: 'Calico cat' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Paste image' })).toHaveCount(0)
})

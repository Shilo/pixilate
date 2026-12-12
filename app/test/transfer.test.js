import { afterEach, describe, expect, test, vi } from 'vitest'
import { canDrop, fetchDiscordImage, transferredImage } from '../src/lib/transfer.ts'

const signed = 'https://cdn.discordapp.com/attachments/123/456/Pixel%20cat.png?ex=abc&is=def&hm=example&'
const media = 'https://media.discordapp.net/attachments/123/456/cat.webp?width=640&height=640'
const pixels = new File(['image bytes'], 'sprite.png', { type: 'image/png' })
const payload = (values, files = [], items = []) => ({
  types: Object.keys(values), files, items,
  getData: type => values[type.toLowerCase()] ?? '',
})

afterEach(() => vi.unstubAllGlobals())

describe('clipboard and drag representations', () => {
  test('hover checks types alone', () => {
    for (const type of ['Files', 'text/uri-list', 'text/html', 'text/plain', 'DownloadURL', 'image/png']) {
      expect(canDrop({ types: [type] })).toBe(true)
    }
    expect(canDrop(null)).toBe(false)
    expect(transferredImage(null)).toBeNull()
  })

  test('local image beats a link or an unrelated file, including item-only pixels', () => {
    const url = { 'text/plain': signed }
    const text = new File(['text'], 'notes.txt', { type: 'text/plain' })
    expect(transferredImage(payload(url, [text, pixels]))).toBe(pixels)
    expect(transferredImage(payload(url, [], [{ kind: 'file', getAsFile: () => pixels }]))).toBe(pixels)
    const noMime = new File(['bytes'], 'UPPER.JPEG')
    expect(transferredImage(payload({}, [noMime]))).toBe(noMime)
  })

  test.each(['text/plain', 'image/png'])('reads embedded image bytes in %s without fetching a URL', async (type) => {
    const file = transferredImage(payload({ [type]: 'data:image/png;base64,iVBORw==' }))
    expect(file.type).toBe('image/png')
    expect([...new Uint8Array(await file.arrayBuffer())]).toEqual([137, 80, 78, 71])
  })

  test.each([
    [{ 'text/plain': '  <' + signed + '> ' }, signed],
    [{ 'text/uri-list': '# comment\r\nhttps://example.com/page\r\n' + media, 'text/plain': signed }, media],
    [{ downloadurl: 'image/png:cat.png:' + signed }, signed],
    [{ 'text/plain': media, downloadurl: 'bad' }, media],
  ])('preserves the complete Discord image URL for %j', (values, expected) => {
    expect(transferredImage(payload(values)).href).toBe(expected)
  })

  test.each([
    '48', 'hello', 'javascript:alert(1)', 'file:///example.png', 'data:image/svg+xml;base64,AAAA',
    'data:image/png;base64,!!', 'blob:https://cdn.discordapp.com/abc', 'http://cdn.discordapp.com/a.png',
    'https://name@cdn.discordapp.com/a.png', 'https://cdn.discordapp.com.example.org/a.png',
    'https://cdn.discordapp.com:8080/a.png', 'https://discord.com/channels/123/456/789',
  ])('leaves unrelated text and unsupported URLs alone (%s)', value => {
    expect(transferredImage(payload({ 'text/plain': value }))).toBeNull()
  })
})

describe('Discord download', () => {
  test('preserves signed parameters on the request alone, omits credentials and refuses redirects', async () => {
    const fetch = vi.fn(async () => new Response(pixels, { headers: { 'Content-Type': 'image/png; charset=binary' } }))
    vi.stubGlobal('fetch', fetch)
    const { signal } = new AbortController()
    const file = await fetchDiscordImage(new URL(signed), signal)
    expect(fetch).toHaveBeenCalledWith(signed, {
      mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', cache: 'no-store', signal,
    })
    expect(file.name).toBe('Pixel cat.png')
    expect(file.type).toBe('image/png')
    expect(await file.text()).toBe('image bytes')
    await expect(fetchDiscordImage(new URL('https://example.com/cat.png'), signal)).rejects.toThrow()
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  test.each([[403, 'image/png', 'expired'], [200, 'text/html', 'page'], [200, 'image/png', '']])(
    'rejects unavailable or invalid response (%d %s)', async (status, type, body) => {
      vi.stubGlobal('fetch', async () => new Response(body, { status, headers: { 'Content-Type': type } }))
      await expect(fetchDiscordImage(new URL(media), new AbortController().signal)).rejects.toThrow()
    },
  )
})

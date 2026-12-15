// Keep the production connect-src policy and the accepted image hosts in sync.
export const discordOrigins = ['https://cdn.discordapp.com', 'https://media.discordapp.net']

const dropTypes = new Set(['files', 'text/plain', 'text/uri-list', 'text/html', 'downloadurl'])
const imageType = /^image\/(png|jpeg|gif|webp|bmp|avif)$/i

// During a drag the browser exposes types but protects the data until drop.
export function canDrop(data: DataTransfer | null) {
  return Array.from(data?.types ?? []).some(type => dropTypes.has(type.toLowerCase()) || imageType.test(type))
}

function isDiscordImage(url: URL) {
  return url.protocol === 'https:' && discordOrigins.includes(url.origin) &&
    !url.username && !url.password && url.pathname !== '/'
}

function imageSource(value: string): File | URL | null {
  const text = value.trim()
  if (!/^(?:<?https:\/\/|data:image\/)/i.test(text)) return null
  try {
    // Rich clipboard fragments sometimes carry the encoded pixels in an img
    // element instead of exposing a file. Decode these without a network request.
    const inline = /^data:(image\/\w+);base64,/i.exec(text)
    if (inline && imageType.test(inline[1])) {
      const binary = atob(text.slice(inline[0].length))
      if (!binary) return null
      const bytes = new Uint8Array(binary.length)
      for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i)
      return new File([bytes], 'image.' + inline[1].slice(6), { type: inline[1] })
    }
    const url = new URL(text.startsWith('<') && text.endsWith('>') ? text.slice(1, -1) : text)
    return isDiscordImage(url) ? url : null
  } catch {
    return null
  }
}

/** Read the event synchronously. One edit replaces one image, even if the
 * browser advertises both the pixels and several representations of a link. */
export function transferredImage(data: DataTransfer | null): File | URL | null {
  if (!data) return null
  const files = Array.from(data.files ?? [])
  if (!files.length) {
    for (const item of Array.from(data.items ?? [])) {
      if (item.kind !== 'file') continue
      const file = item.getAsFile()
      if (file) files.push(file)
    }
  }
  const image = files.find(f => imageType.test(f.type) || /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(f.name))
  if (image) return image
  const raw = files.find(f => !f.type || f.type === 'application/octet-stream')
  if (raw) return raw

  for (const type of Array.from(data.types ?? [])) {
    if (!imageType.test(type)) continue
    const source = imageSource(data.getData(type))
    if (source instanceof File) return source
  }

  const html = data.getData('text/html')
  if (html) {
    // A linked image can point at a message in uri-list. Read the actual img
    // source in an inert template. Never mount the supplied markup.
    const template = document.createElement('template')
    template.innerHTML = html
    for (const img of template.content.querySelectorAll('img[src]')) {
      const source = imageSource(img.getAttribute('src')!)
      if (source) return source
    }
  }
  const download = data.getData('DownloadURL').match(/^[^:]*:[^:]*:(.+)$/s)
  for (const text of [data.getData('text/uri-list'), download?.[1] ?? '', data.getData('text/plain')]) {
    for (const line of text.split(/\r?\n/)) {
      const source = imageSource(line)
      if (source) return source
    }
  }
  return null
}

export const canPaste = () => !!navigator.clipboard?.read

/** The image on the clipboard, for a Paste button. It goes through the same checks as a pasted or dropped one. */
export async function clipboardImage(): Promise<File | URL | null> {
  const data = new DataTransfer()
  for (const item of await navigator.clipboard.read()) for (const type of item.types) {
    if (imageType.test(type)) return new File([await item.getType(type)], 'image.' + type.slice(6), { type })
    if (type === 'text/html' || type === 'text/plain') data.setData(type, await (await item.getType(type)).text())
  }
  return transferredImage(data)
}

export async function fetchDiscordImage(url: URL, signal: AbortSignal): Promise<File> {
  if (!isDiscordImage(url)) throw new Error('Unsupported image host')
  const response = await fetch(url.href, {
    mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', cache: 'no-store', signal,
  })
  const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() ?? ''
  if (!response.ok || (type && type !== 'application/octet-stream' && !imageType.test(type))) {
    throw new Error('Image unavailable')
  }
  const blob = await response.blob()
  if (!blob.size) throw new Error('Empty image')
  // Keep signature parameters out of filenames, diagnostics and recipes.
  let name = url.pathname.split('/').pop() || 'image'
  try { name = decodeURIComponent(name) } catch { /* Use the original filename. */ }
  // The worker identifies the actual format from the file signature.
  return new File([blob], name, { type: imageType.test(type) ? type : '' })
}

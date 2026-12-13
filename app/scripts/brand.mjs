// Run from app/ with npm run brand. Only the generated artwork ships to the browser.
import { copyFile, readFile, writeFile } from 'node:fs/promises'
import sharp from 'sharp'

const brand = 'public/brand'
const png = { compressionLevel: 9 }
const render = (name, width) => sharp(`${brand}/${name}.svg`, { density: 144 }).resize(width).png(png)
for (const name of ['inline', 'inline-light', 'stacked', 'stacked-light', 'icon']) {
  await render(name, name.startsWith('inline') ? 1958 : 1024).toFile(`${brand}/${name}.png`)
}
for (const size of [192, 512]) {
  await render('icon', size).toFile(`public/icons/icon-${size}.png`)
}

// Keep the wings inside the central 80% diameter circle on maskable launchers.
for (const [size, width, file] of [
  [192, 126, 'icons/maskable-192.png'], [512, 336, 'icons/maskable-512.png'], [180, 136, 'apple-touch-icon.png'],
]) {
  const input = await render('mark', width).toBuffer()
  await sharp({ create: { width: size, height: size, channels: 3, background: '#17181b' } })
    .composite([{ input }]).removeAlpha().png(png).toFile('public/' + file)
}

// The small drawing opens the gap between the wings. Give static icons a fixed background.
await copyFile(brand + '/favicon.svg', '../prototype/public/favicon.svg')
const sizes = [16, 32, 48]
const directory = Buffer.alloc(6 + 16 * sizes.length)
directory.writeUInt16LE(1, 2) // ICO
directory.writeUInt16LE(sizes.length, 4)
const frames = []
let offset = directory.length
for (const [i, size] of sizes.entries()) {
  const input = await render('favicon', size).toBuffer()
  const frame = await sharp(input).flatten({ background: '#fff9ed' }).ensureAlpha().png(png).toBuffer()
  await writeFile(`public/icons/favicon-${size}.png`, frame)
  const pos = 6 + i * 16
  directory[pos] = directory[pos + 1] = size
  directory.writeUInt16LE(1, pos + 4)
  directory.writeUInt16LE(32, pos + 6)
  directory.writeUInt32LE(frame.length, pos + 8)
  directory.writeUInt32LE(offset, pos + 12)
  frames.push(frame)
  offset += frame.length
}
await writeFile('public/favicon.ico', Buffer.concat([directory, ...frames]))

// Fade the lighthouse into navy with ordered dithering at the original pixel scale.
const width = 1280, height = 640
const scene = await sharp('public/samples/lighthouse-thumb.png').removeAlpha().raw().toBuffer()
const navy = [14, 28, 46]
const bayer = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]
const pixels = Buffer.alloc(160 * 80 * 3)
for (let y = 0; y < 80; y++) {
  for (let x = 0; x < 160; x++) {
    const fade = (x - 95 + Math.floor(y / 3) * 0.5) / 24
    const alpha = fade > (bayer[y % 4][x % 4] + 0.5) / 16 ? Math.min(1, fade + 0.46) : 0
    for (let c = 0; c < 3; c++) {
      const color = scene[(y * 144 + x - 16) * 3 + c]
      pixels[(y * 160 + x) * 3 + c] = alpha ? Math.round(navy[c] + alpha * (color - navy[c])) : navy[c]
    }
  }
}
const logo = await render('inline', 500).toBuffer()
const line = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="550" height="64"><text x="0" y="44" font-family="Segoe UI, sans-serif" font-size="38" fill="#fff9ed">Every pixel is a true pixel.</text></svg>')
const card = await sharp(pixels, { raw: { width: 160, height: 80, channels: 3 } })
  .resize(width, height, { kernel: 'nearest' })
  .composite([{ input: logo, left: 106, top: 218 }, { input: line, left: 118, top: 362 }])
  .png(png).toBuffer()
if (card.length >= 1_000_000) throw new Error('Social preview must be under 1 MB')
await writeFile('public/og.png', card)

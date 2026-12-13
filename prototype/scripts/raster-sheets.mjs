// From prototype/ with PIXILATE_LOCAL pointing at the private .local directory.
// Columns: source, current Nearest/Smooth/Clean, then 887e3e3 Nearest/Smooth/Clean.
import { readdirSync } from 'node:fs'
import { previous } from './historical-engine.mjs'
import * as current from '../src/lib/core/pipeline.ts'
import { readPng, writePng, showcaseSprites, repoPath } from '../test/fixtures.js'
import { createImage } from '../src/lib/core/color.ts'

const folder = repoPath('.local/raster-sheets/')
const files = dir => readdirSync(dir).sort().filter(f => f.endsWith('.png') && !f.endsWith('-thumb.png')).map(f => readPng(dir + f))
const tile = 160, rows = 5
function draw(page, col, row, img) {
  const scale = (tile - 4) / Math.max(img.width, img.height)
  const w = Math.round(img.width * scale), h = Math.round(img.height * scale)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = 4 * ((row * tile + y + ((tile-h)>>1)) * page.width + col * tile + x + ((tile-w)>>1))
    const q = 4 * (Math.floor(y * img.height / h) * img.width + Math.floor(x * img.width / w))
    const a = img.data[q+3] / 255
    for (let k = 0; k < 3; k++) page.data[p+k] = a * img.data[q+k] + (1-a) * 128
    page.data[p+3] = 255
  }
}
for (const [name, images] of [['samples', files('../app/public/samples/')], ['gallery', files(repoPath('.local/style-study/'))], ['showcase', showcaseSprites().map(s => s.img)]]) {
  for (let i = 0; i < images.length; i += rows) for (const targetW of [16,24,32,48,64]) {
    const batch = images.slice(i, i + rows)
    const page = createImage(tile * 7, tile * batch.length)
    for (const [row, img] of batch.entries()) {
      const targetH = Math.max(1, Math.round(targetW * img.height / img.width))
      draw(page, 0, row, img)
      let col = 1
      for (const engine of [current, previous]) {
        const { candidates } = engine.editorCandidates(img, {targetW, targetH, fit:'stretch'})
        for (const id of ['nearest','smooth','clean']) draw(page, col++, row, candidates.find(c => c.id === id).image)
      }
    }
    writePng(folder + name + '-' + targetW + '-' + i + '.png', page)
  }
}

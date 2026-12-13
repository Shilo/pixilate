// From prototype/ with PIXILATE_LOCAL pointing at the private .local directory.
// Columns: source, current Nearest/Smooth/Clean, then 887e3e3 Nearest/Smooth/Clean.
import { randomInt } from 'node:crypto'
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { historical, previous } from './historical-engine.mjs'
import * as current from '../src/lib/core/pipeline.ts'
import { readPng, writePng, showcaseSprites, repoPath } from '../test/fixtures.js'
import { createImage } from '../src/lib/core/color.ts'

const compare = process.argv[2] === 'compare'
const folder = repoPath('.local/raster-sheets/')
mkdirSync(folder, { recursive: true })
const files = dir => readdirSync(dir).sort().filter(f => f.endsWith('.png') && !f.endsWith('-thumb.png')).map(f => readPng(dir + f))
const blind = process.argv[2] === 'blind'
const tile = compare ? 96 : blind ? 112 : 160, rows = 5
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
if (compare) {
  // Compare three revisions blind. Show identical pairs only once per input and
  // target so the same visual judgment applies to all revisions sharing them.
  const engines = [await historical('719a31f'), await historical('9168055'), current]
  const pairs = []
  for (const [id, file] of process.argv.slice(3).entries()) {
    const img = readPng(file)
    for (const targetW of [64, 47, 32]) {
      const targetH = Math.max(1, Math.round(targetW * img.height / img.width))
      const seen = new Map()
      for (const engine of engines) {
        const { candidates } = engine.editorCandidates(img, { targetW, targetH, fit: 'stretch' })
        const pair = ['smooth', 'clean'].map(style => candidates.find(c => c.id === style))
        const signature = pair.map(c => Buffer.from(c.image.data).toString('base64')).join(',')
        if (seen.has(signature)) {
          seen.get(signature).versions.push(engine.ENGINE.version)
          continue
        }
        if (randomInt(2)) pair.reverse()
        const key = { id, targetW, versions: [engine.ENGINE.version], clean: pair[0].id === 'clean' ? 'L' : 'R' }
        seen.set(signature, key)
        const strip = createImage(tile * 3, tile)
        for (const [col, source] of [img, ...pair.map(c => c.image)].entries()) draw(strip, col, 0, source)
        pairs.push({ key, strip })
      }
    }
  }
  for (let i = pairs.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[pairs[i], pairs[j]] = [pairs[j], pairs[i]]
  }
  for (let i = 0; i < pairs.length; i += 36) {
    const page = createImage(tile * 12, tile * 9)
    for (const [j, { strip }] of pairs.slice(i, i + 36).entries()) {
      const stride = strip.width * 4
      for (let y = 0; y < tile; y++) {
        const row = Math.floor(j / 4) * tile + y
        page.data.set(strip.data.subarray(y * stride, (y + 1) * stride), row * page.width * 4 + j % 4 * stride)
      }
    }
    writePng(folder + 'compare-' + i / 36 + '.png', page)
  }
  writeFileSync(folder + 'compare-key.json', JSON.stringify(pairs.map(p => p.key)))
} else if (blind) {
  const pages = []
  const push = (img, widths) => {
    for (const targetW of widths) {
      const targetH = Math.max(1, Math.round(targetW * img.height / img.width))
      const { candidates } = current.editorCandidates(img, {targetW, targetH, fit:'stretch'})
      const pair = ['smooth','clean'].map(id => candidates.find(c => c.id === id))
      if (randomInt(2)) pair.reverse()
      pages.push({img, pair})
    }
  }
  for (const img of files(repoPath('.local/style-study/')).slice(0,38)) push(img,[32])
  for (const {img} of showcaseSprites()) push(img,[32])
  for (const file of process.argv.slice(3)) push(readPng(file),[64,47,32])
  for (let i = 0; i < pages.length; i += 20) {
    const batch = pages.slice(i,i+20)
    const page = createImage(tile*9, tile*Math.ceil(batch.length/3))
    for (const [j,{img,pair}] of batch.entries()) {
      for (const [k,source] of [img,...pair.map(c => c.image)].entries()) draw(page,(j%3)*3+k,Math.floor(j/3),source)
    }
    writePng(folder+'review-'+i+'.png',page)
  }
  writeFileSync(folder+'review-key.json',JSON.stringify(pages.map(p => p.pair[0].id === 'clean' ? 'L' : 'R')))
} else for (const [name, images] of [['samples', files('../app/public/samples/')], ['gallery', files(repoPath('.local/style-study/'))], ['showcase', showcaseSprites().map(s => s.img)]]) {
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

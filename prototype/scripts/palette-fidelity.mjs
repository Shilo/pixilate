// Palette fidelity (D116): how well the palette of a converted picture keeps the colours and the drawn edges of
// its own grid cells, this engine against --base. Each picture is converted at its detected size.
// The reference is the median source colour of the inner half of each cell. Comparisons require matching source cuts.
//   error  mean OKLab distance (a and b differences doubled) over cells opaque on either side, with 1 for an alpha mismatch
//   off    share of cells further than 0.06 away, which reads as a different colour
//   flat   share of neighbouring cell pairs further than 0.06 apart that end up the same colour (lost drawing)
//   stray  share of pixels without a 4-neighbour of their own colour
//   alpha  share of cells whose opacity differs from the reference
// Sheets (--sheets): source | base Faithful | Faithful | base Clean | Clean, whole picture and a detail.
// Usage: node scripts/palette-fidelity.mjs --base SRC [--colors N] [--sheets] [--out DIR] FILE...
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename } from 'node:path'
import { decodeImage, encodePng } from '../src/lib/decode.ts'
import { canonicalize } from '../src/lib/core/canonical.ts'
import { srgbToOklab } from '../src/lib/core/color.ts'
import { warpCut } from '../src/lib/core/grid.ts'
import { engineEntry } from './engine-entry.mjs'

const args = process.argv.slice(2), take = (k) => { const i = args.indexOf(k); return i < 0 ? null : args.splice(i, 2)[1] }, flag = (k) => { const i = args.indexOf(k); return i >= 0 && !!args.splice(i, 1) }
const BASE = take('--base'), COLORS = take('--colors'), OUT = take('--out') ?? '.local/palette', SHEETS = flag('--sheets')
const engines = [...(BASE ? [['base', await import(engineEntry(BASE))]] : []), ['now', await import(engineEntry(null))]]
const VISIBLE = 0.06, STYLES = ['grid', 'clean'], BOX = 520, GAP = 8, totals = {}
const far = (A, i, B, j) => { const l = A[i] - B[j], a = 2 * (A[i + 1] - B[j + 1]), b = 2 * (A[i + 2] - B[j + 2]); return Math.sqrt(l * l + a * a + b * b) }

function reference(img, { cuts, warp }) { // independent of the engine's own cell sampling
  const w = cuts.x.length - 1, h = cuts.y.length - 1, lab = new Float64Array(w * h * 3), alpha = new Uint8Array(w * h), t = new Float64Array(3), d = img.data
  const at = (axis, k, other) => (warp ? warpCut(warp[axis], k, other) : cuts[axis][k])
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const my = (cuts.y[j] + cuts.y[j + 1]) / 2, mx = (cuts.x[i] + cuts.x[i + 1]) / 2, v = [[], [], []]
    const x0 = at('x', i, my), x1 = at('x', i + 1, my), y0 = at('y', j, mx), y1 = at('y', j + 1, mx)
    let seen = 0
    for (let y = Math.floor(y0 + (y1 - y0) / 4); y <= y1 - (y1 - y0) / 4; y++) for (let x = Math.floor(x0 + (x1 - x0) / 4); x <= x1 - (x1 - x0) / 4; x++) {
      if (x < 0 || y < 0 || x >= img.width || y >= img.height) continue
      const o = (y * img.width + x) * 4
      seen++
      if (d[o + 3] < 128) continue
      srgbToOklab(d[o], d[o + 1], d[o + 2], t, 0)
      for (let k = 0; k < 3; k++) v[k].push(t[k])
    }
    if (v[0].length * 2 <= seen) continue
    alpha[j * w + i] = 1
    for (let k = 0; k < 3; k++) lab[(j * w + i) * 3 + k] = v[k].sort((a, b) => a - b)[v[k].length >> 1]
  }
  return { w, h, lab, alpha }
}

function measure(cells, image) {
  const { w, h, lab, alpha } = cells, out = new Float64Array(w * h * 3), key = new Int32Array(w * h).fill(-1), d = image.data
  for (let p = 0; p < w * h; p++) if (d[p * 4 + 3]) { key[p] = d[p * 4] << 16 | d[p * 4 + 1] << 8 | d[p * 4 + 2]; srgbToOklab(d[p * 4], d[p * 4 + 1], d[p * 4 + 2], out, p * 3) }
  let n = 0, error = 0, off = 0, edges = 0, flat = 0, stray = 0, visible = 0, alphaMismatch = 0
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y * w + x
    if ((key[p] >= 0) !== !!alpha[p]) { alphaMismatch++; n++; error++; off++ }
    if (key[p] >= 0) visible++
    const near = [x ? p - 1 : -1, x + 1 < w ? p + 1 : -1, y ? p - w : -1, y + 1 < h ? p + w : -1]
    if (key[p] >= 0 && !near.some((q) => q >= 0 && key[q] === key[p])) stray++
    if (key[p] < 0 || !alpha[p]) continue
    const e = far(lab, p * 3, out, p * 3)
    n++; error += e; if (e > VISIBLE) off++
    for (const q of [near[1], near[3]]) if (q >= 0 && alpha[q] && key[q] >= 0 && far(lab, p * 3, lab, q * 3) > VISIBLE) { edges++; if (key[q] === key[p]) flat++ }
  }
  return { colors: new Set(key).size - (key.includes(-1) ? 1 : 0), error: error / n, off: 100 * off / n, flat: edges ? 100 * flat / edges : 0, stray: visible ? 100 * stray / visible : 0, alpha: 100 * alphaMismatch / (w * h) }
}

function sheet(images) {
  const width = images.length * (BOX + GAP), data = new Uint8ClampedArray(width * (2 * BOX + GAP) * 4).fill(40)
  const put = (im, X, Y, x0, y0, span) => {
    for (let y = 0; y < BOX; y++) for (let x = 0; x < BOX; x++) {
      const sx = Math.floor(x0 + x * span / BOX), sy = Math.floor(y0 + y * span / BOX), o = ((Y + y) * width + X + x) * 4
      data[o + 3] = 255
      if (sx >= im.width || sy >= im.height) continue
      const s = (sy * im.width + sx) * 4, a = im.data[s + 3] / 255
      for (let k = 0; k < 3; k++) data[o + k] = im.data[s + k] * a + 160 * (1 - a)
    }
  }
  images.forEach((im, i) => { const m = Math.max(im.width, im.height); put(im, i * (BOX + GAP), 0, 0, 0, m); put(im, i * (BOX + GAP), BOX + GAP, Math.floor(im.width * .35), Math.floor(im.height * .3), m * .3) })
  return { width, height: 2 * BOX + GAP, data }
}

if (SHEETS) mkdirSync(OUT, { recursive: true })
for (const file of args) {
  const id = basename(file).replace(/\.\w+$/, ''), img = canonicalize((await decodeImage(new Uint8Array(readFileSync(file)))).img)
  const now = engines.at(-1)[1], size = now.analyze(img).suggestedSize
  if (!size || size[0] > 1024 || size[1] > 1024) { console.log(id, 'no grid'); continue }
  const colors = COLORS ? Number(COLORS) : 'auto', images = { }, line = [id, size.join('x')]
  const runs = engines.toReversed().map(([name, E]) =>
    [name, E.convertCandidates(img, { targetW: size[0], targetH: size[1], colors })])
  for (const style of STYLES) {
    const candidates = runs.map(([name, r]) => [name, r.candidates.find((x) => x.id === r.alias[style]), r.recommended])
    for (const [name, c] of candidates) if (c) images[`${name} ${style}`] = c.image
    const gridKey = (c) => c?.report.route === 'grid' && c.report.grid.cuts
      ? JSON.stringify([c.report.grid.cuts, c.report.grid.warp]) : null
    const first = candidates[0][1], key = gridKey(first)
    if (!key || candidates.some(([, c]) => gridKey(c) !== key)) {
      line.push(`${style}: skipped (no shared grid)`)
      continue
    }
    const cells = reference(img, first.report.grid)
    if (candidates.some(([, c]) => cells.w !== c.image.width || cells.h !== c.image.height) || !cells.alpha.some(Boolean)) {
      line.push(`${style}: skipped (grid does not match output or has no opaque reference cells)`)
      continue
    }
    for (const [name, c, recommended] of candidates) {
      const m = measure(cells, c.image), t = totals[`${style} ${name}`] ??= { pictures: 0 }
      t.pictures++
      for (const k in m) t[k] = (t[k] ?? 0) + m[k]
      line.push(`${name} ${style}: ${m.colors} colours, error ${m.error.toFixed(4)}, off ${m.off.toFixed(1)}%, flat ${m.flat.toFixed(1)}%, stray ${m.stray.toFixed(1)}%, alpha ${m.alpha.toFixed(1)}%${recommended === style ? ' (best)' : ''}`)
    }
  }
  console.log(line.join('\n   '))
  if (SHEETS) writeFileSync(`${OUT}/${id}.png`, encodePng(sheet([img, ...['base grid', 'now grid', 'base clean', 'now clean'].map((k) => images[k]).filter(Boolean)])))
}
console.table(Object.fromEntries(Object.entries(totals).map(([k, t]) => [k, Object.fromEntries(Object.entries(t).map(([m, v]) => [m, m === 'pictures' ? v : +(v / t.pictures).toFixed(4)]))])))

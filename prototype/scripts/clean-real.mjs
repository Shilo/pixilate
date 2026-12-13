// Clean on real images, grid route: contact sheets and palette numbers. Run from prototype with Node 24:
//   PIXILATE_REFERENCE=<rev> node scripts/clean-real.mjs --in <dir or file>[,<dir or file>...] [--out <dir>] [--filter text] [--tile 384] [--no-sheets]
// Every PNG/JPEG in the input folders (local-only material; nothing is copied into tracked files) is converted
// on the grid route at its suggested size. Images without a detected grid are listed and skipped: their Clean
// is the raster route. Each image gives two rows, the whole picture and a 3x close-up of the busiest window:
//   source | Faithful | old Clean (PIXILATE_REFERENCE, default 887e3e3) | current Clean
// Per image: visible colours of each output, the share of pixels where Clean differs from Faithful by more
// than 0.05 OKLab, and the mean colour distance between them. Writes sheet-NN.png, index.txt and stats.json.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, statSync } from 'node:fs'
import { decodeImage } from '../src/lib/decode.ts'
import { analyze, convert } from '../src/lib/core/pipeline.ts'
import { srgbToOklab } from '../src/lib/core/color.ts'
import { previous } from './historical-engine.mjs'
import { writePng, repoPath } from '../test/fixtures.js'

const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : dflt }
const IN = arg('in', '').split(',').filter(Boolean)
const OUT = arg('out', repoPath('.local/clean-sheets-2/')).replace(/[\\/]?$/, '/')
const FILTER = arg('filter', ''), SHEETS = !process.argv.includes('--no-sheets')
const TILE = Number(arg('tile', 384)), PAD = 6, LABEL = 9, DIFF = 0.05, ZOOM = 3
if (!IN.length) { console.error('usage: node scripts/clean-real.mjs --in <dir>[,<dir>...]'); process.exit(2) }

const ta = new Float64Array(3), tb = new Float64Array(3)
function dist(A, B, p) {
  const a = A.data[p * 4 + 3] >= 128, b = B.data[p * 4 + 3] >= 128
  if (a !== b) return 1
  if (!a) return 0
  srgbToOklab(A.data[p * 4], A.data[p * 4 + 1], A.data[p * 4 + 2], ta); srgbToOklab(B.data[p * 4], B.data[p * 4 + 1], B.data[p * 4 + 2], tb)
  return Math.hypot(ta[0] - tb[0], ta[1] - tb[1], ta[2] - tb[2])
}
const colours = (img) => { const s = new Set(); for (let p = 0; p < img.width * img.height; p++) if (img.data[p * 4 + 3] >= 128) s.add((img.data[p * 4] << 16) | (img.data[p * 4 + 1] << 8) | img.data[p * 4 + 2]); return s.size }
const opaque = (img) => { let k = 0; for (let p = 0; p < img.width * img.height; p++) if (img.data[p * 4 + 3] >= 128) k++; return k }
function compare(A, B) { let k = 0, s = 0; const n = A.width * A.height; for (let p = 0; p < n; p++) { const d = dist(A, B, p); if (d > DIFF) k++; s += Math.min(1, d) } return { pct: +(100 * k / n).toFixed(2), mean: +(s / n).toFixed(5) } }

function sheet(w, h) { const data = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < data.length; i += 4) { data[i] = data[i + 1] = data[i + 2] = 40; data[i + 3] = 255 } return { width: w, height: h, data } }
const FONT = {}
for (const g of 'a:010101111101101 b:110101110101110 c:011100100100011 d:110101101101110 e:111100110100111 f:111100110100100 g:011100101101011 h:101101111101101 i:111010010010111 j:001001001101010 k:101101110101101 l:100100100100111 m:101111111101101 n:110101101101101 o:010101101101010 p:110101110100100 q:010101101111011 r:110101110101101 s:011100010001110 t:111010010010010 u:101101101101111 v:101101101101010 w:101101111111101 x:101101010101101 y:101101010010010 z:111001010100111 0:111101101101111 1:010110010010111 2:110001010100111 3:110001010001110 4:101101111001001 5:111100110001110 6:011100110101010 7:111001010010010 8:010101010101010 9:010101011001110 -:000000111000000 /:001001010100100 .:000000000000010 %:101001010100101'.split(' ')) FONT[g[0]] = g.slice(2)
function text(S, x, y, str) {
  for (const ch of str.toLowerCase()) {
    const g = FONT[ch]
    if (g) for (let i = 0; i < 15; i++) if (g[i] === '1') { const o = ((y + ((i / 3) | 0)) * S.width + x + (i % 3)) * 4; if (o >= 0 && o + 2 < S.data.length && x + (i % 3) < S.width) S.data[o] = S.data[o + 1] = S.data[o + 2] = 230 }
    x += 4
  }
}
/** The window [u0, v0, u1, v1) (fractions of the image) of img, nearest-sampled into a TILE box at (x0, y0). */
function tile(S, img, x0, y0, [u0, v0, u1, v1]) {
  const ww = (u1 - u0) * img.width, wh = (v1 - v0) * img.height, k = Math.min(TILE / ww, TILE / wh)
  const w = Math.floor(ww * k), h = Math.floor(wh * k)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = Math.min(img.width - 1, Math.floor(u0 * img.width + (x + 0.5) / k)), v = Math.min(img.height - 1, Math.floor(v0 * img.height + (y + 0.5) / k)), o = (v * img.width + u) * 4
    const q = ((y0 + y) * S.width + x0 + x) * 4
    if (img.data[o + 3] >= 128) { S.data[q] = img.data[o]; S.data[q + 1] = img.data[o + 1]; S.data[q + 2] = img.data[o + 2] } else S.data[q] = S.data[q + 1] = S.data[q + 2] = ((x >> 3) + (y >> 3)) & 1 ? 70 : 58
  }
}
/** The 1/ZOOM window of the output with the most colour changes between 4-neighbours (the busiest detail). */
function busiest(img) {
  const { width: w, height: h } = img, ww = Math.max(1, Math.round(w / ZOOM)), wh = Math.max(1, Math.round(h / ZOOM))
  const I = new Float64Array((w + 1) * (h + 1))
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y * w + x
    const e = (x + 1 < w && dist(img, { ...img, data: img.data.subarray(4) }, p) > DIFF ? 1 : 0) + (y + 1 < h && dist(img, { ...img, data: img.data.subarray(4 * w) }, p) > DIFF ? 1 : 0)
    I[(y + 1) * (w + 1) + x + 1] = e + I[y * (w + 1) + x + 1] + I[(y + 1) * (w + 1) + x] - I[y * (w + 1) + x]
  }
  let best = -1, bx = 0, by = 0
  for (let y = 0; y + wh <= h; y++) for (let x = 0; x + ww <= w; x++) {
    const s = I[(y + wh) * (w + 1) + x + ww] - I[y * (w + 1) + x + ww] - I[(y + wh) * (w + 1) + x] + I[y * (w + 1) + x]
    if (s > best) { best = s; bx = x; by = y }
  }
  return [bx / w, by / h, (bx + ww) / w, (by + wh) / h]
}

mkdirSync(OUT, { recursive: true })
const stats = [], index = [], COLS = ['source', 'faithful', 'old clean ' + (process.env.PIXILATE_REFERENCE ?? '887e3e3'), 'current clean']
let no = 0
for (const entry of IN) {
  if (!existsSync(entry)) { console.error(`missing ${entry}`); continue }
  const one = statSync(entry).isFile(), dir = one ? entry.replace(/[^\\/]*$/, '') : entry.replace(/[\\/]?$/, '/')
  for (const file of (one ? [entry.slice(dir.length)] : readdirSync(dir)).filter((f) => /\.(png|jpe?g)$/i.test(f) && f.includes(FILTER)).sort()) {
    const id = file.replace(/\.[^.]+$/, ''), bytes = new Uint8Array(readFileSync(dir + file)), rec = { id }
    stats.push(rec)
    let d, a
    try { d = await decodeImage(bytes); a = analyze(d.img, {}, bytes) } catch (e) { rec.error = String(e.message ?? e); continue }
    Object.assign(rec, { source: [d.img.width, d.img.height], class: a.grid.class, target: a.suggestedSize })
    if (a.grid.class === 'none' || !a.suggestedSize) { rec.skipped = 'no grid'; continue }
    const o = { route: 'grid', targetW: a.suggestedSize[0], targetH: a.suggestedSize[1] }
    let F, N, O
    try { F = convert(d.img, { ...o, cleanup: false }, bytes); N = convert(d.img, { ...o, cleanup: true }, bytes); O = previous.convert(d.img, { ...o, cleanup: true }, bytes) } catch (e) { rec.error = String(e.message ?? e); continue }
    const f = F.image, n = N.image, old = O.image, cmp = compare(n, f), oc = compare(old, f)
    Object.assign(rec, {
      path: N.report.path, opaquePct: +(100 * opaque(f) / (f.width * f.height)).toFixed(1),
      colours: { faithful: colours(f), old: colours(old), clean: colours(n) },
      cleanVsFaithfulPct: cmp.pct, cleanVsFaithfulMean: cmp.mean, oldVsFaithfulPct: oc.pct, opaqueLost: opaque(f) - opaque(n), changed: N.report.cleanup.changed,
    })
    if (!SHEETS) continue
    const S = sheet(COLS.length * (TILE + PAD) + PAD, 2 * (TILE + PAD) + 2 * LABEL + PAD)
    text(S, PAD, 2, `${id} ${f.width}x${f.height} ${rec.path} colours f/old/new ${rec.colours.faithful}/${rec.colours.old}/${rec.colours.clean} clean-vs-faithful ${cmp.pct}% old ${oc.pct}%`)
    COLS.forEach((t, i) => text(S, PAD + i * (TILE + PAD), LABEL + 1, t))
    const win = busiest(f)
    ;[[0, 0, 1, 1], win].forEach((wn, r) => [d.img, f, old, n].forEach((im, i) => tile(S, im, PAD + i * (TILE + PAD), 2 * LABEL + PAD + r * (TILE + PAD), wn)))
    writePng(`${OUT}sheet-${String(++no).padStart(2, '0')}.png`, S)
    index.push(`sheet-${String(no).padStart(2, '0')}: ${id}`)
  }
}
writeFileSync(OUT + 'stats.json', JSON.stringify(stats, null, 1))
if (SHEETS) writeFileSync(OUT + 'index.txt', index.join('\n') + '\n')
const rows = stats.filter((r) => r.colours)
console.table(rows.map((r) => ({ id: r.id, target: r.target.join('x'), path: r.path, 'colours F': r.colours.faithful, old: r.colours.old, new: r.colours.clean, 'new!=F %': r.cleanVsFaithfulPct, 'old!=F %': r.oldVsFaithfulPct, 'mean dE': r.cleanVsFaithfulMean, 'opaque lost': r.opaqueLost })))
const mean = (f) => rows.length ? +(rows.reduce((s, r) => s + f(r), 0) / rows.length).toFixed(2) : 0
console.log(`${rows.length} grid-route images (${stats.filter((r) => r.skipped).length} without a grid, ${stats.filter((r) => r.error).length} errors): mean colours Faithful ${mean((r) => r.colours.faithful)}, old Clean ${mean((r) => r.colours.old)}, Clean ${mean((r) => r.colours.clean)}; Clean != Faithful ${mean((r) => r.cleanVsFaithfulPct)} % of pixels (old ${mean((r) => r.oldVsFaithfulPct)} %)`)
console.log(`${no} sheets -> ${OUT}`)

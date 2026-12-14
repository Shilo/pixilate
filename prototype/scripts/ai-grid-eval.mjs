// AI-grid recovery evaluation (D-drift; docs/reviews/ai-grid-recovery.md). For every PNG/JPEG in --in: the grid
// verdict and recovered size of this engine and of an optional --base engine source (e.g. `git archive main
// prototype/src` unpacked under .local/), agreement with local rater cell sizes (--truth DIR: <rater>/ratings.json entries
// { id, cellX, cellY } and an optional consensus.json { truth: [{ id, logicalW, logicalH }] }), and block fidelity:
// each output at its recovered size re-expanded through its own lattice (band-local cuts included) and compared
// with the source in OKLab. Faithful (both engines), Smooth at the same size and the clean-room Pixel Snapper
// reference (test/reference-tools.js, its own size) are scored. Writes results.json, results.md and one contact
// sheet per image to --out. Inputs, ratings and outputs stay in the gitignored .local/.
// Sheet columns: source | base Faithful | Faithful | Smooth | Snapper. Rows: whole image at the recovered size,
// the busiest detail crop at that size, then the manifest's requested size (when the folder has manifest.json).
// Usage: node scripts/ai-grid-eval.mjs [--in DIR] [--truth DIR] [--out DIR] [--base SRC] [--only id,id] [--no-sheets] [--no-snapper]
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { decodeImage, encodePng } from '../src/lib/decode.ts'
import { srgbToOklab } from '../src/lib/core/color.ts'
import { warpCut } from '../src/lib/core/grid.ts'
import { canonicalize } from '../src/lib/core/canonical.ts'
import { pixelSnapper } from '../test/reference-tools.js'
import { engineEntry } from './engine-entry.mjs'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d }
const flag = (k) => process.argv.includes(`--${k}`)
const IN = arg('in', ROOT + '.local/live/'), OUT = arg('out', ROOT + '.local/ai-grid/'), TRUTH = arg('truth', null)
const BASE = arg('base', null), ONLY = arg('only', null)?.split(',')
const cur = await import(engineEntry(null)), base = BASE ? await import(engineEntry(BASE)) : null

const files = readdirSync(IN).filter((f) => /\.(png|jpe?g)$/i.test(f)).sort().filter((f) => !ONLY || ONLY.includes(f.replace(/\.[^.]+$/, '')))
const manifest = existsSync(IN + 'manifest.json') ? Object.fromEntries(JSON.parse(readFileSync(IN + 'manifest.json', 'utf8')).map((m) => [m.id, m])) : {}
const raters = {}, truth = {}
if (TRUTH) for (const r of readdirSync(TRUTH).sort()) if (existsSync(`${TRUTH}${r}/ratings.json`)) for (const e of JSON.parse(readFileSync(`${TRUTH}${r}/ratings.json`, 'utf8'))) (raters[e.id] ??= []).push(e)
if (TRUTH && existsSync(TRUTH + 'consensus.json')) for (const t of JSON.parse(readFileSync(TRUTH + 'consensus.json', 'utf8')).truth ?? []) truth[t.id] = t
mkdirSync(OUT, { recursive: true })

// ---- block fidelity: re-expand an output through its lattice and compare with the source
const MISS = 0.25 // OKLab distance charged for an alpha mismatch (and the cap on a colour error)
function labOf(img) {
  const n = img.width * img.height, lab = new Float32Array(n * 3), t = new Float64Array(3)
  for (let p = 0; p < n; p++) { const o = 4 * p; srgbToOklab(img.data[o], img.data[o + 1], img.data[o + 2], t, 0); lab[3 * p] = t[0]; lab[3 * p + 1] = t[1]; lab[3 * p + 2] = t[2] }
  return lab
}
/** lattice: { x: cuts, y: cuts, warp? } in source px; out has one pixel per cell. */
function fidelity(src, srcLab, out, lattice) {
  const W = src.width, H = src.height, ow = out.width, oh = out.height, oLab = labOf(out)
  const col = new Int32Array(W * H), row = new Int32Array(W * H), cx = new Float64Array(ow + 1), cy = new Float64Array(oh + 1)
  for (let y = 0; y < H; y++) {
    for (let k = 0; k <= ow; k++) cx[k] = lattice.warp ? warpCut(lattice.warp.x, k, y + 0.5) : lattice.x[k]
    for (let x = 0, i = 0; x < W; x++) { while (i < ow - 1 && cx[i + 1] <= x + 0.5) i++; col[y * W + x] = i }
  }
  for (let x = 0; x < W; x++) {
    for (let k = 0; k <= oh; k++) cy[k] = lattice.warp ? warpCut(lattice.warp.y, k, x + 0.5) : lattice.y[k]
    for (let y = 0, j = 0; y < H; y++) { while (j < oh - 1 && cy[j + 1] <= y + 0.5) j++; row[y * W + x] = j }
  }
  let union = 0, both = 0, mis = 0, dE = 0, be = 0
  for (let p = 0; p < W * H; p++) {
    const q = row[p] * ow + col[p], sa = src.data[4 * p + 3] >= 128, oa = out.data[4 * q + 3] >= 128
    if (!sa && !oa) continue
    union++
    if (sa !== oa) { mis++; be += MISS; continue }
    const l = srcLab[3 * p] - oLab[3 * q], a = srcLab[3 * p + 1] - oLab[3 * q + 1], b = srcLab[3 * p + 2] - oLab[3 * q + 2], d = Math.sqrt(l * l + a * a + b * b)
    both++; dE += d; be += Math.min(MISS, d)
  }
  return { cells: [ow, oh], dE: both ? dE / both : 0, mismatch: union ? mis / union : 0, error: union ? be / union : 0 }
}
const regular = (len, n) => Float64Array.from({ length: n + 1 }, (_, i) => (i * len) / n)
const latticeOf = (c, W, H) => c.report.route === 'grid' && c.report.grid?.cuts ? { x: c.report.grid.cuts.x, y: c.report.grid.cuts.y, warp: c.report.grid.warp ?? null } : { x: regular(W, c.image.width), y: regular(H, c.image.height) }

// ---- engines
function styles(E, img, w, h) {
  const t = performance.now(), r = E.convertCandidates(img, { targetW: w, targetH: h }), ms = performance.now() - t
  const pick = (id) => r.candidates.find((c) => c.id === r.alias[id])
  // the editor shows Smooth's pixels under Faithful when no grid exists (class none)
  return { faithful: pick('grid') ?? pick('smooth'), smooth: pick('smooth'), recommended: r.recommended, ms }
}
function verdict(E, img) {
  const t = performance.now(), a = E.analyze(img), ms = performance.now() - t
  return { class: a.grid.class, confidence: a.grid.confidence, native: a.suggestedSize, period: a.grid.period, ms, drift: a.grid.evidence.some((e) => e.startsWith('drift: accepted')),
    // a weak lattice keeps its class (and Smooth stays recommended) when drift only replaces its cuts
    driftCuts: a.grid.evidence.some((e) => e.startsWith('drift: replaces the cuts')) }
}
const agree = (id, cell, axis) => {
  const rs = (raters[id] ?? []).map((r) => (axis ? r.cellY : r.cellX)).filter((v) => v)
  return rs.length ? rs.some((r) => Math.abs(cell / r - 1) <= 0.05) : null
}

// ---- sheets
const BOX = 300, PAD = 8
function blit(dst, img, X, Y, crop, smoothDown) { // crop = [x0, y0, x1, y1] in img px; fit into BOX x BOX
  const [x0, y0, x1, y1] = crop, cw = x1 - x0, ch = y1 - y0, s = Math.min(BOX / cw, BOX / ch), ow = Math.max(1, Math.floor(cw * s)), oh = Math.max(1, Math.floor(ch * s))
  for (let y = 0; y < oh; y++) for (let x = 0; x < ow; x++) {
    let r = 0, g = 0, b = 0, a = 0, n = 0
    const sx0 = x0 + x / s, sy0 = y0 + y / s, k = smoothDown && s < 1 ? Math.max(1, Math.floor(1 / s)) : 1
    for (let v = 0; v < k; v++) for (let u = 0; u < k; u++) {
      const sx = Math.min(img.width - 1, Math.floor(sx0 + u)), sy = Math.min(img.height - 1, Math.floor(sy0 + v)), o = (sy * img.width + sx) * 4, al = img.data[o + 3] / 255
      r += img.data[o] * al; g += img.data[o + 1] * al; b += img.data[o + 2] * al; a += al; n++
    }
    const o = ((Y + y) * dst.width + X + x) * 4, al = a / n, bg = (((X + x) >> 3) + ((Y + y) >> 3)) & 1 ? 150 : 175
    if (a > 0) { dst.data[o] = r / a * al + bg * (1 - al); dst.data[o + 1] = g / a * al + bg * (1 - al); dst.data[o + 2] = b / a * al + bg * (1 - al) } else dst.data[o] = dst.data[o + 1] = dst.data[o + 2] = bg
  }
}
function busiest(img) { // the third-size window with the most edge energy (deterministic, first max)
  const W = img.width, H = img.height, s = Math.floor(Math.min(W, H) / 3), d = img.data, step = Math.max(1, Math.floor(s / 4))
  let best = -1, bx = 0, by = 0
  for (let y0 = 0; y0 + s <= H; y0 += step) for (let x0 = 0; x0 + s <= W; x0 += step) {
    let e = 0
    for (let y = y0; y < y0 + s; y += 3) for (let x = x0 + 1; x < x0 + s; x += 3) { const o = (y * W + x) * 4; e += Math.abs(d[o] - d[o - 4]) + Math.abs(d[o + 3] - d[o - 1]) }
    if (e > best) { best = e; bx = x0; by = y0 }
  }
  return [bx, by, bx + s, by + s]
}
function sheet(rows) {
  const cols = 5, W = cols * (BOX + PAD) + PAD, H = rows.length * (BOX + PAD) + PAD, s = { width: W, height: H, data: new Uint8ClampedArray(W * H * 4) }
  for (let i = 0; i < W * H; i++) s.data.set([40, 40, 48, 255], i * 4)
  rows.forEach((row, ry) => row.forEach((cell, cx) => { if (cell) blit(s, cell.img, PAD + cx * (BOX + PAD), PAD + ry * (BOX + PAD), cell.crop, cell.smooth) }))
  return s
}
const scaleCrop = (crop, img, src) => { const fx = img.width / src.width, fy = img.height / src.height; return [Math.floor(crop[0] * fx), Math.floor(crop[1] * fy), Math.max(Math.floor(crop[0] * fx) + 1, Math.ceil(crop[2] * fx)), Math.max(Math.floor(crop[1] * fy) + 1, Math.ceil(crop[3] * fy))] }

// ---- run
const results = []
for (const f of files) {
  const id = f.replace(/\.[^.]+$/, ''), bytes = new Uint8Array(readFileSync(IN + f))
  const img = canonicalize((await decodeImage(bytes)).img), W = img.width, H = img.height, lab = labOf(img)
  const R = { id, size: [W, H], raters: (raters[id] ?? []).map((r) => [r.cellX, r.cellY]), truth: truth[id] ? [truth[id].logicalW, truth[id].logicalH] : null }
  R.cur = verdict(cur, img)
  if (base) R.base = verdict(base, img)
  const N = R.cur.native ?? R.base?.native ?? null
  const full = [0, 0, W, H], crop = busiest(img), rows = [[{ img, crop: full, smooth: true }], [{ img, crop, smooth: true }]]
  if (N) {
    const C = styles(cur, img, N[0], N[1])
    R.cur.fid = fidelity(img, lab, C.faithful.image, latticeOf(C.faithful, W, H)); R.cur.path = C.faithful.report.path; R.cur.recommended = C.recommended; R.cur.convertMs = C.ms
    R.smooth = fidelity(img, lab, C.smooth.image, latticeOf(C.smooth, W, H))
    R.cur.agree = [agree(id, W / N[0], 0), agree(id, H / N[1], 1)]
    if (R.truth) R.cur.exact = N[0] === R.truth[0] && N[1] === R.truth[1]
    let B = null
    if (base) { // the base engine at its own size, or (no grid) its raster Faithful at this engine's size
      const BN = R.base.native ?? N
      B = styles(base, img, BN[0], BN[1])
      R.base.fid = fidelity(img, lab, B.faithful.image, latticeOf(B.faithful, W, H)); R.base.path = B.faithful.report.path; R.base.recommended = B.recommended; R.base.convertMs = B.ms
      if (R.base.native) R.base.agree = [agree(id, W / BN[0], 0), agree(id, H / BN[1], 1)]
      if (R.truth && R.base.native) R.base.exact = BN[0] === R.truth[0] && BN[1] === R.truth[1]
    }
    let snap = null
    if (!flag('no-snapper')) { snap = pixelSnapper(img); R.snapper = fidelity(img, lab, snap.image, snap.info.cuts) }
    const outs = [B?.faithful.image, C.faithful.image, C.smooth.image, snap?.image]
    outs.forEach((o) => { rows[0].push(o ? { img: o, crop: [0, 0, o.width, o.height] } : null); rows[1].push(o ? { img: o, crop: scaleCrop(crop, o, img) } : null) })
  }
  const m = manifest[id]
  if (m?.requestedWidth && m?.requestedHeight) {
    const C = styles(cur, img, m.requestedWidth, m.requestedHeight), B = base ? styles(base, img, m.requestedWidth, m.requestedHeight) : null
    R.requested = { size: [m.requestedWidth, m.requestedHeight], curPath: C.faithful.report.path, curRecommended: C.recommended, basePath: B?.faithful.report.path ?? null, baseRecommended: B?.recommended ?? null }
    rows.push([{ img, crop: full, smooth: true }, ...[B?.faithful.image, C.faithful.image, C.smooth.image].map((o) => (o ? { img: o, crop: [0, 0, o.width, o.height] } : null))])
  }
  if (!flag('no-sheets')) writeFileSync(`${OUT}sheet-${id}.png`, encodePng(sheet(rows)))
  results.push(R)
  const f3 = (v) => (v == null ? '-' : v.toFixed(3))
  console.log(`${id} ${W}x${H} base ${R.base ? `${R.base.class} ${R.base.native?.join('x') ?? '-'} err ${f3(R.base.fid?.error)}` : '-'} | cur ${R.cur.class}${R.cur.driftCuts ? '(drift cuts)' : R.cur.drift ? '(drift)' : ''} ${N?.join('x') ?? '-'} rec ${R.cur.recommended ?? '-'} err ${f3(R.cur.fid?.error)} | smooth ${f3(R.smooth?.error)} | snapper ${R.snapper ? `${R.snapper.cells.join('x')} ${f3(R.snapper.error)}` : '-'} | raters ${R.raters.map((r) => r.join('/')).join(' ')} agree ${R.cur.agree?.join('/') ?? '-'} | ${Math.round(R.cur.ms)} ms`)
}
writeFileSync(OUT + 'results.json', JSON.stringify(results, null, 1))

// ---- summary table
const f3 = (v) => (v == null ? '–' : v.toFixed(3)), yn = (v) => (v == null ? '–' : v ? 'yes' : 'no')
const lines = ['| ID | Base class | Base size | Class | Size | Rater cells | Agree x/y | Error base | Error Faithful | Error Smooth | Snapper (size, error) | Analyze ms |', '|---|---|---|---|---|---|---|---|---|---|---|---|']
for (const R of results) lines.push(`| ${R.id} | ${R.base?.class ?? '–'} | ${R.base?.native?.join('×') ?? '–'} | ${R.cur.class}${R.cur.driftCuts ? ' (drift cuts)' : R.cur.drift ? ' (drift)' : ''} | ${R.cur.native?.join('×') ?? '–'} | ${R.raters.map((r) => r.map((v) => v ?? '?').join('/')).join(', ') || '–'} | ${R.cur.agree ? R.cur.agree.map(yn).join('/') : '–'} | ${f3(R.base?.fid?.error)} | ${f3(R.cur.fid?.error)} | ${f3(R.smooth?.error)} | ${R.snapper ? `${R.snapper.cells.join('×')}, ${f3(R.snapper.error)}` : '–'} | ${Math.round(R.cur.ms)} |`)
const has = results.filter((R) => R.cur.agree && R.cur.agree.some((v) => v !== null))
const sum = { images: results.length, grid: results.filter((R) => R.cur.class !== 'none' && R.cur.class !== 'weak').length, baseGrid: base ? results.filter((R) => R.base.class !== 'none' && R.base.class !== 'weak').length : null,
  lattice: results.filter((R) => (R.cur.class !== 'none' && R.cur.class !== 'weak') || R.cur.driftCuts).length,
  agreeX: `${has.filter((R) => R.cur.agree[0]).length}/${has.length}`, beatsSmooth: results.filter((R) => R.cur.fid && R.cur.fid.error < R.smooth.error).length,
  beatsBase: base ? results.filter((R) => R.cur.fid && R.base.fid && R.cur.fid.error < R.base.fid.error - 1e-4).length : null, worseThanBase: base ? results.filter((R) => R.cur.fid && R.base.fid && R.cur.fid.error > R.base.fid.error + 1e-4).length : null }
writeFileSync(OUT + 'results.md', `# AI-grid evaluation\n\n${JSON.stringify(sum)}\n\n${lines.join('\n')}\n`)
console.log(JSON.stringify(sum))

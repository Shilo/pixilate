// Clean grid-route audit: contact sheets and per-case numbers. Run from prototype with Node 24:
//   node scripts/clean-sheets.mjs [--out <dir>] [--seed 1] [--filter text] [--kind native,defects,reduce,app-native] [--no-sheets]
// Columns: source | truth (blank when unknown) | Faithful | old Clean (887e3e3, or PIXILATE_REFERENCE=<rev>) | current Clean | overlay.
// Overlay: current Clean in grey; a cell Clean changed from Faithful is green when it moved towards the
// truth, red when it moved away, magenta when there is no truth; a cyan corner marks old Clean != current.
// Case kinds: native (AI-degraded true sprite back to its size), defects (the same over a sprite with injected
// wrong cells; the truth is the sprite without them), reduce and app-native (no truth).
// Writes sheet-NN.png, index.txt and stats.json to <repo>/.local/clean-sheets/ (gitignored) by default.
// Showcase inputs are local-only and are skipped when absent.
import { writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { convert } from '../src/lib/core/pipeline.ts'
import { srgbToOklab } from '../src/lib/core/color.ts'
import { previous } from './historical-engine.mjs'
import { proceduralSprites, showcaseSprites, readPng, writePng, repoPath, CANVAS_OPTS } from '../test/fixtures.js'
import { degrade, rng, PRESETS } from '../test/synth.js'
import { indexImage, q4, scoreCase } from '../test/metrics.js'

const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : dflt }
const OUT = arg('out', repoPath('.local/clean-sheets/')).replace(/[\\/]?$/, '/')
const SEED = Number(arg('seed', 1)), FILTER = arg('filter', ''), SHEETS = !process.argv.includes('--no-sheets')
const TILE = Number(arg('tile', 240)), ROWS = Number(arg('rows', 5)), PAD = 6, LABEL = 9, DIFF = 0.05
const COLS = arg('cols', 'source,truth,faithful,old,clean,overlay').split(',') // --tile 500 --rows 2 --cols truth,faithful,overlay for a close look

// ---- cell-level defects (this audit's own model of AI errors drawn on the grid itself) ----
const TYPES = ['stray-near', 'stray-far', 'island', 'pinhole', 'jaggy', 'gap']
/**
 * inject(sprite, seed) -> { img, type }: a copy of a true sprite with known wrong cells; type[p] = 1 + TYPES index.
 * stray: an interior cell takes another palette colour that none of its 8 neighbours has (near = the closest
 * other palette colour, far = any other); island: an opaque cell on empty background within 3 cells of the
 * subject; pinhole: a transparent cell inside a flat area (sprites with transparency only, as island and gap); jaggy: the corner of a diagonal step of a
 * 1-cell-wide line filled in; gap: one cell of a dark silhouette outline replaced by the colour inside it.
 * Defects never touch or neighbour each other. Counts scale with the opaque area.
 */
function inject(sprite, seed) {
  const { width: w, height: h } = sprite, d = Uint8ClampedArray.from(sprite.data), r = rng(seed, 'clean-defects')
  const key = (p) => (sprite.data[p * 4 + 3] < 128 ? -1 : (sprite.data[p * 4] << 16) | (sprite.data[p * 4 + 1] << 8) | sprite.data[p * 4 + 2])
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? -2 : key(y * w + x))
  const colours = [...new Set(Array.from({ length: w * h }, (_, p) => key(p)).filter((k) => k >= 0))]
  const labs = new Map(colours.map((k) => { const t = new Float64Array(3); srgbToOklab(k >> 16, (k >> 8) & 255, k & 255, t); return [k, Array.from(t)] }))
  const cd = (a, b) => Math.hypot(...labs.get(a).map((v, i) => v - labs.get(b)[i]))
  const opaque = colours.length ? Array.from({ length: w * h }, (_, p) => p).filter((p) => key(p) >= 0).length : 0
  const type = new Uint8Array(w * h), used = new Uint8Array(w * h)
  const N8 = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]], N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]]
  const ring = (x, y) => N8.map(([dx, dy]) => at(x + dx, y + dy))
  const free = (x, y) => { for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (x + i >= 0 && y + j >= 0 && x + i < w && y + j < h && used[(y + j) * w + x + i]) return false; return true }
  const set = (x, y, k, t) => { const o = (y * w + x) * 4; if (k < 0) d[o] = d[o + 1] = d[o + 2] = d[o + 3] = 0; else { d[o] = k >> 16; d[o + 1] = (k >> 8) & 255; d[o + 2] = k & 255; d[o + 3] = 255 } type[y * w + x] = 1 + TYPES.indexOf(t); used[y * w + x] = 1 }
  // each defect: `count` random cells that pass `site` (which returns the new colour, or null)
  const place = (t, count, site) => {
    for (let k = 0, tries = 0; k < count && tries < 400 * count; tries++) {
      const x = Math.floor(r() * w), y = Math.floor(r() * h)
      if (!free(x, y)) continue
      const c = site(x, y)
      if (c == null) continue
      set(x, y, c, t); k++
    }
  }
  if (colours.length < 2) return { img: { width: w, height: h, data: d }, type }
  const interior = (x, y) => at(x, y) >= 0 && ring(x, y).every((v) => v >= 0)
  const stray = (far) => (x, y) => {
    if (!interior(x, y)) return null
    const own = at(x, y), nb = ring(x, y)
    if (!nb.includes(own)) return null // a true 1-cell detail: leave it
    const pool = colours.filter((k) => k !== own && !nb.includes(k))
    if (!pool.length) return null
    return far ? pool[Math.floor(r() * pool.length)] : pool.reduce((a, b) => (cd(b, own) < cd(a, own) ? b : a))
  }
  place('stray-near', Math.max(2, Math.round(0.008 * opaque)), stray(false))
  place('stray-far', Math.max(1, Math.round(0.004 * opaque)), stray(true))
  if (opaque < w * h) {
    place('island', Math.max(1, Math.round(0.003 * opaque)), (x, y) => {
      if (at(x, y) !== -1 || ring(x, y).some((v) => v !== -1)) return null
      let near = false
      for (let j = -3; j <= 3 && !near; j++) for (let i = -3; i <= 3; i++) if (at(x + i, y + j) >= 0) { near = true; break }
      return near ? colours[Math.floor(r() * colours.length)] : null
    })
    place('pinhole', Math.max(1, Math.round(0.002 * opaque)), (x, y) => (interior(x, y) && ring(x, y).every((v) => v === at(x, y)) ? -1 : null))
    place('gap', Math.max(1, Math.round(0.003 * opaque)), (x, y) => {
      const own = at(x, y)
      if (own < 0 || !N4.some(([dx, dy]) => at(x + dx, y + dy) === -1)) return null
      const inside = N4.map(([dx, dy]) => at(x + dx, y + dy)).filter((v) => v >= 0 && v !== own && labs.get(v)[0] > labs.get(own)[0] + 0.1)
      // a 1-cell outline: exactly two outline neighbours, lighter art inside
      return inside.length && ring(x, y).filter((v) => v === own).length === 2 ? inside[0] : null
    })
  }
  place('jaggy', Math.max(2, Math.round(0.004 * opaque)), (x, y) => {
    // (x, y) is the empty corner of a diagonal step: its left/right and up/down neighbours are the line
    for (const [hx, vy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const c = at(x + hx, y), own = at(x, y)
      if (c < 0 || c === own || at(x, y + vy) !== c || own === -2) continue
      if (ring(x, y).filter((v) => v === c).length !== 2 || at(x + hx, y + vy) === c) continue
      // both arms are 1 cell wide and go on: the line continues away from the corner
      if (at(x + 2 * hx, y) === c && at(x, y + 2 * vy) === c) continue
      if (ring(x + hx, y).filter((v) => v === c).length !== 2 || ring(x, y + vy).filter((v) => v === c).length !== 2) continue
      return c
    }
    return null
  })
  return { img: { width: w, height: h, data: d }, type }
}

// ---- cases ----
const AI = ['gpt-image-like', 'gemini-like', 'mixel-detail', 'drift-heavy', 'jpeg-heavy', 'fake-alpha']
const cases = []
const sprites = [...proceduralSprites(1), ...proceduralSprites(2).map((s) => ({ ...s, id: s.id + '-b' })), ...showcaseSprites()]
let seed = SEED * 1000
for (const s of sprites) {
  // AI-degraded sprite back to its true size: the truth is known
  for (const p of AI) cases.push({ id: `${s.id}/${p}`, kind: 'native', make: ((sd) => () => { const { img, truth } = degrade(s.img, PRESETS[p], sd); return { img, truth: truth.sprite, T: [truth.sprite.width, truth.sprite.height], shift: truth.phaseAmbiguous } })(seed++) })
  // the same degradation over a sprite with injected cell-level defects: the truth is the sprite without them
  for (const p of ['nonint-nn', 'gpt-image-like', 'gemini-like']) cases.push({ id: `${s.id}/defects+${p}`, kind: 'defects', make: ((sd) => () => {
    const bad = inject(s.img, sd), { img, truth } = degrade(bad.img, PRESETS[p], sd), clean = degrade(s.img, PRESETS[p], sd).truth.sprite
    const { x, y, w, h } = truth.spriteRect, type = new Uint8Array(clean.width * clean.height)
    for (let j = 0; j < h; j++) type.set(bad.type.subarray(j * w, (j + 1) * w), (j + y) * clean.width + x)
    return { img, truth: clean, T: [clean.width, clean.height], shift: truth.phaseAmbiguous, type }
  })(seed++) })
  // reductions: no truth; exact art (stroke and opening rules apply) and AI-degraded art
  for (const [p, f, tag] of [['clean-nn-integer', 1 / 2, 'half'], ['clean-nn-integer', 2 / 3, 'two-thirds'], ['gpt-image-like', 1 / 2, 'half']])
    cases.push({ id: `${s.id}/${p}@${tag}`, kind: 'reduce', make: ((sd) => () => { const { img, truth } = degrade(s.img, PRESETS[p], sd); return { img, T: [Math.max(1, Math.round(truth.sprite.width * f)), Math.max(1, Math.round(truth.sprite.height * f))] } })(seed++) })
}
for (const [name, size] of [['samples/cat', [36, 30]], ['samples/island', [36, 34]], ['samples/lighthouse', [144, 96]], ['samples/potion', [34, 33]], ['example', [32, 36]]]) {
  const path = repoPath(`app/public/${name}.png`)
  if (!existsSync(path)) continue
  for (const [f, tag] of [[1, 'native'], [1 / 2, 'half']]) cases.push({ id: `app/${name}@${tag}`, kind: f === 1 ? 'app-native' : 'reduce', make: () => ({ img: readPng(path), T: size.map((v) => Math.round(v * f)) }) })
}

// ---- measures ----
const lab = (d, o, t) => srgbToOklab(d[o], d[o + 1], d[o + 2], t)
const ta = new Float64Array(3), tb = new Float64Array(3)
/** OKLab distance of pixel p in two same-size images; alpha mismatch = 1, both transparent = 0. */
function dist(A, B, p) {
  const a = A.data[p * 4 + 3] >= 128, b = B.data[p * 4 + 3] >= 128
  if (a !== b) return 1
  if (!a) return 0
  lab(A.data, p * 4, ta); lab(B.data, p * 4, tb)
  return Math.hypot(ta[0] - tb[0], ta[1] - tb[1], ta[2] - tb[2])
}
const differing = (A, B) => { let k = 0; for (let p = 0; p < A.width * A.height; p++) if (dist(A, B, p) > DIFF) k++; return k }
const meanErr = (A, G) => { let s = 0; const n = A.width * A.height; for (let p = 0; p < n; p++) s += Math.min(1, dist(A, G, p)); return s / n }
const noise = (img) => q4(indexImage(img)).noise
const colours = (img) => { const s = new Set(); for (let p = 0; p < img.width * img.height; p++) if (img.data[p * 4 + 3] >= 128) s.add((img.data[p * 4] << 16) | (img.data[p * 4 + 1] << 8) | img.data[p * 4 + 2]); return s.size }
function shifted(img, sx, sy) {
  if (!sx && !sy) return img
  const { width: w, height: h } = img, data = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = x - sx, v = y - sy
    if (u >= 0 && v >= 0 && u < w && v < h) data.set(img.data.subarray((v * w + u) * 4, (v * w + u) * 4 + 4), (y * w + x) * 4)
  }
  return { width: w, height: h, data }
}

// ---- drawing ----
const FONT = {} // 3x5 glyphs, 15 bits, row-major
const GLYPHS = 'a:010101111101101 b:110101110101110 c:011100100100011 d:110101101101110 e:111100110100111 f:111100110100100 g:011100101101011 h:101101111101101 i:111010010010111 j:001001001101010 k:101101110101101 l:100100100100111 m:101111111101101 n:110101101101101 o:010101101101010 p:110101110100100 q:010101101111011 r:110101110101101 s:011100010001110 t:111010010010010 u:101101101101111 v:101101101101010 w:101101111111101 x:101101010101101 y:101101010010010 z:111001010100111 0:111101101101111 1:010110010010111 2:110001010100111 3:110001010001110 4:101101111001001 5:111100110001110 6:011100110101010 7:111001010010010 8:010101010101010 9:010101011001110 -:000000111000000 /:001001010100100 .:000000000000010 @:111101111100111 %:101001010100101 =:000111000111000 +:000010111010000'
for (const g of GLYPHS.split(' ')) FONT[g[0]] = g.slice(2)
function sheet(w, h) { const data = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < data.length; i += 4) { data[i] = data[i + 1] = data[i + 2] = 40; data[i + 3] = 255 } return { width: w, height: h, data } }
function px(S, x, y, r, g, b) { if (x < 0 || y < 0 || x >= S.width || y >= S.height) return; const o = (y * S.width + x) * 4; S.data[o] = r; S.data[o + 1] = g; S.data[o + 2] = b }
function text(S, x, y, str) {
  for (const ch of str.toLowerCase()) {
    const g = FONT[ch]
    if (g && g.length === 15) for (let i = 0; i < 15; i++) if (g[i] === '1') px(S, x + (i % 3), y + ((i / 3) | 0), 230, 230, 230)
    x += 4
  }
}
/** Nearest-enlarged img into the tile at (x0, y0); transparency as a dark checker. */
function tile(S, img, x0, y0, mark) {
  if (!img) return
  const k = Math.max(TILE / img.width, TILE / img.height) > 1 ? Math.max(1, Math.floor(Math.min(TILE / img.width, TILE / img.height))) : Math.min(TILE / img.width, TILE / img.height)
  const w = Math.floor(img.width * k), h = Math.floor(img.height * k)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = Math.min(img.width - 1, Math.floor(x / k)), v = Math.min(img.height - 1, Math.floor(y / k)), o = (v * img.width + u) * 4
    let r, g, b
    if (img.data[o + 3] >= 128) { r = img.data[o]; g = img.data[o + 1]; b = img.data[o + 2] } else r = g = b = ((x >> 3) + (y >> 3)) & 1 ? 70 : 58
    if (mark) {
      const m = mark(v * img.width + u, x - u * k, y - v * k, k)
      if (m) [r, g, b] = m
    }
    px(S, x0 + x, y0 + y, r, g, b)
  }
}

// ---- run ----
mkdirSync(OUT, { recursive: true })
const stats = [], index = []
const KIND = arg('kind', '')
const selected = cases.filter((c) => c.id.includes(FILTER) && (!KIND || KIND.split(',').includes(c.kind)))
let S = null, row = 0, sheetNo = 0
const flush = () => { if (S && row) writePng(`${OUT}sheet-${String(sheetNo).padStart(2, '0')}.png`, S); S = null; row = 0 }
for (const c of selected) {
  const { img, truth, T, shift, type } = c.make()
  const o = { ...CANVAS_OPTS, route: 'grid', targetW: T[0], targetH: T[1] }
  const rec = { id: c.id, kind: c.kind, target: T }
  let F, O, N
  try {
    F = convert(img, { ...o, cleanup: false })
    N = convert(img, { ...o, cleanup: true })
    O = previous.convert(img, { ...o, cleanup: true })
  } catch (e) { rec.error = String(e.message ?? e); stats.push(rec); continue }
  const f = F.image, n = N.image, old = O.image, cells = f.width * f.height
  Object.assign(rec, {
    path: N.report.path, class: N.report.grid.class,
    cleanVsFaithfulPct: +(100 * differing(n, f) / cells).toFixed(2), oldVsFaithfulPct: +(100 * differing(old, f) / cells).toFixed(2),
    newVsOld: differing(n, old), changed: N.report.cleanup.changed,
    noise: { faithful: noise(f), old: noise(old), clean: noise(n) },
    colours: { faithful: colours(f), old: colours(old), clean: colours(n) },
  })
  let G = null, by = [0, 0]
  if (truth) {
    // a phase within 0.05 of half a cell makes a one-cell shift equally valid: score against the better alignment
    let best = Infinity
    for (const sy of shift?.[1] ? [0, -1, 1] : [0]) for (const sx of shift?.[0] ? [0, -1, 1] : [0]) { const g = shifted(truth, sx, sy), e = meanErr(f, g); if (e < best) { best = e; G = g; by = [sx, sy] } }
    // cells a Clean changed from Faithful: [towards the truth, away from it]
    const moved = (c) => { let better = 0, worse = 0; for (let p = 0; p < cells; p++) { if (dist(c, f, p) <= DIFF) continue; const dc = dist(c, G, p), df = dist(f, G, p); if (dc < df) better++; else if (dc > df) worse++ } return [better, worse] }
    const [better, worse] = moved(n), [oldBetter, oldWorse] = moved(old)
    if (type) { // per defect kind: injected cells, and how many each output shows as the truth has them
      rec.defects = {}
      const w = f.width
      for (let p = 0; p < cells; p++) {
        if (!type[p]) continue
        const q = p + by[0] + by[1] * w, x = (p % w) + by[0]
        if (x < 0 || x >= w || q < 0 || q >= cells) continue
        const t = (rec.defects[TYPES[type[p] - 1]] ??= { n: 0, faithful: 0, old: 0, clean: 0 })
        t.n++
        if (dist(f, G, q) <= DIFF) t.faithful++
        if (dist(old, G, q) <= DIFF) t.old++
        if (dist(n, G, q) <= DIFF) t.clean++
      }
    }
    Object.assign(rec, {
      truthNoise: noise(G), truthColours: colours(G), err: { faithful: +meanErr(f, G).toFixed(5), old: +meanErr(old, G).toFixed(5), clean: +meanErr(n, G).toFixed(5) },
      wrong: { faithful: differing(f, G), old: differing(old, G), clean: differing(n, G) }, better, worse, oldBetter, oldWorse,
      // the committed gates' own scores, for the D40 per-case criterion
      score: Object.fromEntries([['faithful', f], ['old', old], ['clean', n]].map(([k, im]) => { const r = scoreCase(im, G); return [k, { emSnap: +r.emSnap.toFixed(4), deMean: +r.deMean.toFixed(5) }] })),
    })
  }
  stats.push(rec)
  if (!SHEETS) continue
  if (!S) { S = sheet(COLS.length * (TILE + PAD) + PAD, ROWS * (TILE + PAD + LABEL) + PAD + LABEL); sheetNo++; COLS.map((c) => ({ old: 'old clean ' + (process.env.PIXILATE_REFERENCE ?? '887e3e3'), clean: 'current clean' })[c] ?? c).forEach((t, i) => text(S, PAD + i * (TILE + PAD), 2, t)) }
  const y0 = LABEL + PAD + row * (TILE + PAD + LABEL)
  text(S, PAD, y0, `${c.id} ${T[0]}x${T[1]} ${rec.path} clean-vs-faithful ${rec.cleanVsFaithfulPct}% new-vs-old ${rec.newVsOld}` + (truth ? ` wrong f/o/n ${rec.wrong.faithful}/${rec.wrong.old}/${rec.wrong.clean} +${rec.better} -${rec.worse}` : ''))
  const overlay = (p, ix, iy, k) => {
    if (dist(n, old, p) > DIFF && ix < k / 2 && iy < k / 2) return [0, 230, 230]
    if (dist(n, f, p) > DIFF) return !G ? [255, 0, 255] : dist(n, G, p) < dist(f, G, p) ? [40, 220, 60] : dist(n, G, p) > dist(f, G, p) ? [240, 50, 40] : [230, 200, 40]
    const o = p * 4
    if (n.data[o + 3] < 128) return null
    const v = Math.round(0.3 * n.data[o] + 0.59 * n.data[o + 1] + 0.11 * n.data[o + 2])
    return [v, v, v]
  }
  const panel = { source: img, truth: G, faithful: f, old, clean: n, overlay: n }
  COLS.forEach((c, i) => tile(S, panel[c], PAD + i * (TILE + PAD), y0 + LABEL, c === 'overlay' ? overlay : null))
  index.push(`sheet-${String(sheetNo).padStart(2, '0')} row ${row + 1}: ${c.id}`)
  if (++row === ROWS) flush()
}
flush()
writeFileSync(OUT + 'stats.json', JSON.stringify(stats, null, 1))
if (SHEETS) writeFileSync(OUT + 'index.txt', index.join('\n') + '\n')

// ---- summary ----
const sum = (rows, f) => rows.reduce((s, r) => s + f(r), 0)
const table = []
for (const kind of ['native', 'defects', 'app-native', 'reduce']) {
  const rows = stats.filter((r) => r.kind === kind && !r.error)
  if (!rows.length) continue
  const t = rows.filter((r) => r.wrong)
  table.push({
    kind, cases: rows.length, errors: stats.filter((r) => r.kind === kind && r.error).length,
    'clean!=faithful % (mean)': +(sum(rows, (r) => r.cleanVsFaithfulPct) / rows.length).toFixed(2),
    'old!=faithful % (mean)': +(sum(rows, (r) => r.oldVsFaithfulPct) / rows.length).toFixed(2),
    'clean==faithful': rows.filter((r) => r.cleanVsFaithfulPct === 0).length,
    '...with noise left': rows.filter((r) => r.cleanVsFaithfulPct === 0 && r.noise.clean > (r.truthNoise ?? 0)).length,
    'new!=old cases': rows.filter((r) => r.newVsOld).length,
    'wrong f/old/new': t.length ? `${sum(t, (r) => r.wrong.faithful)}/${sum(t, (r) => r.wrong.old)}/${sum(t, (r) => r.wrong.clean)}` : '',
    'new wins/losses vs old': t.length ? `${t.filter((r) => r.wrong.clean < r.wrong.old).length}/${t.filter((r) => r.wrong.clean > r.wrong.old).length}` : '',
    'new wins/losses vs faithful': t.length ? `${t.filter((r) => r.wrong.clean < r.wrong.faithful).length}/${t.filter((r) => r.wrong.clean > r.wrong.faithful).length}` : '',
    'colours truth/f/old/new (mean)': `${t.length ? (sum(t, (r) => r.truthColours) / t.length).toFixed(1) : '-'}/${(sum(rows, (r) => r.colours.faithful) / rows.length).toFixed(1)}/${(sum(rows, (r) => r.colours.old) / rows.length).toFixed(1)}/${(sum(rows, (r) => r.colours.clean) / rows.length).toFixed(1)}`,
    'mean dE f/old/new x1000': t.length ? `${(1000 * sum(t, (r) => r.err.faithful) / t.length).toFixed(2)}/${(1000 * sum(t, (r) => r.err.old) / t.length).toFixed(2)}/${(1000 * sum(t, (r) => r.err.clean) / t.length).toFixed(2)}` : '',
    'noise f/old/new': `${sum(rows, (r) => r.noise.faithful)}/${sum(rows, (r) => r.noise.old)}/${sum(rows, (r) => r.noise.clean)}`,
    // D40: a case is worse only if emSnap drops by more than 0.03 and the mean colour error also rises
    'worse than old (D40)': t.length ? t.filter((r) => r.score.clean.emSnap < r.score.old.emSnap - 0.03 && r.score.clean.deMean > r.score.old.deMean).length : '',
    'better than old (D40)': t.length ? t.filter((r) => r.score.old.emSnap < r.score.clean.emSnap - 0.03 && r.score.old.deMean > r.score.clean.deMean).length : '',
  })
}
console.table(table)
{ const t = stats.filter((r) => r.wrong); for (const kind of ['native', 'defects']) { const k = t.filter((r) => r.kind === kind); if (k.length) console.log(`${kind}: cells Clean changed from Faithful: current ${sum(k, (r) => r.better)} towards the truth, ${sum(k, (r) => r.worse)} away; old ${sum(k, (r) => r.oldBetter)} towards, ${sum(k, (r) => r.oldWorse)} away`) } }
{ const fixed = {}
  for (const r of stats) for (const t in r.defects ?? {}) { const a = (fixed[t] ??= { injected: 0, 'faithful ok': 0, 'old clean ok': 0, 'clean ok': 0 }), b = r.defects[t]; a.injected += b.n; a['faithful ok'] += b.faithful; a['old clean ok'] += b.old; a['clean ok'] += b.clean }
  if (Object.keys(fixed).length) console.table(fixed) }
console.log(`${stats.length} cases, ${sheetNo} sheets -> ${OUT}`)

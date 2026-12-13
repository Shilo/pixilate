// From prototype/: node scripts/letter-probe.mjs
// Compact deterministic probe for the engine's Smooth style on no-grid raster lettering.
// It measures thin-stroke preservation, intentional gaps (separate marks that must not merge)
// and letter counters (holes that must not be sealed), under exact and realistic blur/phase
// controls. Quality counts are reported for run-to-run comparison; the exact controls are
// asserted. The glyph set and variant parameters are held out from prototype/test fixtures.
// Node 24, one low-priority process, no image files, no production imports beyond the engine.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import os from 'node:os'
import { convert, convertCandidates, ENGINE } from '../src/lib/core/pipeline.ts'

if (import.meta.main) try { os.setPriority(0, os.constants.priority.PRIORITY_BELOW_NORMAL) } catch {}
const started = performance.now()

const INK = [34, 32, 44] // one dark lettering colour; alpha carries the shape
const SCALE = 4 // source pixels per target cell for the realistic variants
const SUPERSAMPLE = 4 // coverage samples per source pixel

// 5 x 7 hand-set glyphs: 1-cell stems, 1-column letter spaces, deliberate counters and gaps.
const GLYPHS = {
  H: ['X...X', 'X...X', 'X...X', 'XXXXX', 'X...X', 'X...X', 'X...X'],
  E: ['XXXXX', 'X....', 'X....', 'XXXX.', 'X....', 'X....', 'XXXXX'],
  L: ['X....', 'X....', 'X....', 'X....', 'X....', 'X....', 'XXXXX'],
  O: ['.XXX.', 'X...X', 'X...X', 'X...X', 'X...X', 'X...X', '.XXX.'],
  C: ['.XXXX', 'X....', 'X....', 'X....', 'X....', 'X....', '.XXXX'],
  A: ['.XXX.', 'X...X', 'X...X', 'XXXXX', 'X...X', 'X...X', 'X...X'],
  B: ['XXXX.', 'X...X', 'X...X', 'XXXX.', 'X...X', 'X...X', 'XXXX.'],
  S: ['.XXXX', 'X....', 'X....', '.XXX.', '....X', '....X', 'XXXX.'],
  i: ['..X..', '.....', '..X..', '..X..', '..X..', '..X..', '..X..'],
  '=': ['.....', '.....', 'XXXXX', '.....', '.....', 'XXXXX', '.....'],
  ':': ['.....', '..X..', '.....', '.....', '.....', '..X..', '.....'],
}

const word = (...letters) => GLYPHS[letters[0]].map((_, y) => letters.map((g) => GLYPHS[g][y]).join('.'))
const cases = [
  ['H stroke', GLYPHS.H, 'stroke'],
  ['i dot gap', GLYPHS.i, 'gap'],
  ['O counter', GLYPHS.O, 'hole'],
  ['C opening', GLYPHS.C, 'stroke'],
  ['A counter', GLYPHS.A, 'hole'],
  ['B two counters', GLYPHS.B, 'hole'],
  ['E arms', GLYPHS.E, 'stroke'],
  ['S curve', GLYPHS.S, 'stroke'],
  ['= two bars', GLYPHS['='], 'gap'],
  [': two dots', GLYPHS[':'], 'gap'],
  ['HELLO', word('H', 'E', 'L', 'L', 'O'), 'word-gap'],
  ['CAB', word('C', 'A', 'B'), 'word-hole'],
  ['l thin stem', ['..X..', '..X..', '..X..', '..X..', '..X..', '..X..', '..X..'], 'stroke'],
  // One- and two-cell breaks in one otherwise straight stroke: deliberate gaps to keep.
  ['broken bar 1', ['.......', '.......', '.......', 'XXXX.XX', '.......', '.......', '.......'], 'gap'],
  ['broken bar 2', ['.......', '.......', '.......', 'XXX..XX', '.......', '.......', '.......'], 'gap'],
].map(([name, rows, kind]) => {
  assert(rows.every((row) => row.length === rows[0].length), `${name} must be rectangular`)
  return { name, rows, kind, w: rows[0].length, h: rows.length }
})

// Variants: two exact controls plus four realistic soft/phase cases. `sigma` is in source
// pixels (0.2-0.4 of a cell at SCALE 4); phase shifts the content inside the canvas.
const variants = [
  { name: 'exact 1x', scale: 1, sigma: 0, phase: [0, 0], control: true },
  { name: 'exact 4x', scale: SCALE, sigma: 0, phase: [0, 0], control: true },
  { name: 'soft 4x', scale: SCALE, sigma: 0.8, phase: [0, 0] },
  { name: 'blur 4x', scale: SCALE, sigma: 1.6, phase: [0, 0] },
  { name: 'phase x', scale: SCALE, sigma: 0.8, phase: [0.37, 0] },
  { name: 'phase y', scale: SCALE, sigma: 0.8, phase: [0, 0.37] },
  { name: 'blur+phase', scale: SCALE, sigma: 1.2, phase: [0.25, 0.63] },
]

const ink = (rows, x, y) => rows[y]?.[x] === 'X'
const image = (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) })

function gauss(a, w, h, sigma) {
  if (!(sigma > 0)) return a
  const r = Math.ceil(3 * sigma), k = new Float64Array(2 * r + 1)
  let sum = 0
  for (let i = -r; i <= r; i++) sum += k[i + r] = Math.exp(-(i * i) / (2 * sigma * sigma))
  for (let i = 0; i < k.length; i++) k[i] /= sum
  const pass = (src, n, m, stride, step) => {
    const out = new Float32Array(src.length), line = new Float32Array(n + 2 * r)
    for (let j = 0; j < m; j++) {
      const base = j * stride
      for (let i = -r; i < n + r; i++) line[i + r] = src[base + Math.max(0, Math.min(n - 1, i)) * step]
      for (let i = 0; i < n; i++) {
        let v = 0
        for (let t = 0; t < k.length; t++) v += k[t] * line[i + t]
        out[base + i * step] = v
      }
    }
    return out
  }
  return pass(pass(a, w, h, w, 1), h, w, 1, w)
}

/** Anti-aliased, optionally blurred and subpixel-shifted rendering of a truth bitmap. */
function render({ rows, w, h }, { scale, sigma, phase }) {
  const W = w * scale, H = h * scale, alpha = new Float32Array(W * H)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let covered = 0
    for (let j = 0; j < SUPERSAMPLE; j++) for (let i = 0; i < SUPERSAMPLE; i++) {
      const u = (x + (i + 0.5) / SUPERSAMPLE) / scale - phase[0]
      const v = (y + (j + 0.5) / SUPERSAMPLE) / scale - phase[1]
      if (ink(rows, Math.floor(u), Math.floor(v))) covered++
    }
    alpha[y * W + x] = covered / (SUPERSAMPLE * SUPERSAMPLE)
  }
  const a = gauss(alpha, W, H, sigma)
  const img = image(W, H)
  for (let p = 0; p < W * H; p++) {
    const al = Math.max(0, Math.min(1, a[p]))
    if (!(al > 0)) continue
    img.data[p * 4] = INK[0]; img.data[p * 4 + 1] = INK[1]; img.data[p * 4 + 2] = INK[2]
    img.data[p * 4 + 3] = Math.round(al * 255)
  }
  return img
}

/** Smooth: exactly the app's raster style (raster route, cleanup off), forced explicitly. */
function smooth(img, w, h) {
  const result = convert(img, { targetW: w, targetH: h, fit: 'stretch', route: 'raster', cleanup: false })
  assert.equal(result.report.route, 'raster', 'Smooth must use the raster route')
  return { mask: maskOf(result.image), grid: result.report.grid.class, image: result.image }
}

const maskOf = (img) => {
  const out = new Uint8Array(img.width * img.height)
  for (let p = 0; p < out.length; p++) out[p] = img.data[p * 4 + 3] >= 128 ? 1 : 0
  return out
}

/** 8-connected components of a boolean mask; returns label per cell (-1 = background). */
function labels(mask, w, h, conn = 8) {
  const out = new Int16Array(w * h).fill(-1), q = new Int32Array(w * h), n4 = [[1, 0], [-1, 0], [0, 1], [0, -1]]
  const n8 = [...n4, [1, 1], [1, -1], [-1, 1], [-1, -1]], steps = conn === 8 ? n8 : n4
  let next = 0
  for (let s = 0; s < w * h; s++) {
    if (!mask[s] || out[s] >= 0) continue
    let head = 0, tail = 0
    q[tail++] = s; out[s] = next
    while (head < tail) {
      const p = q[head++], x = p % w, y = (p - x) / w
      for (const [dx, dy] of steps) {
        const nx = x + dx, ny = y + dy, r = ny * w + nx
        if (nx >= 0 && ny >= 0 && nx < w && ny < h && mask[r] && out[r] < 0) { out[r] = next; q[tail++] = r }
      }
    }
    next++
  }
  return { label: out, count: next }
}

/** Counts for one truth/output pair. */
function score(truth, out, w, h) {
  const truthMask = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) truthMask[y * w + x] = ink(truth.rows, x, y) ? 1 : 0
  const T = labels(truthMask, w, h, 8), O = labels(out, w, h, 8)
  // Phase moves the content by a fraction of a cell, so stroke and colour checks allow a
  // one-cell tolerance; exact controls still compare the mask byte for byte.
  const near = (mask) => {
    const d = new Uint8Array(w * h)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (!mask[y * w + x]) continue
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy
        if (nx >= 0 && ny >= 0 && nx < w && ny < h) d[ny * w + nx] = 1
      }
    }
    return d
  }
  const nearTruth = near(truthMask), nearOut = near(out)
  let tInk = 0, oInk = 0, hit = 0, recallHit = 0, precisionHit = 0
  for (let p = 0; p < w * h; p++) {
    tInk += truthMask[p]; oInk += out[p]
    if (truthMask[p] && out[p]) hit++
    if (truthMask[p] && nearOut[p]) recallHit++
    if (out[p] && nearTruth[p]) precisionHit++
  }
  const per = new Array(T.count).fill(0), perOut = new Array(T.count).fill(0)
  for (let p = 0; p < w * h; p++) if (truthMask[p]) {
    per[T.label[p]]++
    if (nearOut[p]) perOut[T.label[p]]++
  }
  const present = perOut.filter((n, i) => n >= 0.5 * per[i]).length
  // A merge is one output component holding ink from two different truth components.
  const seen = new Map()
  for (let p = 0; p < w * h; p++) {
    if (!out[p] || !truthMask[p]) continue
    const t = T.label[p], o = O.label[p]
    const set = seen.get(o) ?? new Set()
    set.add(t); seen.set(o, set)
  }
  let mergedPairs = 0
  for (const set of seen.values()) mergedPairs += (set.size * (set.size - 1)) / 2
  // Holes: 4-connected background components that do not touch the border.
  const B = labels(Uint8Array.from(truthMask, (v) => 1 - v), w, h, 4), holes = []
  const border = new Set()
  for (let x = 0; x < w; x++) { border.add(B.label[x]); border.add(B.label[(h - 1) * w + x]) }
  for (let y = 0; y < h; y++) { border.add(B.label[y * w]); border.add(B.label[y * w + w - 1]) }
  for (let k = 0; k < B.count; k++) if (!border.has(k)) holes.push(k)
  let holesOpen = 0
  for (const k of holes) {
    for (let p = 0; p < w * h; p++) if (B.label[p] === k && !out[p]) { holesOpen++; break }
  }
  let same = out.length === truthMask.length
  for (let p = 0; same && p < out.length; p++) if (out[p] !== truthMask[p]) same = false
  return {
    recall: tInk ? recallHit / tInk : 1, precision: oInk ? precisionHit / oInk : 1,
    strictRecall: tInk ? hit / tInk : 1, strictPrecision: oInk ? hit / oInk : 1,
    comps: T.count, present, mergedPairs, holes: holes.length, holesOpen, exact: same,
  }
}

export { cases, variants, render, smooth, score, labels, ink }

if (import.meta.main) run()

function run() {
  const fmt = (v) => Math.round(v * 1000) / 1000
  const totals = {}, rows = [], hashes = [], gridClasses = {}
  let determinism = true
  for (const variant of variants) {
    const t = totals[variant.name] = { cases: 0, passed: 0, strokes: 0, gaps: 0, holes: 0, exact: 0, recall: 0, strictRecall: 0, strictPrecision: 0, grids: {} }
    for (const c of cases) {
      const img = render(c, variant)
      const r = smooth(img, c.w, c.h)
      const s = score(c, r.mask, c.w, c.h)
      const pass = s.recall >= 0.75 && s.precision >= 0.75 && s.present === s.comps &&
        s.mergedPairs === 0 && s.holesOpen === s.holes
      t.cases++; t.passed += pass; t.strokes += s.present === s.comps
      t.gaps += s.mergedPairs === 0; t.holes += s.holesOpen === s.holes
      t.exact += s.exact; t.recall += s.recall; t.strictRecall += s.strictRecall; t.strictPrecision += s.strictPrecision
      t.grids[r.grid] = (t.grids[r.grid] ?? 0) + 1
      gridClasses[r.grid] = (gridClasses[r.grid] ?? 0) + 1
      hashes.push(createHash('sha256').update(r.image.data).digest('hex'))
      if (variant.name === 'soft 4x' && c === cases[0]) {
        const again = smooth(render(c, variant), c.w, c.h)
        determinism &&= Buffer.from(again.image.data).equals(Buffer.from(r.image.data))
      }
      if (!pass) rows.push({ variant: variant.name, case: c.name, kind: c.kind, recall: fmt(s.recall), strict: fmt(s.strictRecall), precision: fmt(s.strictPrecision), comps: `${s.present}/${s.comps}`, merges: s.mergedPairs, holes: `${s.holesOpen}/${s.holes}`, exact: s.exact ? 'yes' : 'no' })
    }
  }

  // Exact controls are harness self-checks: an output equal to the truth scores perfectly,
  // and the exact source renderings must survive Smooth pixel for pixel.
  {
    const c = cases[0], truthMask = new Uint8Array(c.w * c.h)
    for (let y = 0; y < c.h; y++) for (let x = 0; x < c.w; x++) truthMask[y * c.w + x] = ink(c.rows, x, y) ? 1 : 0
    const s = score(c, truthMask, c.w, c.h)
    assert.equal(s.recall, 1); assert.equal(s.precision, 1); assert.equal(s.mergedPairs, 0)
    assert.equal(s.present, s.comps); assert.equal(s.holesOpen, s.holes); assert(s.exact)
  }
  // The explicit raster call above must match the app's Smooth candidate pixels.
  {
    const c = cases[0], variant = variants.find((v) => v.name === 'soft 4x'), img = render(c, variant)
    const direct = smooth(img, c.w, c.h).image
    const result = convertCandidates(img, { targetW: c.w, targetH: c.h, fit: 'stretch' })
    const styled = result.candidates.find((x) => x.id === result.alias.smooth)
    assert(styled && Buffer.from(styled.image.data).equals(Buffer.from(direct.data)), 'Smooth style pixels differ from the raster call')
  }
  assert(determinism, 'Smooth output changed between identical runs')

  const table = Object.fromEntries(Object.entries(totals).map(([name, t]) => [name, {
    cases: t.cases,
    passed: t.passed,
    strokes: t.strokes,
    gaps: t.gaps,
    holes: t.holes,
    exact: t.exact,
    'recall avg': fmt(t.recall / t.cases),
    'strict recall': fmt(t.strictRecall / t.cases),
    'strict precision': fmt(t.strictPrecision / t.cases),
    grids: Object.entries(t.grids).map(([k, v]) => `${k}:${v}`).join(' '),
  }]))
  const kinds = {}
  for (const c of cases) kinds[c.kind] = (kinds[c.kind] ?? 0) + 1
  console.log(`letter-probe node ${process.version}; engine ${ENGINE.version}/${ENGINE.constants}; ${cases.length} held-out glyph cases x ${variants.length} variants; Smooth = raster route, cleanup off`)
  console.log('cases by kind:', kinds)
  console.table(table)
  console.log('failed cases:', rows.length)
  for (const r of rows) console.log(`${r.variant.padEnd(11)} ${r.case.padEnd(15)} ${r.kind.padEnd(9)} recall ${r.recall} strict ${r.strict} precision ${r.precision} comps ${r.comps} merges ${r.merges} holes ${r.holes} exact ${r.exact}`)
  console.log('grid classes (all cases):', gridClasses)
  console.log('output sha256 (all runs):', createHash('sha256').update(hashes.join('')).digest('hex'))
  console.log(`elapsed ${Math.round(performance.now() - started)} ms`)
  // Printed first so a regression still leaves the comparison table; then fail the controls.
  for (const variant of variants.filter((v) => v.control))
    assert.equal(totals[variant.name].exact, cases.length, `${variant.name} must reproduce every control exactly`)
}

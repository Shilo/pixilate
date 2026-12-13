// From prototype/: node scripts/faithful-challenge.mjs [--base <rev>] [--shard k/n] [--family name] [--changes]
// Independent challenge set for requested-grid phase alignment (D78). It compares Faithful (`grid`)
// and Clean from a base engine revision with the working engine on sprites, shifts, scales and
// degradations that the development probe (faithful-phase.mjs) never used: its own sprite generator
// and seeds, 8 x 8 to 128 x 128 targets, 2.37x to 7x scales, shifts at and around half a cell,
// single-axis shifts, elastic drift, 1-3 % scale error, noise, JPEG, colour-only edges, content at
// the canvas border, periodic traps (checkerboards, dithers, repeated textures), and no-grid scenes.
// Truth is the unshifted bitmap. Wrong pixels disagree on binary alpha or exceed 0.06 OKLab, as in
// faithful-phase.mjs; a loss is any case with more wrong pixels, or a case failing the repository's
// per-case loss rule. Node 24, deterministic, below-normal priority; shard to run in parallel.
import os from 'node:os'
import jpeg from 'jpeg-js'
import { editorCandidates } from '../src/lib/core/pipeline.ts'
import { srgbToOklab } from '../src/lib/core/color.ts'
import { noGrid } from '../test/synth.js'
import { scoreCase } from '../test/metrics.js'
import { loadEngine } from './historical-engine.mjs'
import { writePng } from '../test/fixtures.js'

try { os.setPriority(0, os.constants.priority.PRIORITY_BELOW_NORMAL) } catch {}
const arg = (name, fallback) => { const i = process.argv.indexOf(name); return i < 0 ? fallback : process.argv[i + 1] }
const BASE = arg('--base', '9a5cfc1')
const [shard, shards] = arg('--shard', '0/1').split('/').map(Number)
const onlyFamily = arg('--family', null)
const sheets = arg('--sheets', null) // optional directory for nearest-enlarged contact sheets of changed cases
const base = await loadEngine(BASE)
const ALIGNED = 'requested grid: phase aligned by alpha and OKLab edges'
const STYLES = ['grid', 'clean']

// ---- deterministic helpers ----
function rng(seed) {
  let s = (seed ^ 0x9e3779b9) >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const image = (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) })
const lab = new Float64Array(6)
function far(c, list, min = 0.14) {
  srgbToOklab(c[0], c[1], c[2], lab, 0)
  return list.every((d) => {
    srgbToOklab(d[0], d[1], d[2], lab, 3)
    return (lab[0] - lab[3]) ** 2 + (lab[1] - lab[4]) ** 2 + (lab[2] - lab[5]) ** 2 > min * min
  })
}
function palette(r, n) {
  const out = []
  for (let tries = 0; out.length < n && tries < 5000; tries++) {
    const c = [Math.floor(r() * 256), Math.floor(r() * 256), Math.floor(r() * 256)]
    if (far(c, out)) out.push(c)
  }
  return out
}

// ---- truth bitmaps ----
/** A sprite: outlined blob body, 1-cell strokes, small rects and single-cell details (eyes). */
function sprite(w, h, seed, { opaque = false, border = false } = {}) {
  const r = rng(seed), pal = palette(r, 6), img = image(w, h)
  const [bg, outline, body, shade, accent, eye] = pal
  const put = (x, y, c) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return
    img.data.set([...c, 255], (y * w + x) * 4)
  }
  if (opaque) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) put(x, y, bg)
  const cx = border ? (r() < 0.5 ? 0.15 : 0.85) * w : (0.4 + 0.2 * r()) * w
  const cy = border ? (r() < 0.5 ? 0.2 : 0.8) * h : (0.4 + 0.2 * r()) * h
  const rx = (border ? 0.45 : 0.28 + 0.1 * r()) * w, ry = (border ? 0.45 : 0.28 + 0.1 * r()) * h
  const inside = (x, y) => ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 < 1
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!inside(x, y)) continue
    const edge = !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1)
    put(x, y, edge ? outline : y > cy + ry * 0.3 ? shade : body)
  }
  const strokes = Math.max(1, Math.round(w * h / 160))
  for (let k = 0; k < strokes; k++) { // 1-cell strokes, horizontal, vertical or diagonal
    let x = Math.floor(r() * w), y = Math.floor(r() * h)
    const [dx, dy] = [[1, 0], [0, 1], [1, 1], [1, -1]][Math.floor(r() * 4)], len = 2 + Math.floor(r() * Math.max(2, w / 3))
    for (let i = 0; i < len; i++, x += dx, y += dy) put(x, y, accent)
  }
  for (let k = 0; k < strokes; k++) { // 1-2 cell details
    const x = Math.floor(r() * w), y = Math.floor(r() * h), s = r() < 0.6 ? 1 : 2
    for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) put(x + i, y + j, eye)
  }
  if (border) for (let i = 0; i < w; i++) put(i, r() < 0.5 ? 0 : h - 1, outline) // a line on the canvas edge
  return img
}
/** Periodic traps: content whose own period can fool a phase estimator. */
function pattern(kind, w, h, seed) {
  const r = rng(seed), [a, b, c, d] = palette(r, 4), img = image(w, h)
  const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
  const tile = Array.from({ length: 9 }, () => Math.floor(r() * 3))
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let col
    if (kind === 'checker') col = (x + y) & 1 ? a : b
    else if (kind === 'checker2') col = ((x >> 1) + (y >> 1)) & 1 ? a : b
    else if (kind === 'dither') col = bayer[(y & 3) * 4 + (x & 3)] < 16 * x / w ? a : b
    else if (kind === 'stripes3') col = x % 3 === 0 ? a : b
    else if (kind === 'bricks') col = y % 3 === 2 || (x + (Math.floor(y / 3) & 1) * 2) % 4 === 0 ? c : d
    else if (kind === 'tile3') col = [a, b, c][tile[(y % 3) * 3 + (x % 3)]]
    else col = [a, b, c, d][Math.floor(r() * 4)] // 'noise': independent cells
    img.data.set([...col, 255], (y * w + x) * 4)
  }
  if (kind !== 'noise') { // a framed object over the texture, so it is not purely periodic
    const x0 = Math.floor(w * 0.3), y0 = Math.floor(h * 0.3), x1 = Math.ceil(w * 0.7), y1 = Math.ceil(h * 0.7)
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const edge = x === x0 || y === y0 || x === x1 - 1 || y === y1 - 1
      img.data.set([...(edge ? c : d), 255], (y * w + x) * 4)
    }
  }
  return img
}

// ---- rendering a truth bitmap as an enlarged, displaced, degraded source ----
function blur(buf, W, H, sigma) {
  if (!(sigma > 0)) return buf
  const rad = Math.ceil(3 * sigma), k = []
  let sum = 0
  for (let i = -rad; i <= rad; i++) { const v = Math.exp(-(i * i) / (2 * sigma * sigma)); k.push(v); sum += v }
  const pass = (src, horizontal) => {
    const out = new Float64Array(src.length)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let ch = 0; ch < 4; ch++) {
      let v = 0
      for (let i = -rad; i <= rad; i++) {
        const xx = horizontal ? Math.max(0, Math.min(W - 1, x + i)) : x, yy = horizontal ? y : Math.max(0, Math.min(H - 1, y + i))
        v += k[i + rad] * src[(yy * W + xx) * 4 + ch]
      }
      out[(y * W + x) * 4 + ch] = v / sum
    }
    return out
  }
  return pass(pass(buf, true), false)
}
/**
 * Phase is in cells (content moves right/down). `scale` stretches the content cell relative to the
 * canvas period (1-3 % error). `drift` is an elastic sinusoidal displacement amplitude in cells.
 * Opaque art extends its edge cells to the canvas border; transparent art is empty outside.
 */
function render(truth, { cell, phase = [0, 0], scale = 1, drift = 0, sigma = 0, noise = 0, quality = 0 }, seed = 1) {
  const { width: w, height: h, data: t } = truth, W = Math.round(w * cell), H = Math.round(h * cell)
  let opaque = true
  for (let i = 3; i < t.length; i += 4) if (t[i] < 255) { opaque = false; break }
  const r = rng(seed * 7 + 3), wavesX = 1 + r() * 1.5, wavesY = 1 + r() * 1.5, phX = r(), phY = r()
  const buf = new Float64Array(W * H * 4), ss = 4, c = cell * scale
  for (let Y = 0; Y < H; Y++) for (let X = 0; X < W; X++) {
    for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) {
      const xs = X + (i + 0.5) / ss, ys = Y + (j + 0.5) / ss
      let u = xs / c - phase[0] - drift * Math.sin(2 * Math.PI * (wavesX * xs / W + phX))
      let v = ys / c - phase[1] - drift * Math.sin(2 * Math.PI * (wavesY * ys / H + phY))
      let iu = Math.floor(u), iv = Math.floor(v)
      if (opaque) { iu = Math.max(0, Math.min(w - 1, iu)); iv = Math.max(0, Math.min(h - 1, iv)) }
      else if (iu < 0 || iv < 0 || iu >= w || iv >= h) continue
      const p = (iv * w + iu) * 4, a = t[p + 3] / 255, o = (Y * W + X) * 4
      buf[o] += t[p] * a; buf[o + 1] += t[p + 1] * a; buf[o + 2] += t[p + 2] * a; buf[o + 3] += a
    }
  }
  for (let i = 0; i < buf.length; i++) buf[i] /= ss * ss
  const out = blur(buf, W, H, sigma), img = image(W, H)
  const rn = rng(seed * 13 + 5)
  for (let p = 0; p < W * H; p++) {
    const a = out[p * 4 + 3], o = p * 4
    if (a <= 0) continue
    for (let ch = 0; ch < 3; ch++) img.data[o + ch] = Math.round(out[o + ch] / a + noise * (rn() + rn() + rn() - 1.5) * 2)
    img.data[o + 3] = Math.round(a * 255)
  }
  if (quality && opaque) {
    const enc = jpeg.encode({ width: W, height: H, data: Buffer.from(img.data) }, quality)
    const dec = jpeg.decode(enc.data, { useTArray: true, formatAsRGBA: true })
    img.data.set(dec.data)
  }
  return img
}

// ---- scoring ----
function errors(out, truth) {
  let count = 0
  for (let i = 0; i < truth.data.length; i += 4) {
    const a = out.data[i + 3] >= 128, b = truth.data[i + 3] >= 128
    if (a !== b) count++
    else if (a) {
      srgbToOklab(out.data[i], out.data[i + 1], out.data[i + 2], lab, 0)
      srgbToOklab(truth.data[i], truth.data[i + 1], truth.data[i + 2], lab, 3)
      if ((lab[0] - lab[3]) ** 2 + (lab[1] - lab[4]) ** 2 + (lab[2] - lab[5]) ** 2 > 0.06 ** 2) count++
    }
  }
  return count
}
function within12(out, truth) {
  let same = 0
  for (let i = 0; i < truth.data.length; i += 4) {
    const opaque = truth.data[i + 3] >= 128
    if (opaque !== (out.data[i + 3] >= 128)) continue
    if (!opaque || [0, 1, 2].every((ch) => Math.abs(out.data[i + ch] - truth.data[i + ch]) <= 12)) same++
  }
  return same / (truth.width * truth.height)
}
const worse = (before, after) => before.emSnap - after.emSnap > 0.03 &&
  (after.deMean > before.deMean || after.within12 < before.within12 || after.g8Recall < before.g8Recall)

/** Truth moved by whole cells; opaque art repeats its edge cells, transparent art leaves them empty. */
function translate(truth, [dx, dy]) {
  const { width: w, height: h, data } = truth, out = image(w, h)
  let opaque = true
  for (let i = 3; i < data.length; i += 4) if (data[i] < 255) { opaque = false; break }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let sx = x - dx, sy = y - dy
    if (opaque) { sx = Math.max(0, Math.min(w - 1, sx)); sy = Math.max(0, Math.min(h - 1, sy)) }
    else if (sx < 0 || sy < 0 || sx >= w || sy >= h) continue
    out.data.set(data.subarray((sy * w + sx) * 4, (sy * w + sx) * 4 + 4), (y * w + x) * 4)
  }
  return out
}

/** Truth (when known), base and working images side by side, enlarged by nearest neighbour. */
function sheet(id, images) {
  const w = images[0].width, h = images[0].height, k = Math.max(4, Math.floor(256 / Math.max(w, h))), gap = 6
  const W = images.length * (w * k + gap) + gap, H = h * k + 2 * gap, out = image(W, H)
  for (let i = 0; i < W * H; i++) out.data.set(((i % W >> 3) + (Math.floor(i / W) >> 3)) & 1 ? [190, 190, 190, 255] : [230, 230, 230, 255], i * 4)
  images.forEach((im, j) => {
    for (let y = 0; y < h * k; y++) for (let x = 0; x < w * k; x++) {
      const p = (Math.floor(y / k) * w + Math.floor(x / k)) * 4, al = im.data[p + 3] / 255, o = ((y + gap) * W + gap + j * (w * k + gap) + x) * 4
      for (let ch = 0; ch < 3; ch++) out.data[o + ch] = Math.round(im.data[p + ch] * al + out.data[o + ch] * (1 - al))
    }
  })
  writePng(`${sheets}/${id.replace(/[^\w.-]+/g, '_')}.png`, out)
}

// ---- cases ----
const SCALES = [2.37, 3.5, 5.25, 7]
const SHIFTS = [[0, 0], [0.2, -0.3], [-0.35, 0.15], [0.3, 0], [0, -0.3], [0.38, 0.38], [0.4, -0.12],
  [0.45, 0.2], [-0.45, -0.45], [0.5, 0], [0, -0.5], [0.5, 0.5], [0.55, 0.1], [-0.55, 0.3], [0.1, 0.62]]
const BAND = [[0, 0.34], [0.36, 0], [-0.38, 0.1], [0.1, -0.37], [0, 0.6], [0.62, 0], [-0.64, 0.1], [0.1, -0.63],
  [0.66, 0.66], [0.7, 0], [0.75, -0.2], [0.33, 0.33]]
function* cases() {
  let seed = 70000
  // Families of sprites: [name, size, opaque, border, degradation, scales, shifts]
  const families = [
    ['sprite8', [8, 8], false, false, {}, SCALES, SHIFTS],
    ['sprite16', [16, 16], false, false, {}, SCALES, SHIFTS],
    ['sprite16-opaque', [16, 16], true, false, {}, SCALES, SHIFTS],
    ['sprite24x16', [24, 16], false, false, { sigma: 0.2 }, SCALES, SHIFTS],
    ['sprite32-blur', [32, 32], false, false, { sigma: 0.3 }, SCALES, SHIFTS],
    ['sprite32-opaque-jpeg', [32, 32], true, false, { quality: 70, sigma: 0.15 }, SCALES, SHIFTS],
    ['sprite32-noise', [32, 32], false, false, { noise: 6, sigma: 0.15 }, SCALES, SHIFTS],
    ['border16', [16, 16], false, true, {}, SCALES, SHIFTS],
    ['border32-opaque', [32, 32], true, true, { sigma: 0.15 }, SCALES, SHIFTS],
    ['drift32', [32, 32], false, false, { drift: 0.15 }, SCALES, SHIFTS.slice(0, 8)],
    ['drift32-opaque', [32, 32], true, false, { drift: 0.25, sigma: 0.15 }, SCALES, SHIFTS.slice(0, 8)],
    ['scale1', [32, 32], false, false, { scale: 1.01 }, SCALES, SHIFTS.slice(0, 8)],
    ['scale2', [32, 32], false, false, { scale: 1.02 }, SCALES, SHIFTS.slice(0, 8)],
    ['scale3-opaque', [32, 32], true, false, { scale: 0.97 }, SCALES, SHIFTS.slice(0, 8)],
    ['sprite128', [128, 128], false, false, { sigma: 0.15 }, [2.37, 3.5, 5.25], [[0, 0], [0.3, -0.2], [0.5, 0.5], [0, 0.35]]],
    ['sprite128-opaque', [128, 128], true, false, { sigma: 0.15 }, [2.37, 3.5], [[0.25, 0.25], [-0.3, 0], [0.45, -0.45]]],
    // Whole-cell registration band: offsets just inside the accepted range and their twins one cell away.
    ['band8', [8, 8], false, false, {}, SCALES, BAND],
    ['band12', [12, 12], false, false, {}, SCALES, BAND],
    ['band12-opaque', [12, 12], true, false, {}, SCALES, BAND],
    ['band16-soft', [16, 16], false, false, { sigma: 0.1 }, SCALES, BAND],
  ]
  for (const [family, [w, h], opaque, border, deg, scales, shifts] of families) {
    for (const [si, cell] of scales.entries()) for (const [pi, phase] of shifts.entries()) {
      const s = seed++
      const variant = { ...deg }
      if (family.endsWith('-blur') || family === 'sprite24x16') variant.sigma = (deg.sigma ?? 0) * cell
      else if (deg.sigma) variant.sigma = deg.sigma * cell
      if (deg.drift) variant.drift = deg.drift * (0.6 + 0.8 * rng(s)())
      yield { family, id: `${family}/${cell}/${phase}`, make: () => {
        const truth = sprite(w, h, s, { opaque, border })
        return { truth, input: render(truth, { cell, phase, ...variant }, s) }
      }, phase }
    }
  }
  for (const kind of ['checker', 'checker2', 'dither', 'stripes3', 'bricks', 'tile3', 'noise']) {
    for (const cell of SCALES) for (const phase of [[0, 0], [0.3, -0.2], [0.5, 0], [-0.4, 0.4]]) {
      const s = seed++
      yield { family: 'pattern-' + kind, id: `${kind}/${cell}/${phase}`, make: () => {
        const truth = pattern(kind, 24, 24, s)
        return { truth, input: render(truth, { cell, phase, sigma: 0.12 * cell }, s) }
      } }
    }
  }
  // Requested size unrelated to the art's grid: no truth at the requested size; record changes.
  for (const [i, n] of [12, 16, 20, 30, 36].entries()) for (const phase of [[0, 0], [0.3, -0.2], [-0.25, 0]]) for (const opaque of [false, true]) {
    const s = seed++
    yield { family: 'mismatch' + (opaque ? '-opaque' : ''), id: `mismatch/${n}/${phase}/${opaque}`, nogrid: true, make: () => {
      const input = render(sprite(24, 24, s, { opaque }), { cell: 3.5, phase, sigma: 0.3 }, s)
      return { input, target: [n, n] }
    } }
  }
  // No-grid scenes: no truth lattice. Record whether the fallback fires and whether Faithful changes.
  for (const kind of ['shapes', 'gradient', 'texture', 'waves']) for (let k = 0; k < 4; k++) for (const n of [24, 32, 48, 64]) {
    const s = seed++
    yield { family: 'nogrid-' + kind, id: `${kind}/${k}/${n}`, nogrid: true, make: () => {
      const input = noGrid(kind, s)
      return { input, target: [n, Math.max(4, Math.round(n * input.height / input.width))] }
    } }
  }
}

// ---- run ----
const report = {}, losses = [], metricLosses = [], changes = [], flips = [], twinLosses = []
let index = 0
const timing = [0, 0]
for (const c of cases()) {
  if (index++ % shards !== shard || (onlyFamily && !c.family.startsWith(onlyFamily))) continue
  const { truth, input, target } = c.make()
  const [tw, th] = target ?? [truth.width, truth.height]
  const opts = { targetW: tw, targetH: th, fit: 'stretch' }
  const t0 = performance.now(), before = base.editorCandidates(input, opts)
  const t1 = performance.now(), after = editorCandidates(input, opts)
  timing[0] += t1 - t0; timing[1] += performance.now() - t1
  const aligned = after.analysis.grid.evidence.includes(ALIGNED)
  if (process.argv.includes('--debug') && aligned) {
    const cuts = after.candidates.find((x) => x.id === 'grid').report.grid.cuts, off = (a) => +(a[1] / (a.at(-1) / (a.length - 1)) - 1).toFixed(3)
    console.error(c.id, 'offsets', off(cuts.x), off(cuts.y), before.analysis.grid.class)
  }
  const ids = (r) => r.candidates.map((x) => x.id).join(',')
  for (const style of ['smooth', 'nearest']) { // styles the change must not touch
    const [b, a] = [before, after].map((r) => r.candidates.find((x) => x.id === (r.alias?.[style] ?? style)))
    if (b && a && !Buffer.from(a.image.data).equals(Buffer.from(b.image.data))) changes.push([c.id, style, 'UNEXPECTED'])
  }
  if (ids(before) !== ids(after) || before.recommended !== after.recommended) {
    flips.push([c.id, ids(before), ids(after), before.recommended, after.recommended, before.analysis.grid.class, after.analysis.grid.class])
  }
  for (const style of STYLES) {
    const b = before.candidates.find((x) => x.id === style) ?? before.candidates.find((x) => x.id === before.alias?.[style])
    const a = after.candidates.find((x) => x.id === style) ?? after.candidates.find((x) => x.id === after.alias?.[style])
    const row = report[c.family + '/' + style] ??= { n: 0, aligned: 0, changed: 0, errors: [0, 0], twin: [0, 0], exact: [0, 0], wins: 0, losses: 0 }
    row.n++
    row.aligned += +aligned
    if (!a || !b) continue
    const same = Buffer.from(a.image.data).equals(Buffer.from(b.image.data))
    row.changed += +!same
    if (sheets && !same && style === 'grid') sheet(c.id, [truth, b.image, a.image].filter(Boolean))
    if (c.nogrid) {
      if (!same) changes.push([c.id, style, 'changed'])
      continue
    }
    const counts = [errors(b.image, truth), errors(a.image, truth)]
    // Offsets beyond half a cell have a twin one cell away with the same seams; also score against it.
    const shift = (c.phase ?? [0, 0]).map((v) => (Math.abs(v) > 0.5 ? Math.sign(v) : 0))
    let best = counts
    if (shift[0] || shift[1]) {
      const twin = translate(truth, shift), alt = [errors(b.image, twin), errors(a.image, twin)]
      best = alt.map((n, i) => Math.min(n, counts[i]))
      if (counts[1] > counts[0]) twinLosses.push([c.id, style, ...alt])
    }
    best.forEach((n, i) => { row.twin[i] += n })
    counts.forEach((n, i) => { row.errors[i] += n; row.exact[i] += +(n === 0) })
    if (counts[1] < counts[0]) row.wins++
    if (counts[1] > counts[0]) { row.losses++; losses.push([c.id, style, ...counts]) }
    if (!same) changes.push([c.id, style, ...counts])
    const [sb, sa] = [b, a].map((x) => ({ ...scoreCase(x.image, truth), within12: within12(x.image, truth) }))
    if (worse(sb, sa)) metricLosses.push([c.id, style, sb.emSnap, sa.emSnap])
  }
}
const totals = {}
for (const [key, row] of Object.entries(report)) {
  const style = key.split('/').pop(), t = totals[style] ??= { n: 0, aligned: 0, changed: 0, errors: [0, 0], exact: [0, 0], wins: 0, losses: 0 }
  t.n += row.n; t.aligned += row.aligned; t.changed += row.changed; t.wins += row.wins; t.losses += row.losses
  for (const i of [0, 1]) { t.errors[i] += row.errors[i]; t.exact[i] += row.exact[i] }
}
console.log(JSON.stringify({ base: BASE, shard: `${shard}/${shards}`, timingMs: timing.map(Math.round), totals, report, losses, twinLosses, metricLosses,
  flips, changes: process.argv.includes('--changes') ? changes : changes.length }, null, 1))

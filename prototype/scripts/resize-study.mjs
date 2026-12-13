// Run from prototype/ with Node 24: node scripts/resize-study.mjs [--quick] [--sheets]
// Parallel (at most 8 processes): run --shard=K/N for K = 0..N-1, then --merge=N [--sheets].
// Compares standard resamplers for the Original style (docs/reviews/original-resize.md):
// downscale and upscale error against ground truth, round trips, aliasing, ringing, alpha fringe and speed.
// Local inputs (.local/style-study, .local/fixtures/showcase) are read when present and never copied;
// their numbers are OBSERVED, local-only, not rights-cleared. Output: .local/resize-sheets/.
// This is a research script: it may use Math freely. The engine helper (src/lib/core/resize.ts) may not.
import { readdirSync, existsSync, mkdirSync, writeFileSync, statSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { encode } from 'fast-png'
import { setPriority, constants } from 'node:os'
import { readPng, REPO_ROOT } from '../test/fixtures.js'
import { resizeImage } from '../src/lib/core/resize.ts'

try { setPriority(constants.priority.PRIORITY_BELOW_NORMAL) } catch { /* best effort: AGENTS.md asks for low priority */ }
const args = process.argv.slice(2)
const QUICK = args.includes('--quick'), SHEETS = args.includes('--sheets')
const opt = (k) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3)
const [SHARD, SHARDS] = (opt('shard') ?? '0/1').split('/').map(Number), MERGE = Number(opt('merge') ?? 0)
const mine = (i) => !MERGE && i % SHARDS === SHARD
const LOCAL = process.env.PIXILATE_LOCAL ?? join(REPO_ROOT, '.local')
const OUT = join(LOCAL, 'resize-sheets')
mkdirSync(OUT, { recursive: true })

// ---------- colour ----------
const toLin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const toSrgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)
const LIN = Float64Array.from({ length: 256 }, (_, i) => toLin(i / 255))
function oklab(r, g, b) { // linear rgb -> OKLab
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]
}

// ---------- float images: c = [r,g,b,a] per pixel, colour in sRGB 0..1 straight alpha ----------
const fimg = (w, h) => ({ w, h, c: new Float64Array(w * h * 4) })
function from8(img) {
  const f = fimg(img.width, img.height)
  for (let i = 0; i < f.c.length; i++) f.c[i] = img.data[i] / 255
  return f
}
function to8(f) {
  const data = new Uint8ClampedArray(f.c.length)
  for (let i = 0; i < data.length; i++) data[i] = Math.round(Math.min(1, Math.max(0, f.c[i])) * 255)
  for (let p = 3; p < data.length; p += 4) if (!data[p]) data[p - 1] = data[p - 2] = data[p - 3] = 0
  return { width: f.w, height: f.h, data }
}

// ---------- kernels ----------
const sinc = (x) => (x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x))
const K = {
  triangle: { r: 1, f: (x) => Math.max(0, 1 - Math.abs(x)) },
  catrom: { r: 2, f: (x) => { x = Math.abs(x); return x < 1 ? 1.5 * x ** 3 - 2.5 * x ** 2 + 1 : x < 2 ? -0.5 * x ** 3 + 2.5 * x ** 2 - 4 * x + 2 : 0 } },
  mitchell: { r: 2, f: (x) => { x = Math.abs(x); const B = 1 / 3, C = 1 / 3
    return x < 1 ? ((12 - 9 * B - 6 * C) * x ** 3 + (-18 + 12 * B + 6 * C) * x ** 2 + (6 - 2 * B)) / 6
      : x < 2 ? ((-B - 6 * C) * x ** 3 + (6 * B + 30 * C) * x ** 2 + (-12 * B - 48 * C) * x + (8 * B + 24 * C)) / 6 : 0 } },
  lanczos3: { r: 3, f: (x) => (Math.abs(x) < 3 ? sinc(x) * sinc(x / 3) : 0) },
}

/** Weight table for one axis: for each output index, [start, weights]. */
function weights(L, n, kind, prefilter = true) {
  const s = L / n, rows = []
  for (let i = 0; i < n; i++) {
    if (kind === 'nearest') { rows.push([Math.min(L - 1, Math.floor(i * s)), [1]]); continue }
    if (kind === 'box') {
      const a = i * s, b = (i + 1) * s, j0 = Math.floor(a), j1 = Math.min(L, Math.ceil(b)), w = []
      for (let j = j0; j < j1; j++) w.push(Math.min(b, j + 1) - Math.max(a, j))
      rows.push([j0, norm(w)]); continue
    }
    if (kind === 'corner') { // align-corners bilinear (endpoints map to endpoints), no prefilter
      const c = n === 1 ? (L - 1) / 2 : (i * (L - 1)) / (n - 1), j = Math.min(L - 2, Math.floor(c))
      if (L === 1) { rows.push([0, [1]]); continue }
      rows.push([j, [1 - (c - j), c - j]]); continue
    }
    const k = K[kind], sc = prefilter ? Math.max(1, s) : 1, R = k.r * sc, c = (i + 0.5) * s - 0.5
    const j0 = Math.max(0, Math.ceil(c - R)), j1 = Math.min(L - 1, Math.floor(c + R)), w = []
    for (let j = j0; j <= j1; j++) w.push(k.f((j - c) / sc))
    if (!w.length) { rows.push([Math.min(L - 1, Math.max(0, Math.round(c))), [1]]); continue }
    rows.push([j0, norm(w)])
  }
  return rows
}
function norm(w) { const t = w.reduce((a, b) => a + b, 0); return w.map((v) => v / t) }

/** Separable resample of a float RGBA work buffer (channels already in the working space). */
function resampleWork(src, dw, dh, kx, ky, prefilter) {
  const { w: sw, h: sh } = src, wx = weights(sw, dw, kx, prefilter), wy = weights(sh, dh, ky, prefilter)
  const mid = fimg(dw, sh)
  for (let y = 0; y < sh; y++) for (let x = 0; x < dw; x++) {
    const [j0, w] = wx[x], o = (y * dw + x) * 4
    for (let t = 0; t < w.length; t++) { const q = (y * sw + j0 + t) * 4; for (let k = 0; k < 4; k++) mid.c[o + k] += w[t] * src.c[q + k] }
  }
  const out = fimg(dw, dh)
  for (let y = 0; y < dh; y++) {
    const [j0, w] = wy[y]
    for (let x = 0; x < dw; x++) {
      const o = (y * dw + x) * 4
      for (let t = 0; t < w.length; t++) { const q = ((j0 + t) * dw + x) * 4; for (let k = 0; k < 4; k++) out.c[o + k] += w[t] * mid.c[q + k] }
    }
  }
  return out
}

/** Resize a float sRGB straight-alpha image with a method; returns unclamped float sRGB straight alpha. */
function resize(f, dw, dh, m) {
  // linear: true = linear light; 'reduce' = linear light only when an axis is reduced (else sRGB)
  if (m.linear === 'reduce') m = { ...m, linear: dw < f.w || dh < f.h }
  const work = fimg(f.w, f.h)
  for (let p = 0; p < f.c.length; p += 4) {
    const a = f.c[p + 3], mul = m.premul ? a : 1
    for (let k = 0; k < 3; k++) work.c[p + k] = (m.linear ? toLin(f.c[p + k]) : f.c[p + k]) * mul
    work.c[p + 3] = a
  }
  const down = dw < f.w || dh < f.h
  const kx = dw < f.w ? m.down : m.up, ky = dh < f.h ? m.down : m.up
  void down
  const r = resampleWork(work, dw, dh, kx, ky, m.prefilter !== false)
  for (let p = 0; p < r.c.length; p += 4) {
    const a = r.c[p + 3]
    for (let k = 0; k < 3; k++) {
      let v = r.c[p + k]
      if (m.premul) v = a > 1e-9 ? v / a : 0
      r.c[p + k] = m.linear ? (v <= 0 ? v : toSrgb(v)) : v
    }
  }
  return r
}

const M = (name, down, up, extra = {}) => ({ name, down, up, premul: true, linear: false, ...extra })
const METHODS = [
  M('nearest', 'nearest', 'nearest', { premul: false }),
  M('bilinear, no prefilter', 'triangle', 'triangle', { prefilter: false }),
  M('bilinear, corner-aligned', 'corner', 'corner', { premul: false }),
  M('bilinear (triangle, scaled)', 'triangle', 'triangle'),
  M('area (box both ways)', 'box', 'box'),
  M('area down + bilinear up', 'box', 'triangle'),
  M('Catmull-Rom (scaled)', 'catrom', 'catrom'),
  M('Mitchell (scaled)', 'mitchell', 'mitchell'),
  M('Lanczos3 (scaled)', 'lanczos3', 'lanczos3'),
  M('area/bilinear, straight alpha', 'box', 'triangle', { premul: false }),
  M('area/bilinear, linear light', 'box', 'triangle', { linear: true }),
  M('Lanczos3, linear light', 'lanczos3', 'lanczos3', { linear: true }),
  M('Catmull-Rom, linear light', 'catrom', 'catrom', { linear: true }),
  M('area linear down + bilinear sRGB up', 'box', 'triangle', { linear: 'reduce' }),
  M('area down + Catmull-Rom up', 'box', 'catrom'),
]
const ENGINE = { name: 'engine resizeImage (integer)', engine: true }

function run(m, f, dw, dh) {
  if (!m.engine) return resize(f, dw, dh, m)
  return from8(resizeImage(to8(f), dw, dh))
}

// ---------- error ----------
/** Mean OKLab ΔE of the two images composited (linear light) over black and over white, plus mean |Δalpha|. */
// Both images are compared as the 8-bit pictures a user would save.
function err(A, B) {
  const a8 = to8(A).data, b8 = to8(B).data, n = A.w * A.h
  let e = 0, ea = 0
  for (let p = 0; p < a8.length; p += 4) {
    const aa = a8[p + 3] / 255, ab = b8[p + 3] / 255
    ea += Math.abs(aa - ab)
    if (aa === ab && a8[p] === b8[p] && a8[p + 1] === b8[p + 1] && a8[p + 2] === b8[p + 2]) continue
    for (let bg = 0; bg <= 1; bg++) {
      const la = oklab(aa * LIN[a8[p]] + (1 - aa) * bg, aa * LIN[a8[p + 1]] + (1 - aa) * bg, aa * LIN[a8[p + 2]] + (1 - aa) * bg)
      const lb = oklab(ab * LIN[b8[p]] + (1 - ab) * bg, ab * LIN[b8[p + 1]] + (1 - ab) * bg, ab * LIN[b8[p + 2]] + (1 - ab) * bg)
      e += Math.hypot(la[0] - lb[0], la[1] - lb[1], la[2] - lb[2]) / 2
    }
  }
  return { de: (100 * e) / n, da: (100 * ea) / n }
}
const clamp01 = (v) => Math.min(1, Math.max(0, v))

// ---------- continuous scenes (u, v in [0,1]) -> [r,g,b,a] linear light straight alpha ----------
const FONT = { // 5x7 glyphs, rows top to bottom, 1 = ink
  P: '11110100011000111110100001000010000', I: '11111001000010000100001000010011111', X: '10001100010101000100010101000110001',
  L: '10000100001000010000100001000011111', A: '01110100011000111111100011000110001', T: '11111001000010000100001000010000100', E: '11111100001000011110100001000011111',
}
function textScene(u, v) {
  const word = 'PIXILATE', cols = word.length * 6, rows = 3 * 9
  const gx = Math.floor(u * cols), gy = Math.floor(v * rows), line = Math.floor(gy / 9), ry = gy % 9 - 1, ch = Math.floor(gx / 6), rx = gx % 6
  const ink = ry >= 0 && ry < 7 && rx < 5 && FONT[word[(ch + line) % word.length]][ry * 5 + rx] === '1'
  return ink ? [0.02, 0.02, 0.08, 1] : [0.9, 0.85, 0.7, 1]
}
const lines = (u, v) => { const d = Math.abs(((u * 0.8 + v * 0.3) * 23) % 1 - 0.5); return d < 0.06 ? [0.01, 0.01, 0.01, 1] : [0.95, 0.95, 0.95, 1] }
const ramp = (u, v) => [toLin(u), toLin(0.3 + 0.4 * v), toLin(1 - u), 1]
const blobs = (u, v) => {
  const g = (x, y, s) => Math.exp(-((u - x) ** 2 + (v - y) ** 2) / s)
  return [0.05 + 0.8 * g(0.3, 0.3, 0.05), 0.05 + 0.7 * g(0.7, 0.4, 0.08), 0.05 + 0.9 * g(0.5, 0.75, 0.03), 1]
}
const sprite = (u, v) => {
  const r = Math.hypot(u - 0.5, v - 0.5)
  if (r < 0.28) return Math.abs(u - 0.5) < 0.04 ? [0.9, 0.8, 0.05, 1] : [0.8, 0.05, 0.05, 1]
  if (r > 0.33 && r < 0.38) return [0.05, 0.2, 0.9, 1]
  return [0, 0, 0, 0]
}
const tilted = (u, v) => { const x = u * 0.94 + v * 0.34, y = -u * 0.34 + v * 0.94; return (Math.floor(x * 9) + Math.floor(y * 9)) & 1 ? [0.85, 0.75, 0.3, 1] : [0.1, 0.25, 0.4, 1] }
const SCENES = { text: textScene, lines, ramp, blobs, sprite, tilted }

/** Box-integrated render (physical sensor model): premultiplied linear average of ss x ss samples. */
function render(scene, w, h, ss) {
  const f = fimg(w, h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0, a = 0
    for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) {
      const c = scene((x + (i + 0.5) / ss) / w, (y + (j + 0.5) / ss) / h)
      r += c[0] * c[3]; g += c[1] * c[3]; b += c[2] * c[3]; a += c[3]
    }
    const o = (y * w + x) * 4, n = ss * ss
    f.c[o + 3] = a / n
    if (a > 0) { f.c[o] = toSrgb(r / a); f.c[o + 1] = toSrgb(g / a); f.c[o + 2] = toSrgb(b / a) }
  }
  return quant(f)
}
const quant = (f) => from8(to8(f)) // inputs are 8-bit images

// ---------- probes ----------
function zonePlate(n) { // frequency rises linearly to Nyquist (0.5 cycles/px) at the edge
  const f = fimg(n, n)
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const dx = x - n / 2 + 0.5, dy = y - n / 2 + 0.5, v = 0.5 + 0.5 * Math.cos((Math.PI * (dx * dx + dy * dy)) / n)
    const o = (y * n + x) * 4; f.c[o] = f.c[o + 1] = f.c[o + 2] = v; f.c[o + 3] = 1
  }
  return quant(f)
}
/** Alias energy: std dev (0..255) of the output where the source frequency exceeds the output Nyquist; ideal is flat. */
function alias(out, n, factor) {
  const s = n / out.w, vals = []
  for (let y = 0; y < out.h; y++) for (let x = 0; x < out.w; x++) {
    const r = Math.hypot((x + 0.5) * s - n / 2, (y + 0.5) * s - n / 2), freq = r / n // cycles per source px
    if (freq > 0.5 / factor * 1.15 && freq < 0.5) vals.push(out.c[(y * out.w + x) * 4])
  }
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length
  return 255 * Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length)
}
function checker(n) { const f = fimg(n, n); for (let p = 0; p < n * n; p++) { const v = ((p % n) + Math.floor(p / n)) & 1; f.c[4 * p] = f.c[4 * p + 1] = f.c[4 * p + 2] = v; f.c[4 * p + 3] = 1 } return f }
const sdev = (f) => { const v = []; for (let p = 0; p < f.c.length; p += 4) v.push(f.c[p]); const m = v.reduce((a, b) => a + b, 0) / v.length; return { sd: 255 * Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length), mean: 255 * m } }
function step(n) { const f = fimg(n, n); for (let p = 0; p < n * n; p++) { const v = (p % n) < n / 2 + 0.3 * Math.floor(p / n) % 7 ? 64 / 255 : 192 / 255; f.c[4 * p] = f.c[4 * p + 1] = f.c[4 * p + 2] = v; f.c[4 * p + 3] = 1 } return f }
/** Overshoot beyond [64, 192] in 8-bit units (before clamping). */
const ring = (f) => { let m = 0; for (let p = 0; p < f.c.length; p += 4) m = Math.max(m, 64 - 255 * f.c[p], 255 * f.c[p] - 192); return Math.max(0, m) }
function redDisk(n) { // antialiased red disk on canonical transparent black
  const f = render((u, v) => (Math.hypot(u - 0.5, v - 0.5) < 0.3 ? [toLin(0.85), toLin(0.1), toLin(0.1), 1] : [0, 0, 0, 0]), n, n, 4)
  for (let p = 0; p < f.c.length; p += 4) if (!f.c[p + 3]) f.c[p] = f.c[p + 1] = f.c[p + 2] = 0
  return f
}
/** Alpha-weighted mean OKLab ΔE (x100) of visible pixels against the disk's red: colour bleeding from transparency. */
function fringe(f) {
  const ref = oklab(toLin(0.85), toLin(0.1), toLin(0.1)); let e = 0, wsum = 0
  for (let p = 0; p < f.c.length; p += 4) {
    const a = clamp01(f.c[p + 3]); if (a < 1 / 255) continue
    const l = oklab(...[0, 1, 2].map((k) => toLin(clamp01(f.c[p + k])))); e += a * Math.hypot(l[0] - ref[0], l[1] - ref[1], l[2] - ref[2]); wsum += a
  }
  return (100 * e) / wsum
}

// ---------- real images ----------
function collect() {
  const list = []
  const add = (path, family) => { try { const img = readPng(path); if (img.width >= 16 && img.height >= 16) list.push({ path, family, img }) } catch { /* skip */ } }
  const samples = join(REPO_ROOT, 'app/public/samples')
  for (const f of readdirSync(samples)) if (f.endsWith('.png') && !f.includes('thumb')) add(join(samples, f), 'samples')
  const study = join(LOCAL, 'style-study')
  if (existsSync(study)) for (const f of readdirSync(study).filter((f) => f.endsWith('.png')).slice(0, QUICK ? 6 : 30)) add(join(study, f), 'gallery (local)')
  const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (f.endsWith('.png')) add(p, 'showcase (local)') } }
  const show = join(LOCAL, 'fixtures/showcase')
  if (existsSync(show)) walk(show)
  return list
}
/** Cap a large image to at most `max` px on its long side with a linear area reduction (the study's input budget). */
function cap(f, max) {
  const L = Math.max(f.w, f.h); if (L <= max) return f
  const w = Math.max(1, Math.round((f.w * max) / L)), h = Math.max(1, Math.round((f.h * max) / L))
  return quant(resize(f, w, h, M('cap', 'box', 'box', { linear: true })))
}

// ---------- main ----------
const ALL = [...METHODS, ENGINE]
const DOWN = QUICK ? [2, 4, 8] : [1.5, 2, 3, 4, 6, 8, 12, 16], UP = QUICK ? [2, 8] : [1.5, 2, 4, 8, 16]
const table = Object.fromEntries(ALL.map((m) => [m.name, {}]))
const addv = (m, key, v) => { (table[m.name][key] ??= []).push(v) }
const t0 = Date.now()

// A. Synthetic ground truth. Downscale: 1024 px source vs direct box-integrated render at the target.
// Upscale: small box-integrated render upscaled vs direct render at the large size.
const SRC = QUICK ? 512 : 768
for (const [i, [name, scene]] of Object.entries(SCENES).entries()) {
  if (!mine(i)) continue
  const src = render(scene, SRC, SRC, 3)
  for (const f of DOWN) {
    const n = Math.round(SRC / f), truth = render(scene, n, n, 8)
    for (const m of ALL) { const e = err(run(m, src, n, n), truth); addv(m, 'down', e.de); addv(m, `down×${f}`, e.de) }
  }
  for (const f of UP) {
    const big = SRC, small = Math.round(big / f), lo = render(scene, small, small, 8), truth = render(scene, big, big, 2)
    for (const m of ALL) { const e = err(run(m, lo, big, big), truth); addv(m, 'up', e.de); addv(m, `up×${f}`, e.de) }
  }
  console.error(`scene ${name} ${((Date.now() - t0) / 1000).toFixed(0)} s`)
}

// B. Real images: round trips (down then up, up then down, same method) and upscale vs the source after a
// linear area reduction (simulated low-resolution capture).
const reals = collect(), done = []
for (const [i, { img, family }] of reals.entries()) {
  if (!mine(i + Object.keys(SCENES).length)) continue
  done.push(family)
  const f = cap(from8(img), QUICK ? 256 : 384)
  for (const k of DOWN.filter((k) => Math.min(f.w, f.h) / k >= 8)) {
    const w = Math.max(1, Math.round(f.w / k)), h = Math.max(1, Math.round(f.h / k))
    const capture = quant(resize(f, w, h, M('capture', 'box', 'box', { linear: true })))
    const ref = resize(f, w, h, M('reference', 'lanczos3', 'lanczos3', { linear: true })) // libvips-style high-quality reference
    for (const m of ALL) {
      const d = quant(run(m, f, w, h)), back = run(m, d, f.w, f.h)
      addv(m, 'roundtrip', err(back, f).de); addv(m, `rt ${family}`, err(back, f).de)
      addv(m, 'up-real', err(run(m, capture, f.w, f.h), f).de)
      addv(m, 'down-ref', err(d, ref).de)
    }
  }
  for (const k of [2, 4]) {
    if (f.w * k > 2048 || f.h * k > 2048) continue
    for (const m of ALL) { const u = quant(run(m, f, f.w * k, f.h * k)); addv(m, 'up-down', err(run(m, u, f.w, f.h), f).de) }
  }
}
console.error(`real images: ${done.length} ${((Date.now() - t0) / 1000).toFixed(0)} s`)
if (SHARDS > 1) {
  writeFileSync(join(OUT, `partial-${SHARD}.json`), JSON.stringify({ table, done }))
  process.exit(0)
}
for (let k = 0; k < MERGE; k++) {
  const part = JSON.parse(readFileSync(join(OUT, `partial-${k}.json`), 'utf8'))
  done.push(...part.done)
  for (const [m, keys] of Object.entries(part.table)) for (const [key, v] of Object.entries(keys)) (table[m][key] ??= []).push(...v)
}

// C. Probes.
const zp = zonePlate(QUICK ? 512 : 1024), ck = checker(240), st = step(96), disk = redDisk(256)
for (const m of ALL) {
  for (const f of [2, 4, 8, 16]) addv(m, 'alias zone', alias(run(m, zp, Math.round(zp.w / f), Math.round(zp.w / f)), zp.w, f))
  for (const f of [1.5, 2.5, 3.3, 4, 7.3]) { const s = sdev(run(m, ck, Math.round(240 / f), Math.round(240 / f))); addv(m, 'alias checker', s.sd); addv(m, 'checker mean', s.mean) }
  for (const f of [0.25, 0.5]) addv(m, 'ringing up', ring(run(m, st, Math.round(96 / f), Math.round(96 / f))))
  for (const f of [2, 3.5]) addv(m, 'ringing down', ring(run(m, st, Math.round(96 / f), Math.round(96 / f))))
  for (const f of [0.25, 2, 5]) addv(m, 'fringe', fringe(run(m, disk, Math.round(256 / f), Math.round(256 / f))))
}

// D. Speed: 2048 -> 64 and 64 -> 1024 on RGBA bytes (engine helper only; the float study code is not optimised).
const big = to8(render(blobs, 2048, 2048, 1)), small = to8(render(blobs, 64, 64, 2))
const time = (fn) => { fn(); const t = performance.now(); for (let i = 0; i < 5; i++) fn(); return (performance.now() - t) / 5 }
const speed = { down: time(() => resizeImage(big, 64, 64)), up: time(() => resizeImage(small, 1024, 1024)) }

const mean = (a) => (a?.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN)
const max = (a) => (a?.length ? Math.max(...a) : NaN)
const cols = ['down', 'up', 'down-ref', 'roundtrip', 'up-real', 'up-down', 'alias zone', 'alias checker', 'ringing up', 'ringing down', 'fringe']
const rows = ALL.map((m) => ({ name: m.name, ...Object.fromEntries(Object.keys(table[m.name]).map((k) => [k, k.startsWith('ringing') ? max(table[m.name][k]) : mean(table[m.name][k])])) }))
const fmt = (v) => (Number.isFinite(v) ? v.toFixed(2) : '–')
const summary = [`| method | ${cols.join(' | ')} |`, `|---|${cols.map(() => '---:').join('|')}|`, ...rows.map((r) => `| ${r.name} | ${cols.map((c) => fmt(r[c])).join(' | ')} |`)]
const perFactor = [`| method | ${DOWN.map((f) => `down×${f}`).join(' | ')} | ${UP.map((f) => `up×${f}`).join(' | ')} |`, `|---|${[...DOWN, ...UP].map(() => '---:').join('|')}|`,
  ...rows.map((r) => `| ${r.name} | ${[...DOWN.map((f) => r[`down×${f}`]), ...UP.map((f) => r[`up×${f}`])].map(fmt).join(' | ')} |`)]
const families = [...new Set(done)]
const perFamily = [`| method | ${families.map((f) => `round trip, ${f}`).join(' | ')} | checker mean (ideal 128 sRGB / 188 linear) |`, `|---|${families.map(() => '---:').join('|')}|---:|`,
  ...rows.map((r) => `| ${r.name} | ${families.map((f) => fmt(r[`rt ${f}`])).join(' | ')} | ${fmt(r['checker mean'])} |`)]
const report = [
  `Resize study ${new Date().toISOString().slice(0, 10)}${QUICK ? ' (quick)' : ''}: ${Object.keys(SCENES).length} synthetic scenes, ${done.length} images (${families.map((f) => `${done.filter((r) => r === f).length} ${f}`).join(', ')}).`,
  'ΔE = mean OKLab distance x100 over black and white backdrops (lower is better). alias = output std dev (0..255) where the ideal is flat. ringing = worst overshoot beyond a 64/192 step (0..255). fringe = alpha-weighted ΔE of a red disk on transparency.',
  '', ...summary, '', ...perFactor, '', ...perFamily, '',
  `Engine helper speed: 2048² → 64² ${speed.down.toFixed(1)} ms, 64² → 1024² ${speed.up.toFixed(1)} ms (Node ${process.version}, this machine).`,
]
writeFileSync(join(OUT, 'results.md'), report.join('\n') + '\n')
writeFileSync(join(OUT, 'results.json'), JSON.stringify({ rows, speed, images: done.length }, null, 1))
console.log(report.join('\n'))

// ---------- contact sheets: each method's output, nearest-enlarged, one row per method ----------
if (SHEETS) {
  const pick = [['text', render(textScene, 768, 768, 3), 96], ['lines', render(lines, 768, 768, 3), 128], ['sprite', render(sprite, 512, 512, 3), 48],
    ['zone', zp, 128], ['checker', ck, 70]]
  if (reals[0]) pick.push(['sample', cap(from8(reals[0].img), 512), 64])
  const gallery = reals.find((r) => r.family.startsWith('gallery'))
  if (gallery) pick.push(['gallery', cap(from8(gallery.img), 768), 64])
  const tiny = render(sprite, 24, 24, 8)
  for (const [name, f, n] of [...pick, ['sprite-up', tiny, 192]]) {
    const h = Math.max(1, Math.round((n * f.h) / f.w)), z = Math.max(1, Math.floor(256 / Math.max(n, h)))
    const outs = ALL.map((m) => to8(run(m, f, n, h))), W = n * z, H = h * z, pad = 4
    const sheet = { width: (W + pad) * 4, height: (H + pad) * Math.ceil(outs.length / 4), data: null }
    sheet.data = new Uint8ClampedArray(sheet.width * sheet.height * 4).fill(255)
    outs.forEach((o, k) => {
      const ox = (k % 4) * (W + pad), oy = Math.floor(k / 4) * (H + pad)
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const s = ((Math.floor(y / z) * n) + Math.floor(x / z)) * 4, d = ((oy + y) * sheet.width + ox + x) * 4
        const a = o.data[s + 3] / 255, bg = ((x >> 3) + (y >> 3)) & 1 ? 200 : 255 // checker shows transparency
        for (let c = 0; c < 3; c++) sheet.data[d + c] = Math.round(o.data[s + c] * a + bg * (1 - a))
        sheet.data[d + 3] = 255
      }
    })
    writeFileSync(join(OUT, `${name}.png`), encode({ width: sheet.width, height: sheet.height, data: sheet.data, channels: 4 }))
  }
  writeFileSync(join(OUT, 'legend.txt'), ALL.map((m, k) => `${k + 1}. row ${Math.floor(k / 4) + 1}, column ${(k % 4) + 1}: ${m.name}`).join('\n') + '\n')
}

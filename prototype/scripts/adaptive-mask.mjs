// Research only. Compare target masks with the sampled source after fitting a
// common translation to its edges. Never give the selector the reference mask.
import assert from 'node:assert/strict'
import { editorCandidates } from '../src/lib/core/pipeline.ts'
import { adaptive } from './adaptive-kernels.mjs'
import { cases, render, labels } from './letter-probe.mjs'

const validation = process.argv.includes('--validation')
const holdout = validation || process.argv.includes('--holdout')
function phase(src, n, stride, step, scale) {
  let x = 0,
    y = 0,
    mass = 0
  for (let i = 1; i < n; i++) {
    let energy = 0
    for (let j = 0; j < src.length / n; j++) {
      const p = i * stride + j * step
      energy += (src[p] - src[p - stride]) ** 2
    }
    const angle = (2 * Math.PI * i) / scale
    x += energy * Math.cos(angle)
    y += energy * Math.sin(angle)
    mass += energy
  }
  const strength = mass ? Math.hypot(x, y) / mass : 0
  return [strength > 0.15 ? Math.atan2(y, x) / (2 * Math.PI) : 0, strength]
}

function select(src, w, h, masks) {
  const scale = Math.sqrt(src.length / (w * h)),
    W = w * scale,
    H = h * scale
  assert(Number.isInteger(scale) && scale > 0)
  const [dx, sx] = phase(src, W, 1, W, scale),
    [dy, sy] = phase(src, H, W, 1, scale)
  const sum = new Float64Array(w * h),
    weight = new Float64Array(w * h)
  for (let i = 0; i < src.length; i++) {
    const x = ((i % W) + 0.5) / scale - dx,
      y = (Math.floor(i / W) + 0.5) / scale - dy
    if (x < 0 || x >= w || y < 0 || y >= h) continue
    const p = Math.floor(y) * w + Math.floor(x)
    sum[p] += src[i]
    weight[p]++
  }
  // Compare each complete candidate with a translated, box-integrated source.
  // Include a cheap alternative to the adaptive solver to test its marginal value.
  const aligned = Uint8Array.from(sum, (v, i) => +(2 * v > weight[i]))
  const confident = Math.min(sx, sy) > 0.4 && Math.max(Math.abs(dx), Math.abs(dy)) < 0.45
  masks.gated = confident ? aligned : masks.recommended
  masks.strict = confident && Math.max(Math.abs(dx), Math.abs(dy)) < 0.34 ? aligned : masks.recommended
  masks.aligned = aligned
  if (holdout) return
  // Aligned already minimizes this loss pixel by pixel. Use it only as a
  // comparator against external truth, never in the candidate selection.
  const loss = (m) => m.reduce((s, v, i) => s + (v ? weight[i] - sum[i] : sum[i]), 0)
  const choose = (names) => names.reduce((a, b) => (loss(masks[b]) < loss(masks[a]) ? b : a))
  const current = choose(['smooth', 'clean', 'grid', 'nearest'])
  const withKernel = choose([current, 'kernel'])
  masks.bestExisting = masks[current]
  masks.withKernel = masks[withKernel]
}

const stats = {},
  totals = {}
function trial(group, img, truth, w, h) {
  assert.equal(img.width * h, img.height * w)
  const src = Float64Array.from({ length: img.width * img.height }, (_, i) => img.data[4 * i + 3] / 255)
  const white = { ...img, data: img.data.slice() }
  for (let i = 0; i < src.length; i++) {
    white.data.fill(Math.round(255 * (1 - src[i])), 4 * i, 4 * i + 3)
    white.data[4 * i + 3] = 255
  }
  const out = editorCandidates(img, { targetW: w, targetH: h, fit: 'stretch' })
  const masks = {}
  for (const c of out.candidates) masks[c.id] = Uint8Array.from(truth, (_, p) => +(c.image.data[p * 4 + 3] >= 128))
  masks.recommended = masks[out.recommended]
  if (!holdout) {
    const a = adaptive(white, w, h)
    masks.kernel = Uint8Array.from(truth, (_, p) => +(a.data[p * 4] < 128))
  }
  select(src, w, h, masks)
  const errors = {}
  const components = (m) => labels(m, w, h).count
  for (const [name, m] of Object.entries(masks)) {
    assert.equal(m.length, w * h)
    const row = ((stats[group] ??= {})[name] ??= { errors: 0, exact: 0, wrongComponents: 0, blank: 0 })
    const e = (errors[name] = m.reduce((s, v, i) => s + (v !== truth[i]), 0))
    row.errors += e
    row.exact += +(e === 0)
    row.wrongComponents += +(components(m) !== components(truth))
    row.blank += +(!m.some(Boolean) && truth.some(Boolean))
  }
  const t = (totals[group] ??= { n: 0, rawWins: 0, help: 0, harm: 0, alignedWins: 0, alignedLosses: 0 })
  t.n++
  t.gateHelp = (t.gateHelp ?? 0) + (errors.gated < errors.recommended)
  t.gateHarm = (t.gateHarm ?? 0) + (errors.gated > errors.recommended)
  t.strictHelp = (t.strictHelp ?? 0) + (errors.strict < errors.recommended)
  t.strictHarm = (t.strictHarm ?? 0) + (errors.strict > errors.recommended)
  t.alignedWins += +(errors.aligned < errors.recommended)
  t.alignedLosses += +(errors.aligned > errors.recommended)
  if (holdout) return
  t.rawWins += +(errors.kernel < Math.min(errors.clean, errors.grid, errors.smooth, errors.nearest))
  t.help += +(errors.withKernel < errors.bestExisting)
  t.harm += +(errors.withKernel > errors.bestExisting)
}

const variants = [
  [3, 0, [0, 0]],
  [4, 0.26, [0.27, -0.31]],
  [5, 0.37, [-0.38, 0.22]],
  [6, 0.18, [0.15, 0.35]],
]
if (holdout)
  variants.splice(
    0,
    variants.length,
    [3, 0.19, [0.32, 0.16]],
    [4, 0.33, [-0.19, -0.37]],
    [5, 0.28, [0.12, -0.25]],
    [4, 0.48, [0.22, 0.31]],
    [3, 0.23, [0.58, -0.21]],
  )
if (validation)
  variants.splice(
    0,
    variants.length,
    [4, 0.14, [-0.26, 0.28]],
    [6, 0.21, [0.25, -0.21]],
    [5, 0.32, [0.39, -0.34]],
    [3, 0.42, [0.04, 0.16]],
    [5, 0.16, [0.75, 0.11]],
  )
for (const [s, blur, phase] of variants) {
  const scale = s
  if (holdout) {
    let state = validation ? 3709 : 911
    const rand = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296
    for (let seed = 0; seed < 64; seed++) {
      const w = 11 + (seed % 7),
        h = 10 + (seed % 5)
      const truth = Uint8Array.from({ length: w * h }, (_, i) => {
        const x = i % w,
          y = Math.floor(i / w)
        return +(x >= 2 && y >= 2 && x < w - 2 && y < h - 2 && rand() < 0.1 + (seed % 8) / 10)
      })
      if (!truth.some(Boolean)) truth[2 * w + 2] = 1
      const rows = Array.from({ length: h }, (_, y) =>
        Array.from(truth.slice(y * w, y * w + w), (v) => (v ? 'X' : '.')).join(''),
      )
      const img = render({ w, h, rows }, { scale, sigma: blur * s, phase })
      for (let i = 3; i < img.data.length; i += 4)
        if (img.data[i] > 0) img.data[i] += Math.round((rand() - 0.5) * 14)
      trial(phase[0] > 0.5 ? 'ambiguous' : blur > 0.4 ? 'heavy' : 'shifted', img, truth, w, h)
    }
  }
  if (!holdout)
    for (const c of cases) {
      const truth = Uint8Array.from(c.rows.join(''), (v) => +(v === 'X'))
      trial(blur ? 'letters' : 'exact', render(c, { scale, sigma: blur * s, phase }), truth, c.w, c.h)
    }
  for (let seed = validation ? 61 : holdout ? 19 : 1; seed <= (validation ? 102 : holdout ? 60 : 18); seed++) {
    const w = 15,
      h = 15,
      cx = 7.5 + ((seed % 3) - 1) * 0.23,
      cy = 7.5 + ((seed % 4) - 2) * 0.15
    const radius = 4 + (seed % 7) * 0.29
    const shape = (x, y) => {
      x -= cx
      y -= cy
      const d = seed % 2 ? Math.hypot(x, y) : Math.abs(x) * 0.83 + Math.abs(y)
      return (
        d <= radius && (seed % 3 === 0 || d >= radius - 1.35) && !(seed % 4 === 1 && x > 0 && Math.abs(y) < 0.7)
      )
    }
    const truth = Uint8Array.from({ length: w * h }, (_, i) => +shape((i % w) + 0.5, Math.floor(i / w) + 0.5))
    const data = new Uint8ClampedArray(w * h * s * s * 4)
    for (let i = 0; i < data.length / 4; i++) {
      let count = 0
      for (let u = 0; u < 4; u++)
        for (let v = 0; v < 4; v++)
          count += +shape(((i % (w * s)) + (u + 0.5) / 4) / s, (Math.floor(i / (w * s)) + (v + 0.5) / 4) / s)
      data[4 * i + 3] = Math.round((count * 255) / 16)
    }
    trial('curves', { width: w * s, height: h * s, data }, truth, w, h)
    if (holdout) continue
    const rows = Array.from({ length: h }, (_, y) =>
      Array.from(truth.slice(y * w, y * w + w), (v) => (v ? 'X' : '.')).join(''),
    )
    trial(blur ? 'icons' : 'exact', render({ w, h, rows }, { scale, sigma: blur * s, phase }), truth, w, h)
  }
}
if (!holdout) {
  for (const row of Object.values(stats.exact)) assert.equal(row.errors, 0)
  assert.equal(stats.icons.aligned.errors + stats.letters.aligned.errors, 0)
}
console.log(JSON.stringify({ stats, totals }, null, 2))

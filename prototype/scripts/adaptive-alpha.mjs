// From prototype/: node scripts/adaptive-alpha.mjs
// Research probe for single-colour transparent lettering at 4 source pixels per target cell.
// Kopf, Shamir and Peers (2013), §4.1: https://johanneskopf.de/publications/downscaling/
import assert from 'node:assert/strict'
import { cases, variants, render, smooth, score, labels, ink } from './letter-probe.mjs'
import { constants, getPriority, setPriority } from 'node:os'

assert.equal(process.version, 'v24.22.1')
setPriority(0, constants.priority.PRIORITY_BELOW_NORMAL)
assert(getPriority(0) >= constants.priority.PRIORITY_BELOW_NORMAL)

function alignAlpha(img, w, h, control) {
  const mask = control.slice()
  if (img.width !== w * 4 || img.height !== h * 4) return mask
  const { data, width, height } = img
  const alpha = (x, y) => x >= 0 && x < width && y >= 0 && y < height ? data[4 * (y * width + x) + 3] : 0
  const offset = (moment, mass) => Math.abs(moment) * 2 >= mass ? Math.sign(moment) : 0

  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y * w + x
    if (control[p]) continue
    const left = x * 4, top = y * 4
    let opaque = 0, mass = 0, mx = 0, my = 0
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
      const a = alpha(left + i, top + j)
      opaque += a >= 128
      mass += a
      mx += a * (i - 1.5)
      my += a * (j - 1.5)
    }
    // Borderline cells already own 6 or 7 of Smooth's required 8 opaque samples.
    // Move their box toward the local alpha centroid by at most a quarter cell.
    if (opaque < 6 || opaque >= 8) continue
    const dx = offset(mx, mass), dy = offset(my, mass)
    if (!dx && !dy) continue
    let aligned = 0
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
      aligned += alpha(left + dx + i, top + dy + j) >= 128
    }
    if (aligned >= 8) mask[p] = 1
  }
  return mask
}

// Count truth components intersecting multiple disconnected output components.
// Like the original probe's false joins, this uses overlap at the authored coordinates.
function splits(c, mask) {
  const truth = Uint8Array.from(c.rows.join(''), (v) => v === 'X')
  const t = labels(truth, c.w, c.h), o = labels(mask, c.w, c.h)
  const touched = Array.from({ length: t.count }, () => new Set())
  for (let p = 0; p < mask.length; p++) {
    if (truth[p] && mask[p]) touched[t.label[p]].add(o.label[p])
  }
  return touched.filter((set) => set.size > 1).length
}

const trials = [
  ...variants,
  { name: 'negative phase', scale: 4, sigma: 1, phase: [-0.41, -0.29] },
  { name: 'mixed phase', scale: 4, sigma: 0.65, phase: [0.48, -0.46] },
]
const rows = []
const changedCases = []
let elapsed = 0
for (const variant of trials) {
  const summarize = () => ({ errors: 0, splits: 0, joins: 0, counters: 0, exact: 0 })
  const before = summarize(), after = summarize()
  let better = 0, worse = 0, recovered = 0, extra = 0
  for (const c of cases) {
    const img = render(c, variant)
    const control = smooth(img, c.w, c.h).mask
    const start = performance.now()
    const candidate = alignAlpha(img, c.w, c.h, control)
    elapsed += performance.now() - start
    assert.deepEqual(candidate, alignAlpha(img, c.w, c.h, control), 'nondeterministic mask')
    const count = (mask, total) => {
      const s = score(c, mask, c.w, c.h)
      const errors = mask.reduce((sum, v, p) => sum + (Boolean(v) !== ink(c.rows, p % c.w, Math.floor(p / c.w))), 0)
      total.errors += errors
      total.splits += splits(c, mask)
      total.joins += s.mergedPairs
      total.counters += s.holes - s.holesOpen
      total.exact += s.exact
      return { errors, joins: s.mergedPairs }
    }
    const b = count(control, before), a = count(candidate, after)
    better += a.errors < b.errors
    worse += a.errors > b.errors
    if (a.errors !== b.errors || a.joins !== b.joins) {
      changedCases.push({ variant: variant.name, case: c.name,
        errors: `${b.errors} → ${a.errors}`, 'false joins': `${b.joins} → ${a.joins}` })
    }
    for (let p = 0; p < control.length; p++) {
      if (control[p] === candidate[p]) continue
      if (ink(c.rows, p % c.w, Math.floor(p / c.w))) recovered++
      else extra++
    }
  }
  if (variant.control) {
    assert.equal(before.exact, cases.length, `${variant.name} Smooth truth`)
    assert.equal(after.exact, cases.length, `${variant.name} candidate truth`)
  }
  const pair = (key) => `${before[key]} → ${after[key]}`
  rows.push({ variant: variant.name, errors: pair('errors'), splits: pair('splits'),
    'false joins': pair('joins'), 'filled counters': pair('counters'),
    exact: pair('exact'), better, worse, recovered, extra })
}
console.log(`OBSERVED | Node ${process.version}, priority ${getPriority(0)} | ${cases.length} glyphs × ${trials.length} variants | Smooth → aligned alpha`)
console.table(rows)
console.table(changedCases)
console.log(`Alignment kernel totaled ${elapsed.toFixed(2)} ms across ${cases.length * trials.length} tiny masks (single process).`)

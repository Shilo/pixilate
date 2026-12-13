// Run with Node 24 from prototype/. Exercise the helper separately from routing.
// The original benchmark also includes Faithful inputs as controls. Only the
// exact, unquantized Clean path calls repair in production.
import assert from 'node:assert/strict'
import { proceduralSprites, readPng } from '../test/fixtures.js'
import { buildPalette } from '../src/lib/core/palette.ts'
import { areaCells, reduceToTarget } from '../src/lib/core/resample.ts'
import { repair } from '../src/lib/core/stroke.ts'

const palette = Float32Array.of(1, 0, 0, 0, 0, 0)
const rgb = Uint8Array.of(255, 255, 255, 0, 0, 0)
function line(n, w, phase, slope, thickness, gap, axis, waist) {
  const index = new Int16Array(w * w)
  const mid = Math.floor(n / 2), start = Math.floor(mid * w / n)
  for (let y = 0; y < w; y++) {
    if (y >= start && y < start + gap) continue
    const inset = waist && (y < start || y >= Math.ceil((mid + 1) * w / n)) ? Math.floor(w / n / 2) : 0
    const x = Math.floor(3 * w / n) + phase + Math.floor(y * slope / 4)
    for (let u = x - inset; u < x + thickness + inset; u++) index[axis ? u * w + y : y * w + u] = 1
  }
  return { w, h: w, index, palette, rgb }
}

// Count an end-to-end path only if consecutive cross-sections touch within one pixel.
function connected(index, n, axis) {
  let prior = new Set()
  for (let y = 0; y < n; y++) {
    const row = new Set()
    for (let x = 0; x < n; x++) {
      if (index[axis ? x * n + y : y * n + x] !== 1) continue
      if (!y || prior.has(x) || prior.has(x - 1) || prior.has(x + 1)) row.add(x)
    }
    if (!row.size) return false
    prior = row
  }
  return true
}

const cleanStats = { broken: 0, repaired: 0, gaps: 0, closed: 0 }
for (const suite of ['original', 'fractional', 'waist', 'holdout', 'even']) {
  const original = suite === 'original', waist = suite === 'waist'
  const n = original ? 16 : suite === 'holdout' ? 19 : suite === 'even' ? 18 : 17
  const widths = original ? [48, 64, 80] : suite === 'holdout' ? [47, 71, 99, 121, 161] : [43, 59, 77, 103, 139, 205]
  const stats = { changedGapCases: 0, lines: 0, broken: 0, repaired: 0, gaps: 0, alreadyClosed: 0, newClosures: 0, localClosures: 0, changed: 0, newBlocks: 0, reflectionMismatch: 0 }
  for (const w of widths) for (let phase = 0; phase < Math.floor(w / n); phase++)
  for (const slope of waist ? [0] : [0, 1, 2]) for (const thickness of [1, 2])
  for (const axis of original ? [false] : [false, true]) for (const gap of [0, 1, 2])
  for (const clean of original ? [false] : [false, true]) {
    const source = line(n, w, phase, slope, thickness, gap, axis, waist)
    const output = reduceToTarget(source, n, n, { clean })
    const after = repair(source, output)
    assert.deepEqual(after, repair(source, output))
    const beforePath = connected(output.index, n, axis), afterPath = connected(after, n, axis)
    for (const axis of [0, 1]) {
      const flip = a => ({ ...a, index: a.index.map((_, i) => a.index[axis
        ? i + (a.h - 1 - 2 * Math.floor(i / a.w)) * a.w : i + a.w - 1 - 2 * (i % a.w)]) })
      const reflected = flip({ ...output, index: after }).index
      const mirrored = repair(flip(source), flip(output))
      if (!mirrored.every((v, i) => v === reflected[i])) stats.reflectionMismatch++
    }
    if (!after.every((v, i) => v === output.index[i])) {
      stats.changed++
      if (gap) stats.changedGapCases++
      for (let i = n + 1; i < n * n; i++) {
        if (i % n === 0) continue
        const cells = [i, i - 1, i - n, i - n - 1]
        if (cells.every(p => after[p] === 1) && cells.some(p => output.index[p] !== 1)) stats.newBlocks++
      }
    }
    if (clean) {
      if (gap) {
        cleanStats.gaps++
        if (!beforePath && afterPath) cleanStats.closed++
      } else if (!beforePath) {
        cleanStats.broken++
        if (afterPath) cleanStats.repaired++
      }
    }
    if (gap) {
      stats.gaps++
      const mid = Math.floor(n / 2)
      const local = a => a.some((v, i) => v === 1 && (axis ? i % n : Math.floor(i / n)) === mid)
      if (!local(output.index) && local(after)) stats.localClosures++
      if (beforePath) stats.alreadyClosed++
      else if (afterPath) stats.newClosures++
    } else {
      stats.lines++
      if (!beforePath) stats.broken++
      if (!beforePath && afterPath) stats.repaired++
      assert(!beforePath || afterPath)
    }
  }
  console.log(suite, stats)
  for (const metric of ['newClosures', 'localClosures', 'newBlocks', 'reflectionMismatch']) assert.equal(stats[metric], 0, metric)
}

console.log('Clean subset', cleanStats)
assert(cleanStats.repaired > 0)

// Check actual sprites independently of the line generator. An unchanged
// output is evidence of limited reach, not proof of improved image quality.
for (const sprites of [
  [1, 7, 29, 101, 7919, 30011].flatMap(seed => proceduralSprites(seed)),
  ['cat', 'island', 'potion', 'lighthouse'].map(id => ({ img: readPng('../app/public/samples/' + id + '-thumb.png') })),
]) {
  let total = 0, changed = 0
  for (const { img } of sprites) {
    const source = buildPalette(areaCells(img, img.width, img.height), { exact: true })
    for (const scale of [1.5, 2, 2.5, 3, 4, 5, 6, 8]) for (const clean of [false, true]) {
      const output = reduceToTarget(source, Math.round(source.w / scale), Math.round(source.h / scale), { clean })
      const after = repair(source, output)
      if (after.some((v, i) => v !== output.index[i])) changed++
      total++
    }
  }
  console.log('sprites', { total, changed })
}

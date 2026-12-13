import { convert, editorCandidates } from '../src/lib/core/pipeline.ts'
import os from 'node:os'
import { proceduralSprites, showcaseSprites, committedCases, showcaseCases, SHOWCASE_PICKS } from '../test/fixtures.js'
import { degrade, PRESETS } from '../test/synth.js'
import { runCase, runScene, scoreCase } from '../test/metrics.js'
import { srgbToOklab } from '../src/lib/core/color.ts'
import { cases, render } from './letter-probe.mjs'
import { loadEngine, previous } from './historical-engine.mjs'

try { os.setPriority(0, os.constants.priority.PRIORITY_BELOW_NORMAL) } catch {}
const baseline = await loadEngine('719a31f')
const report = {}
const metricLosses = []
const changedCases = []
const holdout = process.argv.includes('--holdout')
const ratchets = process.argv.includes('--ratchets')
const styles = ['grid', 'clean']
const engines = [previous.editorCandidates, baseline.editorCandidates, editorCandidates]

function errors(out, truth) {
  let count = 0
  const labs = new Float64Array(6)
  for (let i = 0; i < truth.data.length; i += 4) {
    const a = out.data[i + 3] >= 128, b = truth.data[i + 3] >= 128
    if (a !== b) count++
    else if (a) {
      srgbToOklab(out.data[i], out.data[i + 1], out.data[i + 2], labs, 0)
      srgbToOklab(truth.data[i], truth.data[i + 1], truth.data[i + 2], labs, 3)
      if ((labs[0] - labs[3]) ** 2 + (labs[1] - labs[4]) ** 2 + (labs[2] - labs[5]) ** 2 > 0.06 ** 2) count++
    }
  }
  return count
}

function worse(before, after) {
  return before.emSnap - after.emSnap > 0.03 &&
    (after.deMean > before.deMean || after.within12 < before.within12 || after.g8Recall < before.g8Recall)
}

function within12(out, truth) {
  let same = 0
  for (let i = 0; i < truth.data.length; i += 4) {
    const opaque = truth.data[i + 3] >= 128
    if (opaque !== (out.data[i + 3] >= 128)) continue
    if (!opaque || [0, 1, 2].every((c) => Math.abs(out.data[i + c] - truth.data[i + c]) <= 12)) same++
  }
  return same / (truth.width * truth.height)
}

// Red-orange ink on an opaque turquoise surface leaves alpha constant.
function opaqueInk(img) {
  const data = img.data.slice()
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3] / 255
    data.set([20 + 215 * alpha, 210 - 180 * alpha, 120 - 55 * alpha, 255], i)
  }
  return { ...img, data }
}

function trial(group, id, input, truth) {
  const opts = { targetW: truth.width, targetH: truth.height, fit: 'stretch' }
  const versions = engines.map((run) => run(input, opts).candidates)
  for (const style of styles) {
    const out = versions.map((candidates) => candidates.find((candidate) => candidate.id === style))
    const counts = out.map((o) => errors(o.image, truth))
    const row = report[group + '/' + style] ??= { n: 0, errors: [0, 0, 0], exact: [0, 0, 0], wins: 0, losses: [] }
    row.n++
    counts.forEach((n, i) => { row.errors[i] += n; row.exact[i] += +(n === 0) })
    row.wins += +(counts[2] < counts[1])
    if (counts[2] > counts[1]) row.losses.push([id, ...counts.slice(1)])
    if (counts[2] !== counts[1]) changedCases.push([group, id, style, ...counts.slice(1)])
    const [before, after] = out.slice(1).map((o) => ({ ...scoreCase(o.image, truth), within12: within12(o.image, truth) }))
    if (worse(before, after)) metricLosses.push([group, id, style, before.emSnap, after.emSnap])
  }
}

if (ratchets) {
  for (const [group, suite] of [['committed', committedCases()], ['showcase', showcaseCases()]]) {
    let changed = 0
    for (const test of suite) {
      const run = test.scene ? runScene : runCase
      const cache = []
      const [before, after] = [baseline.convert, convert].map((engine) => run((...args) => {
        const out = engine(...args)
        cache.push(out.image.data)
        return out
      }, { ...test, repeat: false }))
      if (cache[0] && cache[1] && !Buffer.from(cache[0]).equals(Buffer.from(cache[1]))) changed++
      if (before.rec.error || after.rec.error) throw new Error(before.rec.error ?? after.rec.error)
      if (!test.scene) {
        before.rec.within12 = within12(before.out, before.T)
        after.rec.within12 = within12(after.out, after.T)
      }
      if (worse(before.rec, after.rec)) metricLosses.push([group, test.id, before.rec.emSnap, after.rec.emSnap])
    }
    report[group] = { n: suite.length, changed }
  }
} else {
  const shifts = [0, 0.125, -0.125, 0.25, -0.25, 0.375, -0.375, 0.5, -0.5, 0.58, -0.58, 0.75, -0.75]
  const seed = holdout ? 41729 : 3187
  const showcase = process.argv.includes('--showcase')
  const lettersOnly = process.argv.includes('--letters')
  const sprites = lettersOnly ? [] : showcase ? showcaseSprites().filter((sprite) => SHOWCASE_PICKS.includes(sprite.id)) : proceduralSprites(seed)
  for (const { id, img } of sprites) {
    const opaque = img.data.every((v, i) => i % 4 !== 3 || v === 255)
    for (const scale of [2.37, 3.5, 5]) {
      for (const [i, shift] of shifts.entries()) {
        const phaseY = shifts[holdout ? (3 * i) % shifts.length : (5 * i) % shifts.length]
        const blur = [0, 0.16, 0.28, 0.44][(i + (holdout ? 1 : 0)) % 4]
        const jpeg = opaque && i % 3 === 1
        const { img: input, truth } = degrade(img, {
          ...PRESETS['clean-nn-integer'], marginFrac: 0, cellSize: scale, phaseX: shift, phaseY,
          edgeBlurSigma: blur * scale, supersample: 8, ...(jpeg ? { encode: 'jpeg', jpegQuality: 72 } : {}),
        }, seed)
        const family = id.startsWith('proc-') ? opaque ? 'opaque' : 'transparent' : 'showcase'
        const variant = Math.max(Math.abs(shift), Math.abs(phaseY)) >= 0.5 ? 'ambiguous' : blur >= 0.4 ? 'heavy' : 'ordinary'
        trial(family + '/' + variant, `${id}/${scale}/${shift}/${phaseY}/${blur}`, input, truth.sprite)
      }
    }
  }
  const letterVariants = holdout ? [
    [4, 0.14, -0.26, 0.28], [6, 0.21, 0.25, -0.21], [5, 0.32, 0.39, -0.34], [3, 0.42, 0.04, 0.16],
    [5, 0.16, 0.75, 0.11], [6, 0.09, 0.36, -0.18], [4, 0.06, -0.34, 0.38],
  ] : [
    [4, 0.26, 0.27, -0.31], [5, 0.37, -0.38, 0.22], [6, 0.18, 0.15, 0.35],
    [5, 0.10, -0.35, 0.13], [6, 0.10, 0.32, 0.28],
  ]
  for (const [index, glyph] of (showcase ? [] : cases).entries()) {
    const { w, h, rows } = glyph
    const truth = render(glyph, { scale: 1, sigma: 0, phase: [0, 0] })
    const variants = shifts.map((shift, i) => [
      (holdout ? 4 : 3) + (index % 3), [0, 0.16, 0.28, 0.44][(i + index + (holdout ? 1 : 0)) % 4],
      shift, shifts[holdout ? (7 * i) % shifts.length : (9 * i) % shifts.length],
    ])
    for (const [scale, blur, shift, y] of [...variants, ...letterVariants]) {
      const testGlyph = holdout ? { w, h, rows: [...rows].reverse() } : glyph
      const expected = holdout ? render(testGlyph, { scale: 1, sigma: 0, phase: [0, 0] }) : truth
      const input = render(testGlyph, { scale, sigma: scale * blur, phase: [shift, y] })
      const variant = Math.max(Math.abs(shift), Math.abs(y)) >= 0.5 ? 'ambiguous' : blur >= 0.4 ? 'heavy' : 'ordinary'
      const id = `${index}/${scale}/${shift}/${y}/${blur}`
      trial('lettering/' + variant, id, input, expected)
      trial('opaque-lettering/' + variant, id, opaqueInk(input), opaqueInk(expected))
    }
  }
}
console.log(JSON.stringify({ holdout, report, metricLosses, changedCases: process.argv.includes('--changes') ? changedCases : changedCases.length }, null, 2))

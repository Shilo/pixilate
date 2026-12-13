// Per-style recovery on owned fixtures. Run from prototype with Node 24.
import assert from 'node:assert/strict'
import { editorCandidates, originalStyle } from '../src/lib/core/pipeline.ts'
import { canonicalize } from '../src/lib/core/canonical.ts'
import { committedCases } from '../test/fixtures.js'
import { g2 } from '../test/metrics.js'
import { degrade } from '../test/synth.js'

function foregroundScores(actual, target) {
  assert.equal(actual.width, target.width)
  assert.equal(actual.height, target.height)
  const data = actual.data.slice()
  let covered = 0, same = 0
  for (let p = 0; p < target.data.length; p += 4) {
    // Keep the synthetic backdrop out of both foreground scores.
    if (!target.data[p + 3]) {
      data[p + 3] = 0
      continue
    }
    covered++
    if (actual.data[p] === target.data[p] && actual.data[p + 1] === target.data[p + 1] &&
        actual.data[p + 2] === target.data[p + 2] && actual.data[p + 3] === target.data[p + 3]) same++
  }
  assert(covered > 0)
  return { exact: same / covered, error: g2({ ...actual, data }, target).deMean }
}

const cases = committedCases()
const rows = []
for (const preset of ['clean-nn-integer', 'nonint-nn', 'nonint-bilinear', 'drift-heavy', 'jpeg-heavy']) {
  const selected = cases.filter(c => c.id.endsWith('/' + preset))
  assert.equal(selected.length, 6)
  const sums = { original: 0, nearest: 0, grid: 0, clean: 0, smooth: 0 }
  const errors = { ...sums }
  for (const { sprite, params, seed } of selected) {
    const { img, truth } = degrade(sprite, params, seed)
    assert.deepEqual(originalStyle(img).image, canonicalize(img))
    const target = truth.sprite
    const result = editorCandidates(img, { targetW: target.width, targetH: target.height, fit: 'stretch' })
    for (const id of Object.keys(sums)) {
      const candidate = result.candidates.find(c => c.id === id)
      assert(candidate, preset + ' missing ' + id)
      const scores = foregroundScores(candidate.image, target)
      errors[id] += scores.error
      sums[id] += scores.exact
    }
  }
  const score = id => (100 * sums[id] / selected.length).toFixed(1) + ' / ' + (errors[id] / selected.length).toFixed(3)
  rows.push({ preset, Original: score('original'), Nearest: score('nearest'), Faithful: score('grid'), Clean: score('clean'), Smooth: score('smooth') })
}
console.table(rows)

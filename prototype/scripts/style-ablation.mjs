// Node 24. Compare the four combinations of cleanup and stroke restoration
// through the editor without exposing research flags in the production API.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { editorCandidates } from '../src/lib/core/pipeline.ts'
import { proceduralSprites, committedCases, readPng } from '../test/fixtures.js'
import { degrade, noGrid } from '../test/synth.js'
import { radio, CLEAR, SKY, INK } from '../test/radio.ts'

// The normal pair is Faithful (neither) and Clean (both). Flip only the
// recovery switch in an isolated module instance to obtain the other pair.
const url = new URL('../src/lib/core/pipeline.ts?ablation', import.meta.url)
const source = readFileSync(url, 'utf8')
const gate = 'if (o.cleanup && intactPalette'
assert.equal(source.split(gate).length, 2, 'Check the production gate before repeating the experiment')
const hook = registerHooks({
  load(name, ctx, next) {
    if (name !== url.href) return next(name, ctx)
    return { format: 'module-typescript', source: source.replace(gate, 'if (!o.cleanup && intactPalette'), shortCircuit: true }
  },
})
const split = await import(url).finally(() => hook.deregister())
const totals = {}
function compare(group, img, targetW, targetH, extra = {}) {
  const opts = { targetW, targetH, fit: 'stretch', ...extra }
  function render(run) {
    const result = run(img, opts)
    assert.deepEqual(result.failed, [])
    const pixels = Object.fromEntries(result.candidates.map(c => [c.id, Buffer.from(c.image.data)]))
    for (const id of ['grid', 'clean', 'smooth', 'nearest']) assert.equal(pixels[id].length, targetW * targetH * 4)
    return { ...pixels, recommended: result.recommended }
  }
  const { grid, clean: both, smooth, nearest, recommended } = render(editorCandidates)
  const { grid: detail, clean: tidy, smooth: s, nearest: n } = render(split.editorCandidates)
  assert(s.equals(smooth) && n.equals(nearest))
  const r = totals[group] ??= { cases: 0, cleanupEffect: 0, repairAlone: 0, repairWithClean: 0, uniqueAlone: 0, uniqueCombined: 0, extraVsCurrent: 0, allFour: 0 }
  r.cases++
  if (!grid.equals(tidy)) r.cleanupEffect++
  if (!grid.equals(detail)) r.repairAlone++
  if (!tidy.equals(both)) {
    r.repairWithClean++
    console.log(group, recommended, both.equals(detail) ? 'repair only' : 'additional changes')
  }
  const distinct = (image, others) => others.every(other => !image.equals(other))
  if (distinct(detail, [grid, tidy, nearest, smooth])) r.uniqueAlone++
  if (distinct(both, [grid, tidy, nearest, smooth])) r.uniqueCombined++
  if (distinct(detail, [grid, both, nearest, smooth])) r.extraVsCurrent++
  if (distinct(detail, [grid, tidy, both]) && distinct(both, [grid, tidy]) && !grid.equals(tidy)) r.allFour++
  return { grid, detail, tidy, both }
}

for (const seed of [1, 7, 29, 101, 7919, 30011]) {
  for (const { img } of proceduralSprites(seed)) {
    for (const scale of [1.5, 2, 2.5, 3, 4, 5, 6, 8]) {
      compare('procedural', img, Math.round(img.width / scale), Math.round(img.height / scale))
    }
  }
}
for (const id of ['cat', 'island', 'potion', 'lighthouse']) {
  const img = readPng('../app/public/samples/' + id + '.png')
  const native = readPng('../app/public/samples/' + id + '-thumb.png')
  for (const scale of [1, 1.5, 2, 3, 4, 6, 8]) {
    compare('samples', img, Math.round(native.width / scale), Math.round(native.height / scale))
  }
}
for (const c of committedCases()) {
  if (c.scene) {
    const img = noGrid(c.scene, c.seed)
    compare('raster', img, 48, Math.round(48 * img.height / img.width))
  } else {
    const { img, truth } = degrade(c.sprite, c.params, c.seed)
    compare('degraded', img, truth.sprite.width, truth.sprite.height)
  }
}
for (const [w,h,bg,rise,collar] of [[39,30,CLEAR,0,2],[40,31,SKY,0,2],[39,30,CLEAR,3,3]]) {
  for (const cut of [false,true]) {
    const img = radio(w,h,bg,rise,collar,cut)
    const { grid, detail, tidy, both } = compare(cut ? 'cut' : 'antenna', img, 13, 10)
    assert.equal(grid.equals(detail), cut)
    assert.equal(tidy.equals(both), cut)
    for (const colors of [4, 8, 16]) compare('palette limit', img, 13, 10, { colors })
  }
}
// Unlike a bare antenna, a one-cell opening in a solid handle creates
// two independent goals. The native rim protects the opening even with cleanup.
for (const rise of [0, 3]) for (const cut of [false, true]) {
  const img = radio(39, 30, CLEAR, rise, 3, cut)
  for (let y = 12; y < 21; y++) for (let x = 3; x < 12; x++) {
    const opening = x >= 6 && x < 9 && y >= 15 && y < 18
    img.data.set(opening ? CLEAR : INK, (y * img.width + x) * 4)
  }
  const { grid, detail, tidy, both } = compare('handle', img, 13, 10)
  const alpha = (pixels, x, y) => pixels[(y * 13 + x) * 4 + 3]
  assert.deepEqual([grid, detail, tidy, both].map(p => alpha(p, 2, 5)), [0, 0, 0, 0])
  assert.deepEqual([grid, detail, tidy, both].map(p => alpha(p, 6, 3)), cut ? [0, 0, 0, 0] : [0, 255, 0, 255])
}
assert.equal(totals.handle.allFour, 0)

// Smaller changes of scale exercise fractional cell phases that large
// reductions miss. Use different generator seeds from the first group.
for (const seed of [17, 37, 61, 137, 617, 733, 907, 1223]) {
  for (const { img } of proceduralSprites(seed)) {
    for (const fraction of [0.375, 0.5, 0.625, 0.75, 0.875]) {
      compare('held out', img, Math.round(img.width * fraction), Math.round(img.height * fraction), { fit: 'contain' })
    }
  }
}
console.table(totals)

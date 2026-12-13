// Run from prototype/ with Node 24. Compare actual editor pixels with the first fixed five slots.
import { previous } from './historical-engine.mjs'
import * as current from '../src/lib/core/pipeline.ts'
import { readPng, proceduralSprites, showcaseSprites } from '../test/fixtures.js'
import { degrade, PRESETS } from '../test/synth.js'
import { readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

const group = process.argv[2] ?? 'generated'
const ids = ['original', 'nearest', 'grid', 'clean', 'smooth']
const counts = () => Object.fromEntries(ids.map(id => [id, 0]))
const changed = counts(), unique = counts(), recommended = counts(), seen = new Set()
const key = img => [img.width, img.height, createHash('sha256').update(img.data).digest('hex')].join('/')
let trials = 0, switches = 0, distinct = 0
function test(img, widths) {
  const source = key(img)
  if (seen.has(source)) return
  seen.add(source)
  const original = key(current.originalStyle(img).image)
  assert.equal(original, key(previous.originalStyle(img).image))
  for (const targetW of new Set(widths)) {
    const targetH = Math.max(1, Math.round(targetW * img.height / img.width))
    function run(engine) {
      const r = engine.editorCandidates(img, {targetW, targetH, fit:'stretch'})
      const hashes = { original }
      for (const {id, image} of r.candidates) {
        assert.equal(image.width, targetW)
        assert.equal(image.height, targetH)
        hashes[id] = key(image)
      }
      for (const id of ids) assert.ok(hashes[id], id)
      assert.ok(hashes[r.recommended])
      return { hashes, choice:r.recommended }
    }
    const old = run(previous), now = run(current)
    if (trials % 20 === 0) assert.deepEqual(run(current), now)
    trials++
    recommended[now.choice]++
    if (old.choice !== now.choice) switches++
    if (new Set(Object.values(now.hashes)).size === ids.length) distinct++
    for (const id of ids) {
      if (old.hashes[id] !== now.hashes[id]) changed[id]++
      if (ids.every(other => other === id || now.hashes[other] !== now.hashes[id])) unique[id]++
    }
  }
}
if (group === 'generated') {
  for (let seed = 101; seed <= 150; seed++) for (const {img} of proceduralSprites(seed)) {
    test(img, [0.375, 0.625, 0.875, 2].map(r => Math.max(1, Math.round(img.width*r))))
    for (const name of ['gpt-image-like','gemini-like','jpeg-heavy','drift-heavy','mixel-detail','smooth-noisy-bilinear']) {
      const degraded = degrade(img, {...PRESETS[name], cellSize:4, internalScale:1}, seed)
      test(degraded.img, [img.width, Math.ceil(img.width/2)])
    }
  }
} else if (group === 'showcase') {
  for (const {img} of showcaseSprites()) test(img, [0.375,0.5,0.625,0.75,0.875,2].map(r => Math.max(1, Math.round(img.width*r))))
} else {
  for (const path of readdirSync(group).sort()) if (path.endsWith('.png') && !path.endsWith('-thumb.png'))
    test(readPng(group + '/' + path), [24,48,80])
}
console.log({sources:seen.size,trials,changed,unique,distinct,recommended,switches})
assert.ok(trials > 0)
assert.equal(changed.nearest, 0)

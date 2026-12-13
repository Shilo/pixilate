import { guarded, projected } from './adaptive-guard.mjs'
// Compare opaque monochrome outputs with the same fixed ink/background decision.
// This measures geometry separately from each method's palette and alpha choices.
import assert from 'node:assert/strict'
import { constants, setPriority } from 'node:os'
import { editorCandidates } from '../src/lib/core/pipeline.ts'
import { cases, variants, render, score, ink } from './letter-probe.mjs'
import { adaptive } from './adaptive-kernels.mjs'

setPriority(0, constants.priority.PRIORITY_BELOW_NORMAL)
const additional = [
  { name: 'fine', scale: 3, sigma: .48, phase: [.17, -.21] },
  { name: 'offset', scale: 5, sigma: 1.1, phase: [-.32, .11] },
  { name: 'soft', scale: 6, sigma: 1.95, phase: [.19, -.17] },
]
function shapes(seed) {
  const w = 15, h = 13
  function make(name, predicate) {
    const rows = Array.from({ length: h }, (_, y) =>
      Array.from({ length: w }, (_, x) => predicate(x, y) ? 'X' : '.').join(''))
    return { name, w, h, rows }
  }
  const arc = (x,y) => (x-7)**2 + (y-6)**2
  const slope = (x,y) => y === 3 + Math.floor((x + seed) / 3) && x > 0 && x < 14
  return [
    make('diagonal', slope),
    make('cut', (x,y) => slope(x,y) && x !== 5 + seed),
    make('ring', (x,y) => arc(x,y) >= 15 && arc(x,y) <= 25 && !(x === 7 && y < 5)),
    make('eyes', (x,y) => (arc(x,y) >= 23 && arc(x,y) <= 33) ||
      (y === 5 && Math.abs(x-7) === seed+1) || (y === 8 && Math.abs(x-7) < 2)),
    make('parallel', (x,y) => x > 1 && x < 13 && (y === seed+3 || y === seed+5)),
    make('checker', (x,y) => x >= 3 && x <= 11 && y >= 2 && y <= 10 && (x+y+seed)%2 === 0),
  ]
}
const tables = {}, wins = []
function trial(group, c, variant, inverse = false, noise = false) {
  const { w,h } = c
  const img = render(c, variant)
  for (let p = 0; p < img.data.length; p += 4) {
    const gray = 231 - img.data[p+3] * 207/255
    const value = (inverse ? 255-gray : gray) + (noise ? ((p/4*37 + Math.floor(p/4/img.width)*11)%17 - 8) : 0)
    img.data.set([value,value,value,255], p)
  }
  const input = img.data.slice()
  const result = editorCandidates(img, { targetW:w, targetH:h, fit:'stretch' })
  assert.deepEqual(result.failed, [])
  const images = Object.fromEntries(result.candidates.map(c => [c.id,c.image]))
  const outputs = { ...images, adaptive: adaptive(img,w,h),
    oriented: adaptive(img,w,h,{orientation:true}), longer: adaptive(img,w,h,{passes:48}) }
  if (variant.control || c.name === 'eyes') assert.deepEqual(adaptive(img,w,h), outputs.adaptive)
  assert.deepEqual(input,img.data)
  outputs.guarded = guarded(images.smooth,outputs.adaptive)
  outputs.projected = projected(images.smooth,outputs.guarded)
  const errors = {}, masks = {}
  for (const [name,out] of Object.entries(outputs)) {
    assert.equal(out.width,w)
    assert.equal(out.height,h)
    const mask = Uint8Array.from({length:w*h}, (_,p) => {
      assert.equal(out.data[4*p+3],255)
      return +(inverse ? out.data[4*p] >= 128 : out.data[4*p] < 128)
    })
    masks[name] = mask
    errors[name] = mask.reduce((n,v,p) => n + (v !== +ink(c.rows,p%w,Math.floor(p/w))),0)
  }
  const best = Math.min(...Object.keys(images).map(k=>errors[k]))
  for (const [name,mask] of Object.entries(masks)) {
    const s = score(c,mask,w,h), e = errors[name]
    const t = tables[group + '/' + name] ??= {n:0,exact:0,errors:0,joined:0,missing:0,better:0,worse:0,beatsAll:0}
    t.n++
    t.exact += +s.exact
    t.errors += e
    t.joined += +(s.mergedPairs > 0)
    t.missing += +(s.present < s.comps)
    t.better += +(e < errors.smooth)
    t.worse += +(e > errors.smooth)
    t.beatsAll += +(e < best)
    if (name === 'adaptive' && e < best) wins.push(c.name)
  }
}
for (const variant of variants.slice(1)) for (const c of cases) trial(variant.control?'exact':'letters',c,variant)
for (const seed of [1,2,3]) for (const c of shapes(seed)) for (const variant of additional) {
  trial('shapes',c,variant)
  trial('noisy inverse',c,variant,true,true)
}
console.table(tables)
console.log('Strict wins by shape',wins)

// Equal-palette color test. Flatten owned sprites before introducing artifacts.
// The known palette is an evaluation aid and is not supplied by a typical user.
import { adaptive } from './adaptive-kernels.mjs'
import { proceduralSprites } from '../test/fixtures.js'
import { PRESETS, degrade } from '../test/synth.js'
import { areaCells } from '../src/lib/core/resample.ts'
import { buildPalette } from '../src/lib/core/palette.ts'
import { editorCandidates, indexedToImage } from '../src/lib/core/pipeline.ts'
import { constants, setPriority } from 'node:os'
import assert from 'node:assert/strict'
setPriority(0, constants.priority.PRIORITY_BELOW_NORMAL)
const stats = {}
for (const seed of [13, 821]) for (const {img,id} of proceduralSprites(seed)) {
  if (!['proc-icon','proc-tile','proc-blob'].includes(id)) continue
  const {width:w,height:h,data} = img
  const colors = new Map()
  for (let i=0; i<data.length; i+=4) {
    if (!data[i+3]) data.set([239,232,218,255],i)
    const rgb = Array.from(data.slice(i,i+3))
    colors.set(rgb.join(),rgb)
  }
  const palette = Array.from(colors.values()).flat()
  const snap = image => indexedToImage(buildPalette(areaCells(image,w,h),{palette})).data
  for (const preset of ['gpt-image-like','gemini-like','jpeg-heavy']) {
    const params = {...PRESETS[preset],cellSize:4.2,internalScale:1}
    const source = degrade(img,params,seed).img
    const result = editorCandidates(source,{targetW:w,targetH:h,fit:'stretch'})
    assert.deepEqual(result.failed,[])
    const outputs = Object.fromEntries(result.candidates.map(c=>[c.id,c.image]))
    outputs.adaptive = adaptive(source,w,h)
    const errors = {}
    for (const [key,image] of Object.entries(outputs)) {
      const out = snap(image)
      errors[key] = 0
      for (let p=0;p<data.length;p+=4) {
        assert.equal(out[p+3],255)
        if (out[p]!==data[p] || out[p+1]!==data[p+1] || out[p+2]!==data[p+2]) errors[key]++
      }
    }
    const row = stats[preset] ??= {n:0,better:0,worse:0,beatsAll:0,adaptive:0,smooth:0,recommended:0}
    row.n++
    row.better += +(errors.adaptive < errors.smooth)
    row.worse += +(errors.adaptive > errors.smooth)
    row.beatsAll += +result.candidates.every(c=>errors.adaptive < errors[c.id])
    row.adaptive += errors.adaptive
    row.smooth += errors.smooth
    row.recommended += errors[result.recommended]
    console.log(seed,id,preset,result.analysis.grid.class,JSON.stringify(errors))
  }
}
console.table(stats)

// Compare the same editor slots across versions. JSON lines contain no source pixels.
import { readdirSync } from 'node:fs'
import { previous, historical } from './historical-engine.mjs'
import * as current from '../src/lib/core/pipeline.ts'
import { areaCells } from '../src/lib/core/resample.ts'
import { createImage, oklabToSrgb, srgbToOklab, dist2 } from '../src/lib/core/color.ts'
import { indexImage, q4 } from '../src/lib/core/orphans.ts'
import { readPng, repoPath, proceduralSprites, committedCases, showcaseCases } from '../test/fixtures.js'
import { degrade, PRESETS, noGrid, NO_GRID } from '../test/synth.js'
import { g2, g7, g8, scoreCase, runCase } from '../test/metrics.js'

const engines = [previous, await historical('719a31f'), await historical('9168055'), current]
function area(img, w, h) {
  const {lab,alpha} = areaCells(img,w,h), ref = createImage(w,h)
  for (let i = 0; i < w*h; i++) {
    oklabToSrgb(lab[3*i], lab[3*i+1], lab[3*i+2], ref.data, 4*i)
    ref.data[4*i+3] = alpha[i]
  }
  return ref
}
function distinct(a,b) {
  const x = new Float64Array(3), y = new Float64Array(3)
  let n = 0
  for (let i = 0; i < a.length; i += 4) {
    srgbToOklab(a[i],a[i+1],a[i+2],x)
    srgbToOklab(b[i],b[i+1],b[i+2],y)
    if (a[i+3] !== b[i+3] || (a[i+3] && dist2(x,0,y,0) > 0.05**2)) n++
  }
  return n * 4 / a.length
}
// Recall of strong reference transitions at the same horizontal or vertical boundary.
function edgeRecall(out, ref) {
  const a = indexImage(ref)
  let hits = 0, total = 0
  function edge(ix, p, q) {
    const i = ix.idx[p], j = ix.idx[q]
    return i < 0 || j < 0 ? i !== j : dist2(ix.lab[i],0,ix.lab[j],0) >= 0.1**2
  }
  for (let p = 0; p < a.idx.length; p++) {
    for (const q of [p % a.w ? p-1 : -1, p-a.w]) {
      if (q >= 0 && edge(a,p,q)) { total++; if (edge(out,p,q)) hits++ }
    }
  }
  return total ? hits/total : null
}
function trial(group, id, img, targetW, gt) {
  const targetH = gt?.sprite.height ?? Math.max(1,Math.round(targetW * img.height/img.width))
  const ref = gt?.sprite ?? area(img,targetW,targetH)
  for (const engine of engines) {
    const {candidates} = engine.editorCandidates(img,{targetW,targetH,fit:'stretch'})
    const [smooth,clean] = ['smooth','clean'].map(key => candidates.find(c => c.id === key))
    const diff = distinct(smooth.image.data,clean.image.data)
    for (const {image,id:style,report} of [smooth,clean]) {
      const ix = indexImage(image), q = q4(ix)
      const {emSnap,deMean,iou,g8Recall} = gt ? scoreCase(image,ref,{truth:gt}) : {...g2(image,ref),...g7(image,ref),...g8(image,ref)}
      console.log(JSON.stringify({group,id,targetW,style,version:engine.ENGINE.version,route:report.route,
        edge:edgeRecall(ix,ref),emSnap,deMean,iou,g8Recall,orphans:q.orphan.reduce((a,b)=>a+b,0),noise:q.noise,colors:ix.rgb.length,diff}))
    }
  }
}
if (process.argv[2] === 'gates') {
  for (const [group, cases] of [['committed', committedCases()], ['showcase', showcaseCases()]]) {
    for (const [id,c] of cases.entries()) {
      if (c.scene !== undefined) continue
      for (const engine of engines) {
        const { rec } = runCase(engine.convert,{ ...c, repeat: false })
        if (rec.error) throw new Error(rec.error)
        const {emSnap,deMean,g8Recall} = rec
        console.log(JSON.stringify({group,id,version:engine.ENGINE.version,emSnap,deMean,g8Recall}))
      }
    }
  }
} else if (process.argv[2] === 'batch') {
  for (const [id, file] of process.argv.slice(3).entries()) {
    const img = readPng(file)
    for (const w of [64, 47, 32]) trial('batch', id, img, w)
  }
} else if (process.argv[2] === 'gallery') {
  const dir = repoPath('.local/style-study/')
  for (const [i,file] of readdirSync(dir).filter(f=>f.endsWith('.png')).sort().entries()) {
    if (i < 38) continue
    const img = readPng(dir+file)
    for (const w of [16,24,32,48,64]) trial('gallery-test',i,img,w)
  }
} else {
  const seeds = process.argv[2] === 'fresh' ? [3701,3702] : [1,2,1201,1202,1203,1204]
  for (const seed of seeds) {
    const split = seed < 900 ? 'dev' : 'test'
    for (const kind of Object.keys(NO_GRID)) trial('scene-'+split,kind+seed,noGrid(kind,seed),24)
    for (const {img,id} of proceduralSprites(seed)) for (const preset of ['gpt-image-like','gemini-like','mixel-detail','drift-heavy']) {
      // Use a transparent canvas so retaining a synthetic matte cannot swamp
      // the score for a plain editor resize. Opaque scenes keep their background.
      const input = degrade(img,{...PRESETS[preset],cellSize:8,internalScale:1,bgMode:'keep-alpha'},seed)
      trial('sprite-'+split,id+preset+seed,input.img,input.truth.cellsX,input.truth)
    }
  }
}

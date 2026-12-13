// Compare the same editor slots across versions. JSON lines contain no source pixels.
import { readdirSync } from 'node:fs'
import { historical } from './historical-engine.mjs'
import * as current from '../src/lib/core/pipeline.ts'
import { areaCells } from '../src/lib/core/resample.ts'
import { createImage, oklabToSrgb, srgbToOklab, dist2 } from '../src/lib/core/color.ts'
import { indexImage, q4 } from '../src/lib/core/orphans.ts'
import { readPng, repoPath, proceduralSprites, committedCases, showcaseCases } from '../test/fixtures.js'
import { degrade, PRESETS, noGrid, NO_GRID } from '../test/synth.js'
import { g2, g7, g8, scoreCase, runCase } from '../test/metrics.js'

const engines = [await historical('719a31f'), await historical('9168055'), await historical('7727ef5'), current]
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
function boundary(data, i, w) {
  return (i % w && data[4*i-1] < 128) || (i % w < w-1 && data[4*i+7] < 128) ||
    (i >= w && data[4*(i-w)+3] < 128) || (4*(i+w) < data.length && data[4*(i+w)+3] < 128)
}
function range(hist) {
  const count = hist.reduce((a,b)=>a+b,0)
  const percentile = f => {
    let n = 0
    return hist.findIndex(k => (n += k) >= count*f) / 1000
  }
  return count ? percentile(.95)-percentile(.05) : null
}
// Project visible source pixels onto the target grid. Separate dark alpha-edge
// ink from light fill in each footprint, independent of the sampler.
function crispness({width, height, data}, w, h) {
  const hist = new Uint32Array(1001), lab = new Float64Array(3)
  const ink = new Float64Array(w*h*3), fill = new Float64Array(w*h*3)
  const dark = new Uint32Array(w*h), light = new Uint32Array(w*h)
  let total = 0
  for (let i=0; i<width*height; i++) {
    if (data[4*i+3] < 128) continue
    srgbToOklab(data[4*i],data[4*i+1],data[4*i+2],lab)
    hist[Math.round(lab[0]*1000)]++
    const p = Math.floor((i%width+.5)*w/width) + w*Math.floor((Math.floor(i/width)+.5)*h/height)
    if (lab[0] <= .3 && boundary(data,i,width)) {
      dark[p]++
      total++
      for (let k=0; k<3; k++) ink[3*p+k] += lab[k]
    } else if (lab[0] >= .45) {
      light[p]++
      for (let k=0; k<3; k++) fill[3*p+k] += lab[k]
    }
  }
  const sourceRange = range(hist)
  return (out, ix) => {
    hist.fill(0)
    let hits = 0, halo = 0, contrast = 0, edges = 0
    for (let p=0; p<w*h; p++) {
      if (ix.idx[p] < 0) continue
      const color = ix.lab[ix.idx[p]], L = color[0]
      hist[Math.round(L*1000)]++
      if (L <= .3) hits += dark[p]
      for (const q of [p%w ? p-1 : -1,p-w]) {
        if (q < 0 || ix.idx[q] < 0) continue
        contrast += Math.abs(L-ix.lab[ix.idx[q]][0])
        edges++
      }
      if (!dark[p] || !light[p] || !boundary(out.data,p,w)) continue
      const low = ink[3*p]/dark[p], high = fill[3*p]/light[p]
      const t = (L-low)/(high-low)
      if (t < .2 || t > .8) continue
      for (let k=1; k<3; k++) lab[k] = (1-t)*ink[3*p+k]/dark[p] + t*fill[3*p+k]/light[p]
      if ((lab[1]-color[1])**2 + (lab[2]-color[2])**2 <= .05**2) halo++
    }
    return {sourceRange, range:range(hist), contrast:edges ? contrast/edges : null,
      outline:total ? hits/total : null, hits, total, halo:total ? halo : null}
  }
}
function trial(group, id, img, targetW, gt) {
  const targetH = gt?.sprite.height ?? Math.max(1,Math.round(targetW * img.height/img.width))
  const measure = crispness(img,targetW,targetH)
  const ref = gt?.sprite ?? area(img,targetW,targetH)
  for (const engine of engines) {
    const {candidates} = engine.editorCandidates(img,{targetW,targetH,fit:'stretch'})
    const [smooth,clean] = ['smooth','clean'].map(key => candidates.find(c => c.id === key))
    const diff = distinct(smooth.image.data,clean.image.data)
    for (const {image,id:style,report} of [smooth,clean]) {
      const ix = indexImage(image), q = q4(ix)
      const {emSnap,deMean,iou,g8Recall} = gt ? scoreCase(image,ref,{truth:gt}) : {...g2(image,ref),...g7(image,ref),...g8(image,ref)}
      console.log(JSON.stringify({group,id,targetW,style,version:engine.ENGINE.version,route:report.route,
        ...measure(image,ix),edge:edgeRecall(ix,ref),emSnap,deMean,iou,g8Recall,orphans:q.orphan.reduce((a,b)=>a+b,0),noise:q.noise,colors:ix.rgb.length,diff}))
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
  const large = process.argv[2] === 'large'
  const seeds = large ? [4801,4802] : process.argv[2] === 'fresh' ? [4701,4702] : [1,2,1201,1202,1203,1204]
  for (const seed of seeds) {
    const split = seed < 900 ? 'dev' : 'test'
    for (const kind of Object.keys(NO_GRID)) trial('scene-'+split,kind+seed,noGrid(kind,seed),24)
    for (const {img,id} of proceduralSprites(seed)) for (const preset of ['gpt-image-like','gemini-like','mixel-detail','drift-heavy']) {
      // Use a transparent canvas so retaining a synthetic matte cannot swamp
      // the score for a plain editor resize. Opaque scenes keep their background.
      const input = degrade(img,{...PRESETS[preset],cellSize:large ? 16 : 8,internalScale:1,bgMode:'keep-alpha'},seed)
      trial('sprite-'+split,id+preset+seed,input.img,input.truth.cellsX,input.truth)
    }
  }
}

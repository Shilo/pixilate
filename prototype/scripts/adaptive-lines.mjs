import { previous } from './historical-engine.mjs'
import { guarded, projected } from './adaptive-guard.mjs'
// Analytic line tests with no latent block grid. A cut is 1.5 output cells wide.
// Score a single connected strand vs two separate pieces, and penalize thickening.
import assert from 'node:assert/strict'
import { constants, setPriority } from 'node:os'
import { adaptive } from './adaptive-kernels.mjs'
import { labels } from './letter-probe.mjs'
import { editorCandidates } from '../src/lib/core/pipeline.ts'

setPriority(0, constants.priority.PRIORITY_BELOW_NORMAL)
const extra = process.argv.includes('--extra')
const w=17,h=17, scale=extra ? 5 : 4, width=w*scale, height=h*scale
const stats = {}
for (const rise of extra ? [-7,-3,-1,0,2,5,9] : [0,1,2,4,8,12]) for (const offset of extra ? [-.44,-.24,.08,.27,.46] : [-.39,0,.31]) {
  for (const thickness of extra ? [.5,.65,.8,1] : [.55,.9]) for (const contrast of extra ? [60,125,210] : [80,200]) for (const cut of [false,true]) {
    const data = new Uint8ClampedArray(width*height*4)
    const center = x => h/2+offset+rise*(x-w/2)/14
    for (let y=0;y<height;y++) for (let x=0;x<width;x++) {
      const u=(x+.5)/scale,v=(y+.5)/scale
      const distance=Math.max(Math.abs(v-center(u))-thickness/2,Math.abs(u-w/2)-7,cut ? .75-Math.abs(u-w/2) : -1)
      const color=128+contrast*Math.max(-.5,Math.min(.5,distance*scale))
      data.set([color,color,color,255],4*(y*width+x))
    }
    const src={width,height,data}
    const r=editorCandidates(src,{targetW:w,targetH:h,fit:'stretch'})
    const images=Object.fromEntries(r.candidates.map(c=>[c.id,c.image]))
    images.recommended=images[r.recommended]
    const old=previous.editorCandidates(src,{targetW:w,targetH:h,fit:'stretch'})
    images.prior=old.candidates.find(c=>c.id===old.recommended).image
    if (!extra) {
      images.adaptive=adaptive(src,w,h)
      images.guarded = guarded(images.smooth,images.adaptive)
      images.projected = projected(images.smooth,images.guarded)
    }
    for(const [name,img] of Object.entries(images)){
      const t=stats[name]??={intact:0,cut:0,joins:0,extraThick:0,blank:0}
      const mask=Uint8Array.from({length:w*h},(_,p)=>+(img.data[p*4]<128))
      const {label,count}=labels(mask,w,h)
      const ends=[2,14].map(x=>Array.from({length:h},(_,y)=>y*w+x)
        .filter(p=>mask[p] && Math.abs(Math.floor(p/w)+.5-center(x+.5))<=1).map(p=>label[p]))
      const spans=ends[0].some(k=>ends[1].includes(k))
      const clear=mask.every((v,p)=>!v||p%w!==8)
      if(cut){
        t.joins+=+spans
        t.cut+=+(count===2 && clear && ends.every(e=>e.length>0))
      } else t.intact+=+(count===1 && spans)
      t.blank+=+(count===0)
      t.extraThick+=+mask.some((v,p)=>v && p%w<w-1 && mask[p+1] && mask[p+w] && mask[p+w+1])
    }
  }
}
assert(extra || stats.adaptive)
console.table(stats)

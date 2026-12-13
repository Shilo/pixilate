// Research-only veto. Compare opaque monochrome masks at their existing coordinates.
// Each component must overlap exactly one component in the other mask, in both
// directions. Check ink (8-connected) and paper (4-connected) independently.
import { labels } from './letter-probe.mjs'

export function guarded(smooth, candidate) {
  const {width:w,height:h} = smooth
  const mask = (image, light) => Uint8Array.from({length:w*h}, (_,i) => +((image.data[4*i] >= 128) === light))
  for (const light of [false,true]) {
    const a = labels(mask(smooth,light),w,h,light?4:8)
    const b = labels(mask(candidate,light),w,h,light?4:8)
    if (a.count !== b.count) return smooth
    const forward = new Int32Array(a.count).fill(-1), back = new Int32Array(b.count).fill(-1)
    for (let p=0;p<w*h;p++) {
      const i=a.label[p], j=b.label[p]
      if (i<0 || j<0) continue
      if ((forward[i]!==-1 && forward[i]!==j) || (back[j]!==-1 && back[j]!==i)) return smooth
      forward[i]=j
      back[j]=i
    }
    if (forward.includes(-1) || back.includes(-1)) return smooth
  }
  return candidate
}

// A connected line can still shrink. Also require the same occupied rows
// and columns for each tone. This tests a stricter fallback on short strokes.
export function projected(smooth, candidate) {
  if (candidate === smooth) return smooth
  const {width:w,height:h} = smooth
  function occupied(img) {
    const flags = new Uint8Array(w+h)
    for (let p=0;p<w*h;p++) {
      const bit = img.data[p*4] < 128 ? 1 : 2
      flags[p%w] |= bit
      flags[w+Math.floor(p/w)] |= bit
    }
    return flags
  }
  const a=occupied(smooth), b=occupied(candidate)
  return a.every((v,i)=>v===b[i]) ? candidate : smooth
}

import type { Cells, Numbers } from './types.ts'
// Outline style (raster route, D115): lines first, then fills.
// Smooth picks every output pixel on its own, so a thin source line that falls between two output pixels comes
// out doubled, dented or broken. Outline works in the opposite order, on Smooth's own working image (4 x 4
// samples per output pixel):
// 1. network: a morphological top-hat marks samples on dark (then light) structures narrower than about 1.5
//    output pixels; hysteresis keeps whole connected marks that reach a clear contrast. Marks become one-pixel
//    lines by topology-preserving thinning, weakest pixel first, so a line stays connected, closed and single;
// 2. fill: the remaining pixels take the most typical of their samples that lie on no line, after an
//    edge-preserving smoothing, so line colour never bleeds into a fill;
// 3. silhouette: a pixel outside the line that holds little but line becomes transparent, so a cutout ends in
//    its outline;
// 4. busy areas, where marks are too dense to draw as separate lines (lettering, hatching, gold), keep Smooth.
// Arithmetic only, fixed scan orders, no module-level state. Evidence: docs/reviews/outline-style.md.
import { toe } from './color.ts'
import { kuwahara, morph, workingImage } from './resample.ts'

const S = 4 // working samples per output pixel side (as Smooth)
const REACH = 3 // top-hat radius: structures up to 6 samples (1.5 output pixels) wide are lines
const DARK = [0.07, 0.16], LIGHT = [0.1, 0.2] // hysteresis on toe lightness: every sample, and the mark's strongest
const SHORT = 10, SHORT_GAIN = 1.4, SHORT_MIN = 4 // marks shorter than 2.5 pixels need this much more contrast, and samples
const LONG = 24, LONG_GAIN = 0.6 // marks longer than 6 pixels may be this much fainter
const DOT = 9, DOT_FILL = 9 // marks within this many samples are dots: pixels covered by at least DOT_FILL samples, or the best one
const SEED = 0.25, TIP = 0.325, WEAK = 0.03 // line share of a pixel: to join the network, to be a line end, to bridge a gap
const EVEN = 0.7, LONE = 0.3 // an isolated line pixel needs this share
const BUSY = 0.56, BUSY_SHARE = 0.3 // more than this part of a 5 x 5 window on line samples: too dense for lines
const FLAT = 0.06 // colour distance (toe OKLab) at which the typical-colour vote fades
const RIM = 0.35 // an outline prefers the outermost pixel it covers, so a cutout keeps its size
const ACCENT = 0.15 // a pixel or pair that stands out this much in Smooth's result is kept
const FRINGE = 0.5 // share of line samples from which a fill may come from a pixel further away
const RAMP = 0.06, BLUR = 3 // a step this steep, this near a line (in samples), is blur
const SOLID = 12 // samples (of 16) that keep a thin part two pixels wide
export const OUTLINE_BUDGET = 1 << 18 // max output pixels (512 x 512)
export const OUTLINE_MIN_RATIO = 2 // fewer source px per output px on either axis: Smooth's cells

const RX = [1, 1, 0, -1, -1, -1, 0, 1], RY = [0, 1, 1, 1, 0, -1, -1, -1]

/** Bit k is set when neighbour k (clockwise from the right) is in the set. */
function ring(set: Uint8Array, w: number, h: number, c: number) {
  const x = c % w, y = (c - x) / w
  let r = 0
  for (let k = 0; k < 8; k++) {
    const i = x + RX[k], j = y + RY[k]
    if (i >= 0 && j >= 0 && i < w && j < h && set[j * w + i]) r |= 1 << k
  }
  return r
}
const has = (r: number, k: number) => (r >> (k & 7)) & 1
/** Number of separate 8-connected line pieces around a pixel. */
function pieces(r: number) {
  let n = 0
  for (let k = 0; k < 8; k += 2) if (!has(r, k) && (has(r, k + 1) || has(r, k + 2))) n++
  return n || ((r & 0x55) === 0x55 ? 1 : 0)
}
function count(r: number) { let n = 0; for (; r; r &= r - 1) n++; return n }
/** Removing the pixel neither splits a line, nor opens or closes a loop. */
const simple = (r: number) => pieces(r) === 1 && (r & 0x55) !== 0x55
/** The line continues to one side only. */
function tip(r: number) {
  const n = count(r)
  if (n !== 2) return n < 2
  for (let k = 0; k < 8; k++) if (has(r, k) && has(r, k + 1)) return true
  return false
}

/** Min-heap of ranks without duplicates. */
function heap(n: number) {
  const a = new Int32Array(n), inside = new Uint8Array(n)
  let size = 0
  return {
    push(v: number) {
      if (inside[v]) return
      inside[v] = 1
      let i = size++
      while (i > 0 && a[(i - 1) >> 1] > v) { a[i] = a[(i - 1) >> 1]; i = (i - 1) >> 1 }
      a[i] = v
    },
    pop() {
      if (!size) return -1
      const top = a[0], v = a[--size]
      inside[top] = 0
      let i = 0
      for (let k = 1; k < size; k = 2 * i + 1) {
        if (k + 1 < size && a[k + 1] < a[k]) k++
        if (a[k] >= v) break
        a[i] = a[k]; i = k
      }
      a[i] = v
      return top
    },
  }
}

/** Does one connected mark, inside the 3 x 3 pixels around c, touch two separate line pieces next to c? */
function bridges(mark: Uint8Array, sw: number, sh: number, cx: number, cy: number, around: number) {
  const x0 = Math.max(0, (cx - 1) * S), y0 = Math.max(0, (cy - 1) * S)
  const w = Math.min(sw, (cx + 2) * S) - x0, h = Math.min(sh, (cy + 2) * S) - y0
  const seen = new Uint8Array(w * h), stack: number[] = []
  for (let s = 0; s < seen.length; s++) {
    if (seen[s] || !mark[(y0 + Math.floor(s / w)) * sw + x0 + s % w]) continue
    seen[s] = 1
    stack.push(s)
    let hit = 0
    while (stack.length) {
      const p = stack.pop()!, x = p % w, y = (p - x) / w
      const dx = Math.floor((x + x0) / S) - cx, dy = Math.floor((y + y0) / S) - cy
      for (let k = 0; k < 8; k++) {
        if (RX[k] === dx && RY[k] === dy) hit |= 1 << k
        const i = x + RX[k], j = y + RY[k], q = j * w + i
        if (i >= 0 && j >= 0 && i < w && j < h && !seen[q] && mark[(y0 + j) * sw + x0 + i]) { seen[q] = 1; stack.push(q) }
      }
    }
    if (pieces(hit & around) >= 2) return true
  }
  return false
}

/**
 * One-pixel lines for structures darker than their surround in L (w x h samples). `taken` pixels stay free.
 * Returns the line pixels, the samples on a mark, the line share per pixel and the closed (line-free) lightness.
 */
function network(L: Float64Array, solid: Uint8Array, cover: Uint8Array, tw: number, th: number, [low, high]: number[], taken: Uint8Array | null) {
  const sw = tw * S, sh = th * S, n = sw * sh, N = tw * th
  const closed = morph(morph(L, sw, sh, REACH, true), sw, sh, REACH, false)
  const mark = new Uint8Array(n), queue = new Int32Array(n), line = new Uint8Array(N), share = new Float64Array(N)
  const depth = (q: number) => (solid[q] ? closed[q] - L[q] : 0)
  const pixel = (q: number) => Math.floor(q / sw / S) * tw + Math.floor((q % sw) / S)
  const on = new Int32Array(N) // samples of the current dot per pixel
  // 1 = line, 2 = rejected, 3 = dot
  for (let s = 0; s < n; s++) {
    if (mark[s] || depth(s) < low) continue
    let head = 0, tail = 0, top = 0, x0 = sw, x1 = 0, y0 = sh, y1 = 0
    queue[tail++] = s; mark[s] = 1
    while (head < tail) {
      const p = queue[head++], x = p % sw, y = (p - x) / sw
      top = Math.max(top, depth(p))
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y)
      for (let k = 0; k < 8; k++) {
        const i = x + RX[k], j = y + RY[k], q = j * sw + i
        if (i >= 0 && j >= 0 && i < sw && j < sh && !mark[q] && depth(q) >= low) { mark[q] = 1; queue[tail++] = q }
      }
    }
    const extent = Math.max(x1 - x0, y1 - y0) + 1
    const kind = top < (extent >= LONG ? high * LONG_GAIN : high) || (extent < SHORT && (top < high * SHORT_GAIN || tail < SHORT_MIN)) ? 2 : extent <= DOT ? 3 : 1
    if (kind === 1) {
      for (let i = 0; i < tail; i++) share[pixel(queue[i])] += Math.min(1, depth(queue[i]) / Math.min(high, top)) / (S * S)
      continue
    }
    for (let i = 0; i < tail; i++) mark[queue[i]] = kind
    if (kind === 2) continue
    let best = -1
    for (let i = 0; i < tail; i++) on[pixel(queue[i])]++
    for (let i = 0; i < tail; i++) { const c = pixel(queue[i]); if (best < 0 || on[c] > on[best]) best = c }
    for (let i = 0; i < tail; i++) { const c = pixel(queue[i]); if ((on[c] >= DOT_FILL || c === best) && !taken?.[c]) line[c] = 1 }
    for (let i = 0; i < tail; i++) on[pixel(queue[i])] = 0
  }
  for (let q = 0; q < n; q++) if (mark[q] !== 1) mark[q] = mark[q] === 3 ? 1 : 0

  const net = new Uint8Array(N), weak: number[] = []
  for (let c = 0; c < N; c++) {
    if (taken?.[c]) continue
    if (share[c] < SEED) { if (share[c] > WEAK) weak.push(c); continue }
    // a valley between two stronger pixels is the gap between two lines
    const x = c % tw, v = share[c] * 1.5
    if ((x && x < tw - 1 && share[c - 1] > v && share[c + 1] > v) || (c >= tw && c < N - tw && share[c - tw] > v && share[c + tw] > v)) continue
    net[c] = 1
  }
  weak.sort((a, b) => share[b] - share[a] || a - b)
  for (const c of weak) {
    const r = ring(net, tw, th, c)
    if (pieces(r) >= 2 && bridges(mark, sw, sh, c % tw, Math.floor(c / tw), r)) net[c] = 1
  }

  // Thin, weakest first. Averaging the share over neighbours keeps a straight line in one row or column.
  const rating = new Float64Array(N), order: number[] = []
  for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) {
    const c = y * tw + x
    if (!net[c]) continue
    let v = 0
    for (let j = Math.max(0, y - 1); j <= Math.min(th - 1, y + 1); j++) for (let i = Math.max(0, x - 1); i <= Math.min(tw - 1, x + 1); i++)
      v += share[j * tw + i] * (2 - Math.abs(i - x)) * (2 - Math.abs(j - y))
    const rim = (x > 0 && cover[c - 1] < 8) || (x < tw - 1 && cover[c + 1] < 8) || (y > 0 && cover[c - tw] < 8) || (y < th - 1 && cover[c + tw] < 8)
    rating[c] = v / 16 + share[c] / 4 + (rim && cover[c] >= 8 ? RIM : 0)
    order.push(c)
  }
  order.sort((a, b) => rating[a] - rating[b] || a - b)
  const rank = new Int32Array(N), todo = heap(order.length)
  order.forEach((c, i) => { rank[c] = i; todo.push(i) })
  for (let i = todo.pop(); i >= 0; i = todo.pop()) {
    const c = order[i], r = ring(net, tw, th, c)
    if (!simple(r)) continue
    const x = c % tw, y = (c - x) / tw
    if (tip(r)) {
      let next = 0 // an end as strong as the line it belongs to is a real end, however thin the line
      for (let k = 0; k < 8; k++) if (has(r, k)) next = Math.max(next, share[(y + RY[k]) * tw + x + RX[k]])
      if (share[c] >= TIP || (share[c] >= SEED && share[c] >= EVEN * next)) continue
    }
    net[c] = 0
    for (let k = 0; k < 8; k++) if (has(r, k)) todo.push(rank[(y + RY[k]) * tw + x + RX[k]])
  }
  // A line pixel that steps aside for one row goes back where the source supports it.
  for (let y = 1; y < th - 1; y++) for (let x = 1; x < tw - 1; x++) {
    const c = y * tw + x
    if (!net[c] || count(ring(net, tw, th, c)) !== 2) continue
    for (const [a, b, d] of [[c - tw - 1, c + tw - 1, c - 1], [c - tw + 1, c + tw + 1, c + 1], [c - tw - 1, c - tw + 1, c - tw], [c + tw - 1, c + tw + 1, c + tw]]) {
      if (!net[a] || !net[b] || net[d] || taken?.[d] || share[d] < 0.6 * SEED) continue
      net[c] = 0; net[d] = 1
      break
    }
  }
  for (let c = 0; c < N; c++) if (net[c] && (share[c] >= LONE || ring(net, tw, th, c))) line[c] = 1
  return { line, mark, share, closed }
}

/** The sample nearest to most others: the position in ids[0..m) with the lowest fading distance sum. */
function typical(T: Numbers, ids: Int32Array, m: number) {
  let best = ids[0], low = Infinity
  for (let a = 0; a < m; a++) {
    const p = ids[a] * 3
    let sum = 0
    for (let b = 0; b < m && sum < low; b++) {
      const q = ids[b] * 3, dL = T[p] - T[q], da = T[p + 1] - T[q + 1], db = T[p + 2] - T[q + 2], d = dL * dL + da * da + db * db
      sum += d / (d + FLAT * FLAT)
    }
    if (sum < low) { low = sum; best = ids[a] }
  }
  return best
}

/**
 * Outline's cells from Smooth's working image and cells (`smooth`, with any user-requested background removal).
 * `fallback` names the reason when Smooth's cells are returned unchanged.
 */
export function outlineCells(img: { width: number; height: number }, { lab, A }: ReturnType<typeof workingImage>, smooth: Cells, tw: number, th: number): Cells & { fallback?: string } {
  const sw = tw * S, sh = th * S, n = sw * sh, N = tw * th
  if (img.width < OUTLINE_MIN_RATIO * tw || img.height < OUTLINE_MIN_RATIO * th) return { ...smooth, fallback: `under ${OUTLINE_MIN_RATIO} source px per output px` }
  if (N > OUTLINE_BUDGET) return { ...smooth, fallback: `${N} px over ${OUTLINE_BUDGET}` }

  const solid = new Uint8Array(n), cover = new Uint8Array(N), pixel = (q: number) => Math.floor(q / sw / S) * tw + Math.floor((q % sw) / S)
  for (let q = 0; q < n; q++) if (A[q] >= 0.5) { solid[q] = 1; cover[pixel(q)]++ }
  // pixels Smooth's cells lost to background removal are empty here too
  for (let q = 0; q < n; q++) { const c = pixel(q); if (solid[q] && cover[c] >= 8 && !smooth.alpha[c]) solid[q] = 0 }
  for (let c = 0; c < N; c++) if (!smooth.alpha[c] && cover[c] >= 8) cover[c] = 0

  const T = toe(lab), L = new Float64Array(n)
  for (let q = 0; q < n; q++) L[q] = solid[q] ? T[q * 3] : 1
  const dark = network(L, solid, cover, tw, th, DARK, null)
  // light lines are searched on the picture without its dark lines, so the gap between two of them is not one
  for (let q = 0; q < n; q++) L[q] = !solid[q] || (dark.mark[q] && dark.closed[q] >= 0.999) ? 0 : -(dark.mark[q] ? dark.closed[q] : T[q * 3])
  const light = network(L, solid, cover, tw, th, LIGHT, dark.line)

  const ink = new Int8Array(N), busy = new Uint8Array(N), lined = new Uint8Array(N)
  for (let q = 0; q < n; q++) if (solid[q] && dark.mark[q]) lined[pixel(q)]++
  for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) {
    const c = y * tw + x
    let k = 0, m = 0
    for (let j = Math.max(0, y - 2); j <= Math.min(th - 1, y + 2); j++) for (let i = Math.max(0, x - 2); i <= Math.min(tw - 1, x + 2); i++) {
      m++
      if (dark.share[j * tw + i] >= BUSY_SHARE || light.share[j * tw + i] >= BUSY_SHARE) k++
    }
    if (k > BUSY * m && smooth.alpha[c]) busy[c] = 1
    else ink[c] = dark.line[c] ? 1 : light.line[c] ? -1 : 0
  }
  const around = (c: number, test: (d: number) => boolean) => {
    const x = c % tw, y = (c - x) / tw
    for (let k = 0; k < 8; k++) {
      const i = x + RX[k], j = y + RY[k]
      if (i >= 0 && j >= 0 && i < tw && j < th && test(j * tw + i)) return true
    }
    return false
  }
  // an outline borders a fill; a line without one is a thin part, drawn in its own typical colour
  const border = new Uint8Array(N)
  for (let c = 0; c < N; c++) if (ink[c] > 0 && around(c, d => cover[d] >= 8 && lined[d] < 0.5 * cover[d])) border[c] = 1
  // the part of an outline that spills past its line pixel, from the outside in
  const spill = new Uint8Array(N)
  for (let round = 0; round < 3; round++) {
    const add: number[] = []
    for (let c = 0; c < N; c++) {
      if (ink[c] || busy[c] || spill[c] || cover[c] < 8 || lined[c] < 0.5 * cover[c]) continue
      const x = c % tw, open = (d: number) => !ink[d] && (cover[d] < 8 || !!spill[d])
      if (!((x > 0 && open(c - 1)) || (x < tw - 1 && open(c + 1)) || (c >= tw && open(c - tw)) || (c < N - tw && open(c + tw)))) continue
      if (cover[c] < SOLID || around(c, d => !!border[d])) add.push(c)
    }
    for (const c of add) spill[c] = 1
  }

  // small accents Smooth found away from any line: at most two like pixels on a different surround
  const keep = new Uint8Array(N), Q = toe(smooth.lab)
  const far = (c: number, d: number, t: number) => { const dL = Q[c * 3] - Q[d * 3], da = Q[c * 3 + 1] - Q[d * 3 + 1], db = Q[c * 3 + 2] - Q[d * 3 + 2]; return dL * dL + da * da + db * db > t * t }
  for (let c = 0; c < N; c++) {
    if (ink[c] || busy[c] || cover[c] < 16 || around(c, d => !!ink[d] || cover[d] < 16)) continue
    // the end of a longer line has one like neighbor too, so that neighbor must have no other
    const like = (p: number) => { const list: number[] = []; around(p, d => { if (!far(p, d, ACCENT)) list.push(d); return false }); return list }
    const near = like(c)
    if (!near.length || (near.length === 1 && like(near[0]).length === 1)) keep[c] = 1
  }

  // Smooth's edge-preserving filter, blind to the samples on a line
  const free = new Uint8Array(n)
  for (let q = 0; q < n; q++) if (solid[q] && !dark.mark[q] && !light.mark[q]) free[q] = 1
  // Samples next to a line, and further out those on a steep step, are blends of line and fill: they only vote
  // where nothing else is left. Real shading along a line is flat, so it stays.
  const steep = (q: number, d: number) => solid[d] && (T[q * 3] - T[d * 3]) ** 2 + (T[q * 3 + 1] - T[d * 3 + 1]) ** 2 + (T[q * 3 + 2] - T[d * 3 + 2]) ** 2 > RAMP * RAMP
  const clear = new Uint8Array(n)
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
    const q = y * sw + x
    if (!free[q]) continue
    const e = (x && steep(q, q - 1)) || (x < sw - 1 && steep(q, q + 1)) || (y && steep(q, q - sw)) || (y < sh - 1 && steep(q, q + sw)) ? BLUR : 1
    clear[q] = 1
    for (let j = Math.max(0, y - e); j <= Math.min(sh - 1, y + e); j++) for (let i = Math.max(0, x - e); i <= Math.min(sw - 1, x + e); i++)
      if (dark.mark[j * sw + i] || light.mark[j * sw + i]) clear[q] = 0
  }
  const F = kuwahara(lab, Float64Array.from(A, (v, q) => (clear[q] ? v : 0)), sw, sh, 2)
  const TF = toe(F)

  const out = { ...smooth, lab: new Float32Array(N * 3), alpha: new Uint8Array(N), dominance: new Float32Array(N).fill(1) }
  const ids = new Int32Array(144)
  const beside = (c: number) => (c % tw > 0 && ink[c - 1] > 0) || (c % tw < tw - 1 && ink[c + 1] > 0) || (c >= tw && ink[c - tw] > 0) || (c < N - tw && ink[c + tw] > 0)
  for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) {
    const c = y * tw + x
    /** Samples of the pixel grown by e on each side that pass the test. */
    const gather = (e: number, test: (q: number) => unknown) => {
      let m = 0
      for (let j = Math.max(0, y * S - e); j < Math.min(sh, (y + 1) * S + e); j++) for (let i = Math.max(0, x * S - e); i < Math.min(sw, (x + 1) * S + e); i++)
        if (test(j * sw + i)) ids[m++] = j * sw + i
      return m
    }
    let from: Numbers = lab, pick: number
    const tone = ink[c] || (lined[c] >= 0.8 * cover[c] && !beside(c) ? 1 : 0)
    if (busy[c] || keep[c]) { from = smooth.lab; pick = c }
    else if (!ink[c] && (cover[c] < 8 || spill[c])) continue
    else if (tone > 0 && !border[c] && ink[c]) pick = typical(T, ids, gather(0, q => solid[q]))
    else if (tone) {
      const on = tone > 0 ? dark.mark : light.mark, m = gather(1, q => on[q] && solid[q])
      pick = ids[0]
      for (let k = 1; k < m; k++) if (tone * T[ids[k] * 3] < tone * T[pick * 3]) pick = ids[k]
    } else {
      let m = 0
      for (let e = 0; e <= (lined[c] >= FRINGE * cover[c] ? 4 : 2) && m < 3; e++) m = gather(e, q => clear[q])
      if (m >= 3) { from = F; pick = typical(TF, ids, m) }
      else {
        for (let e = 0; e <= 4 && m < 3; e++) m = gather(e, q => free[q])
        pick = typical(T, ids, m || gather(0, q => solid[q]))
      }
    }
    out.alpha[c] = 255
    for (let k = 0; k < 3; k++) out.lab[c * 3 + k] = from[pick * 3 + k]
  }
  return out.alpha.some(Boolean) ? out : { ...smooth, fallback: 'no visible pixel' }
}

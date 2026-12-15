import type { Cells, Image, Indexed } from './types.ts'
// Adaptive style (raster route, D113): content-adaptive labeling of the output pixels.
// Smooth picks one working sample per output pixel independently, so noise and texture leave stray pixels, and
// Clean removes strays afterwards by local rules that can also remove eyes and highlights. Adaptive chooses
// every pixel's palette colour jointly, on Smooth's own working image and palette:
// 1. data: Smooth fixes coverage; among opaque colours, the centre-weighted
//    truncated distance to the pixel's 4 x 4 working samples ranks them, so the colour covering most of the
//    footprint wins and outliers count only up to TAU;
// 2. smoothness: a Potts penalty for differing from a 4-neighbour, scaled down where the source has a colour or
//    coverage step between the two pixels, so flat regions merge and real boundaries stay where the source puts
//    them; inside texture (dense ridge fields) colour steps discount less, so specks merge into their surround;
// 3. guards: Smooth's ridge cells outside texture and 3 x 3 checker dithers keep Smooth's pick.
//    Each mutable cell may only move to nearby palette colors, preserving strong marks inside texture.
// Optimized by a fixed number of checkerboard ICM sweeps. Arithmetic only, no module-level state. The iterative
// kernels of Kopf, Shamir & Peers (2013) were evaluated first and rejected (docs/reviews/adaptive-style.md).
import { toe } from './color.ts'
import { ditherMask } from './cleanup.ts'
import type { workingImage } from './resample.ts'

const S = 4 // working samples per output pixel side (as Smooth)
const CW = [1, 2, 2, 1] // centre weights inside the 4 x 4 block (as Smooth), normalized below
const TAU = 0.08 // truncation of the per-sample colour distance (toe OKLab): beyond it a sample is simply "other"
const LAMBDA = 0.35 // Potts penalty per differing 4-neighbour, in units of TAU, on a flat boundary
const EDGE = 0.05 // boundary contrast (OKLab) at which the penalty halves
const EDGE_TEXTURE = 0.15 // the same inside texture, where contrast alone does not make a boundary
const TEXTURE = 20 // more ridge cells than this in a 5 x 5 window: texture (specks are simplified, not protected)
const MAX_SHIFT = 0.12 // preserve strong color boundaries where Smooth placed them
const SWEEPS = 6 // checkerboard ICM sweeps
export const ADAPTIVE_BUDGET = 1 << 24 // max output pixels x labels in the data table (Float32, 64 MiB)
export const ADAPTIVE_MIN_RATIO = 2 // fewer source px per output px on either axis: Smooth's cells (nothing to adapt)

/**
 * Label the prepared Smooth cells (`smooth`, with any user-requested background removal) on their own working image.
 * `fallback` names the reason when the prepared cells are returned directly.
 */
export function adaptiveToTarget(
  img: Image, { lab, A }: ReturnType<typeof workingImage>, smooth: Cells, tw: number, th: number,
  ridge: Int8Array, getPalette: () => Indexed,
): Cells & { fallback?: string } {
  const W = img.width, H = img.height, sw = tw * S, n = tw * th
  if (W < ADAPTIVE_MIN_RATIO * tw || H < ADAPTIVE_MIN_RATIO * th) return { ...smooth, fallback: `under ${ADAPTIVE_MIN_RATIO} source px per output px` }
  const pal = getPalette()
  const K = pal.palette.length / 3, NL = K + 1, CLEAR = K // labels: palette entries, then transparent
  if (!K) return { ...smooth, fallback: 'no opaque colour' }
  if (n * NL > ADAPTIVE_BUDGET) return { ...smooth, fallback: `${n} px x ${NL} labels over ${ADAPTIVE_BUDGET}` }
  const P = toe(pal.palette), T = toe(lab), cw = new Float64Array(16)
  let cs = 0
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) cs += cw[j * 4 + i] = CW[i] * CW[j]
  for (let k = 0; k < 16; k++) cw[k] /= cs
  // Smooth's thin features stay fixed where ridges are sparse. Dense ridge fields are texture.
  const texture = new Uint8Array(n)
  for (let ty = 0; ty < th; ty++) for (let tx = 0; tx < tw; tx++) {
    const left = Math.max(0, tx - 2), right = Math.min(tw - 1, tx + 2), bottom = Math.min(th - 1, ty + 2)
    let k = 0
    for (let j = Math.max(0, ty - 2); j <= bottom; j++) for (let i = left; i <= right; i++) k += ridge[j * tw + i] ? 1 : 0
    texture[ty * tw + tx] = k > TEXTURE ? 1 : 0
  }
  const fixed = new Uint8Array(n), label = new Int32Array(n), dither = ditherMask(pal.index, tw, th), optimum = new Int32Array(n)
  // Data term D[c * NL + l]. Fixed cells only contribute their labels to their neighbours.
  const D = new Float32Array(n * NL), col = new Float64Array(K)
  const samples = new Int32Array(16), weights = new Float64Array(16)
  for (let ty = 0; ty < th; ty++) for (let tx = 0; tx < tw; tx++) {
    const c = ty * tw + tx, o = c * NL
    const original = smooth.alpha[c] ? pal.index[c] : CLEAR
    label[c] = original
    fixed[c] = original === CLEAR || dither[c] || (ridge[c] && !texture[c]) ? 1 : 0
    if (fixed[c]) continue
    let count = 0, wo = 0, capped = 0, minL = Infinity, maxL = -Infinity
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
      const q = (ty * S + j) * sw + tx * S + i, w = cw[j * 4 + i]
      if (A[q] < 0.5) continue
      samples[count] = q * 3
      weights[count++] = w
      wo += w
      capped += w * TAU
      minL = Math.min(minL, T[q * 3]); maxL = Math.max(maxL, T[q * 3])
    }
    let lo = Infinity
    for (let l = 0; l < K; l++) {
      const L = P[l * 3], a = P[l * 3 + 1], b = P[l * 3 + 2]
      const gap = Math.max(minL - L, L - maxL)
      // If lightness alone caps every distance, use the same sum of capped terms in sample order.
      let cost = capped
      if (gap < 0 || gap * gap < TAU * TAU) {
        cost = 0
        for (let i = 0; i < count; i++) {
          const q = samples[i], dL = T[q] - L, da = T[q + 1] - a, db = T[q + 2] - b
          const d2 = dL * dL + da * da + db * db
          cost += weights[i] * (d2 >= TAU * TAU ? TAU : Math.sqrt(d2))
        }
      }
      col[l] = cost
      if (cost < lo) lo = cost
    }
    for (let l = 0; l < K; l++) D[o + l] = (TAU * (16 - count)) / 16 + (wo > 0 ? (col[l] - lo) / wo : 0)
    // The colour veto is anchored to Smooth's initial pick, so updates cannot drift across an edge.
    let best = original
    for (let l = 0; l < K; l++) {
      const dL = P[l * 3] - P[original * 3], da = P[l * 3 + 1] - P[original * 3 + 1], db = P[l * 3 + 2] - P[original * 3 + 2]
      if (dL * dL + 4 * (da * da + db * db) > MAX_SHIFT * MAX_SHIFT) D[o + l] = Infinity
      if (D[o + l] < D[o + best]) best = l
    }
    D[o + CLEAR] = Infinity
    optimum[c] = best
  }
  // edge-aware pair weights: contrast between the two working-sample columns (rows) touching each boundary
  const wx = new Float64Array(n), wy = new Float64Array(n) // wx[c]: c and its right neighbour; wy[c]: c and below
  const band = (x0: number, y0: number, dx: number, dy: number, len: number, out: Float64Array) => {
    let m = 0
    out.fill(0)
    for (let t = 0; t < len; t++) {
      const q = (y0 + t * dy) * sw + x0 + t * dx, al = A[q] > 1 ? 1 : A[q]
      out[0] += al * T[q * 3]; out[1] += al * T[q * 3 + 1]; out[2] += al * T[q * 3 + 2]; out[3] += al; m++
    }
    for (let k = 0; k < 4; k++) out[k] /= m
  }
  const u = new Float64Array(4), v = new Float64Array(4)
  const weight = (tex: number) => {
    const ua = u[3] > 0 ? 1 / u[3] : 0, va = v[3] > 0 ? 1 / v[3] : 0
    const dL = u[0] * ua - v[0] * va, da = u[1] * ua - v[1] * va, db = u[2] * ua - v[2] * va, dA = u[3] - v[3]
    const e = tex ? EDGE_TEXTURE : EDGE // a coverage step is always a full boundary
    const d2 = (u[3] > 0 && v[3] > 0 ? (dL * dL + da * da + db * db) / (e * e) : 0) + (dA * dA) / (EDGE * EDGE)
    return (LAMBDA * TAU) / (1 + d2)
  }
  for (let ty = 0; ty < th; ty++) for (let tx = 0; tx < tw; tx++) {
    const c = ty * tw + tx
    if (tx + 1 < tw) { band(tx * S + S - 1, ty * S, 0, 1, S, u); band(tx * S + S, ty * S, 0, 1, S, v); wx[c] = weight(texture[c] | texture[c + 1]) }
    if (ty + 1 < th) { band(tx * S, ty * S + S - 1, 1, 0, S, u); band(tx * S, ty * S + S, 1, 0, S, v); wy[c] = weight(texture[c] | texture[c + tw]) }
  }
  const cand = new Int32Array(6)
  let m = 0
  const push = (l: number) => { for (let i = 0; i < m; i++) if (cand[i] === l) return; cand[m++] = l }
  for (let sweep = 0; sweep < SWEEPS; sweep++) for (let parity = 0; parity < 2; parity++) {
    for (let ty = 0; ty < th; ty++) for (let tx = (ty + parity) & 1; tx < tw; tx += 2) {
      const c = ty * tw + tx
      if (fixed[c]) continue
      // candidates: current label, the neighbours' labels and the data optimum (ties keep the earlier one)
      m = 0
      push(label[c])
      if (tx > 0) push(label[c - 1])
      if (tx + 1 < tw) push(label[c + 1])
      if (ty > 0) push(label[c - tw])
      if (ty + 1 < th) push(label[c + tw])
      push(optimum[c])
      let best = label[c], be = Infinity
      for (let i = 0; i < m; i++) {
        const l = cand[i]
        let e = D[c * NL + l]
        if (tx > 0 && label[c - 1] !== l) e += wx[c - 1]
        if (tx + 1 < tw && label[c + 1] !== l) e += wx[c]
        if (ty > 0 && label[c - tw] !== l) e += wy[c - tw]
        if (ty + 1 < th && label[c + tw] !== l) e += wy[c]
        if (e < be) { be = e; best = l }
      }
      label[c] = best
    }
  }
  const out = { ...smooth, lab: new Float32Array(n * 3), alpha: new Uint8Array(n), dominance: new Float32Array(n) }
  for (let c = 0; c < n; c++) {
    const l = label[c]
    out.dominance[c] = fixed[c] ? 1 : 1 - D[c * NL + l] / TAU
    if (l === CLEAR) continue
    out.alpha[c] = 255
    for (let k = 0; k < 3; k++) out.lab[c * 3 + k] = pal.palette[l * 3 + k]
  }
  return out
}


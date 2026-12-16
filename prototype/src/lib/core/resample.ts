import type { Image, Indexed, Numbers } from './types.ts'
// Steps 5b and 8: illustration-path resampling and native -> target reduction (contract: algorithm-design.md).
import { SRGB_TO_LINEAR, linearToOklab, srgbToOklab, toe } from './color.ts'
import { PixilateError } from './canonical.ts'

/** D105: choose a real source colour in each large opaque footprint. A tent
 * estimate suppresses aliasing, but is only a guide, never the output colour.
 * Revisit the 25 samples to keep scratch space proportional to target size. */
export function sampleHeavyOpaque({ data, width, height }: Image, w: number, h: number) {
  const lab = new Float32Array(3 * w * h), means = new Float64Array(lab.length)
  const samples = new Float64Array(75), goal = new Float64Array(3)
  for (let pass = 0; pass < 2; pass++) for (let p = 0; p < w * h; p++) {
    const x = p % w, y = Math.floor(p / w)
    for (let i = 0; i < 25; i++) {
      const u = i % 5, v = Math.floor(i / 5)
      const sx = Math.floor((x + (u + 0.5) / 5) * width / w)
      const sy = Math.floor((y + (v + 0.5) / 5) * height / h)
      const off = 4 * (sy * width + sx)
      srgbToOklab(data[off], data[off + 1], data[off + 2], samples, 3 * i)
      if (!pass) {
        const weight = (3 - Math.abs(u - 2)) * (3 - Math.abs(v - 2))
        for (let c = 0; c < 3; c++) means[3 * p + c] += weight * samples[3 * i + c]
      }
    }
    if (!pass) {
      for (let c = 0; c < 3; c++) means[3 * p + c] /= 81
      continue
    }
    // Restore half the local contrast in the guide. Prefer the centre when
    // colours are similar so a distant edge cannot pull a line sideways.
    goal.fill(0)
    let n = 0
    for (let j = Math.max(0, y - 1); j <= Math.min(h - 1, y + 1); j++) {
      for (let i = Math.max(0, x - 1); i <= Math.min(w - 1, x + 1); i++) {
        for (let c = 0; c < 3; c++) goal[c] += means[3 * (j * w + i) + c]
        n++
      }
    }
    for (let c = 0; c < 3; c++) {
      const mean = means[3 * p + c]
      goal[c] = mean + 0.5 * (mean - goal[c] / n)
    }
    let best = Infinity, pick = 0
    for (let i = 0; i < 25; i++) {
      let cost = 0.001 * ((i % 5 - 2) ** 2 + (Math.floor(i / 5) - 2) ** 2)
      for (let c = 0; c < 3; c++) cost += (samples[3 * i + c] - goal[c]) ** 2
      if (cost < best) { best = cost; pick = i }
    }
    for (let c = 0; c < 3; c++) lab[3 * p + c] = samples[3 * pick + c]
  }
  return { w, h, lab, alpha: new Uint8Array(w * h).fill(255), dominance: new Float32Array(w * h) }
}

/** Exact box-filter taps (fractional coverage) mapping length `src` onto `dst` samples. */
function boxTaps(src: number, dst: number) {
  const start = new Int32Array(dst), len = new Int32Array(dst), wts = []
  for (let X = 0; X < dst; X++) {
    const a = (X * src) / dst, b = ((X + 1) * src) / dst
    const j0 = Math.floor(a), j1 = Math.min(src, Math.ceil(b))
    start[X] = j0; len[X] = j1 - j0
    for (let j = j0; j < j1; j++) wts.push((Math.min(b, j + 1) - Math.max(a, j)) / (b - a))
  }
  const off = new Int32Array(dst)
  for (let X = 1; X < dst; X++) off[X] = off[X - 1] + len[X - 1]
  return { start, len, off, w: Float64Array.from(wts) }
}

/** Area resample of a premultiplied linear RGBA source (W x H, 4 floats/px) to sw x sh -> OKLab + coverage. */
function areaResample(src: Float32Array, W: number, H: number, sw: number, sh: number) {
  const tx = boxTaps(W, sw), ty = boxTaps(H, sh)
  const row = new Float64Array(sw * H * 4)
  for (let y = 0; y < H; y++) {
    for (let X = 0; X < sw; X++) {
      let r = 0, g = 0, b = 0, a = 0
      for (let t = 0; t < tx.len[X]; t++) {
        const p = (y * W + tx.start[X] + t) * 4, wt = tx.w[tx.off[X] + t]
        r += src[p] * wt; g += src[p + 1] * wt; b += src[p + 2] * wt; a += src[p + 3] * wt
      }
      const o = (y * sw + X) * 4
      row[o] = r; row[o + 1] = g; row[o + 2] = b; row[o + 3] = a
    }
  }
  const lab = new Float64Array(sw * sh * 3), A = new Float64Array(sw * sh)
  let lastR = -1, lastG = -1, lastB = -1, last = 0
  for (let Y = 0; Y < sh; Y++) {
    for (let X = 0; X < sw; X++) {
      let r = 0, g = 0, b = 0, a = 0
      for (let t = 0; t < ty.len[Y]; t++) {
        const o = ((ty.start[Y] + t) * sw + X) * 4, wt = ty.w[ty.off[Y] + t]
        r += row[o] * wt; g += row[o + 1] * wt; b += row[o + 2] * wt; a += row[o + 3] * wt
      }
      const q = Y * sw + X
      A[q] = a
      if (a > 0) {
        r /= a; g /= a; b /= a
        const p = q * 3
        if (r === lastR && g === lastG && b === lastB) {
          lab[p] = lab[last]; lab[p + 1] = lab[last + 1]; lab[p + 2] = lab[last + 2]
        } else {
          linearToOklab(r, g, b, lab, p)
          lastR = r; lastG = g; lastB = b; last = p
        }
      }
    }
  }
  return { lab, A }
}

/** Summed-area Kuwahara (radius r), alpha-weighted; returns new OKLab. */
function kuwahara(lab: Float64Array, A: Float64Array, w: number, h: number, r: number) {
  const W1 = w + 1, S = [0, 1, 2, 3, 4].map(() => new Float64Array(W1 * (h + 1)))
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const q = y * w + x, a = A[q], L = lab[q * 3], aa = lab[q * 3 + 1], bb = lab[q * 3 + 2], o = (y + 1) * W1 + x + 1
      for (let k = 0; k < 5; k++) {
        const v = k === 0 ? a : k === 1 ? a * L : k === 2 ? a * aa : k === 3 ? a * bb : a * (L * L + aa * aa + bb * bb)
        S[k][o] = v + S[k][o - 1] + S[k][o - W1] - S[k][o - W1 - 1]
      }
    }
  }
  const box = (table: Float64Array, br: number, tr: number, bl: number, tl: number) => table[br] - table[tr] - table[bl] + table[tl]
  const out = Float64Array.from(lab)
  for (let y = 0; y < h; y++) {
    const top = Math.max(0, y - r) * W1, bottom = Math.min(h, y + r + 1) * W1
    const row = y * W1, next = row + W1
    for (let x = 0; x < w; x++) {
      const xMin = Math.max(0, x - r), xMax = Math.min(w, x + r + 1)
      let best = Infinity, bL = 0, ba = 0, bb = 0, found = false
      for (let quad = 0; quad < 4; quad++) { // quadrants (-1, -1), (1, -1), (-1, 1), (1, 1)
        const left = !(quad & 1), up = quad < 2
        const x0 = left ? xMin : x, x1 = left ? x + 1 : xMax
        const y0 = up ? top : row, y1 = up ? next : bottom
        const br = y1 + x1, tr = y0 + x1, bl = y1 + x0, tl = y0 + x0
        const sw = box(S[0], br, tr, bl, tl)
        if (sw <= 0) continue
        const mL = box(S[1], br, tr, bl, tl) / sw, ma = box(S[2], br, tr, bl, tl) / sw, mb = box(S[3], br, tr, bl, tl) / sw
        const v = box(S[4], br, tr, bl, tl) / sw - (mL * mL + ma * ma + mb * mb)
        if (v < best) { best = v; bL = mL; ba = ma; bb = mb; found = true }
      }
      if (found) { const o = (y * w + x) * 3; out[o] = bL; out[o + 1] = ba; out[o + 2] = bb }
    }
  }
  return out
}

const CW = [1, 2, 2, 1] // center weights inside a 4x4 block
const RIDGE_R = 3, RIDGE_T = 0.06 // top-hat radius at S (~0.75 target cell) and per-cell L threshold

/** Separable square min (isMax false) or max filter of radius r, edges clipped. */
function morph(src: Float64Array, w: number, h: number, r: number, isMax: boolean) {
  const tmp = new Float64Array(w * h), out = new Float64Array(w * h)
  for (let row = 0; row < w * h; row += w) for (let x = 0; x < w; x++) {
    let v = src[row + x]
    const end = row + Math.min(w - 1, x + r)
    for (let i = row + Math.max(0, x - r); i <= end; i++) v = isMax ? Math.max(v, src[i]) : Math.min(v, src[i])
    tmp[row + x] = v
  }
  for (let y = 0; y < h; y++) {
    const start = Math.max(0, y - r) * w, end = Math.min(h - 1, y + r) * w, row = y * w
    for (let x = 0; x < w; x++) {
      let v = tmp[row + x]
      for (let p = start + x; p <= end + x; p += w) v = isMax ? Math.max(v, tmp[p]) : Math.min(v, tmp[p])
      out[row + x] = v
    }
  }
  return out
}

/**
 * Literature E anti-vanish/anti-double: per target cell, mean black (dark) and white (light) top-hat
 * of L at S. Returns +1 (dark ridge) / -1 (light ridge) / 0 per cell. A cell is a ridge if its mean
 * exceeds RIDGE_T and it is the strict maximum across the line along x or y (ties to the lower
 * index), so a line straddling two cells claims exactly one of them.
 */
export function ridges(lab: Float64Array, A: Float64Array, targetW: number, targetH: number) {
  const sw = targetW * 4, sh = targetH * 4, ns = sw * sh, Ld = new Float64Array(ns), Lb = new Float64Array(ns)
  for (let q = 0; q < ns; q++) { const op = A[q] >= 0.5; Ld[q] = op ? lab[q * 3] : 1; Lb[q] = op ? lab[q * 3] : 0 }
  const close = morph(morph(Ld, sw, sh, RIDGE_R, true), sw, sh, RIDGE_R, false)
  const open = morph(morph(Lb, sw, sh, RIDGE_R, false), sw, sh, RIDGE_R, true)
  const n = targetW * targetH, D = [new Float64Array(n), new Float64Array(n)], out = new Int8Array(n)
  for (let q = 0; q < ns; q++) {
    const c = Math.floor(q / sw / 4) * targetW + Math.floor((q % sw) / 4)
    D[0][c] += (close[q] - Ld[q]) / 16; D[1][c] += (Lb[q] - open[q]) / 16
  }
  for (let c = 0; c < n; c++) {
    const x = c % targetW, y = (c - x) / targetW
    let best = RIDGE_T
    for (let s = 0; s < 2; s++) {
      const v = D[s][c], g = (dx: number, dy: number) => (x + dx < 0 || y + dy < 0 || x + dx >= targetW || y + dy >= targetH ? 0 : D[s][c + dy * targetW + dx])
      const peak = (v >= g(-1, 0) && v > g(1, 0)) || (v >= g(0, -1) && v > g(0, 1))
      if (v > best && peak) { best = v; out[c] = s ? -1 : 1 }
    }
  }
  return out
}

const DOT_CONTRAST = 0.115, DOT_TONE = 0.04
const DOT_MIN_SPACING = 2, DOT_MAX_SPACING = 6 // target cells, measured horizontally

/** Recover compact dark pairs on a quiet opaque surface when the ordinary pick erased them. */
function restorePairedDots(raw: Float64Array, coverage: Float64Array, cells: ReturnType<typeof select>) {
  const { w, h, lab, alpha, dominance } = cells, sw = w * 4
  if (w < DOT_MIN_SPACING + 3 || h < 3) return
  // A candidate must have a coherent 2x2 core and a calm one-sample ring. Use the
  // lightest sample of the core so a single unusually dark sample cannot set its color.
  const dots = new Int32Array(w * h).fill(-1)
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const c = y * w + x, start = y * 4 * sw + x * 4
    if (!alpha[c]) continue
    const base = lab[c * 3]
    let lightest = start + sw + 1, darkest = 1
    for (let j = 1; j <= 2; j++) for (let i = 1; i <= 2; i++) {
      const p = start + j * sw + i, L = raw[p * 3]
      if (L > raw[lightest * 3]) lightest = p
      darkest = Math.min(darkest, L)
    }
    const core = raw[lightest * 3]
    // A slightly blurred third mark can miss the strict pair threshold.
    // Let it veto a pair even though it cannot be promoted itself.
    if (base - core >= DOT_CONTRAST - DOT_TONE) dots[c] = -2
    if (base - core < DOT_CONTRAST || core - darkest > DOT_TONE) continue
    let calm = true
    for (let j = 0; j < 4 && calm; j++) for (let i = 0; i < 4; i++) {
      const p = start + j * sw + i
      const ring = i === 0 || j === 0 || i === 3 || j === 3
      if (coverage[p] < 0.98 || (ring && (Math.abs(raw[p * 3] - base) > DOT_TONE || raw[p * 3] - core < DOT_CONTRAST))) {
        calm = false
        break
      }
    }
    if (calm) dots[c] = lightest
  }
  // The gap and the one-cell border must be a single quiet, opaque surface in the
  // ordinary output. Reject clusters with a third dot within pairing distance.
  const close = (a: Float32Array | Float64Array, p: number, b: Float32Array | Float64Array, q: number) => {
    const dL = a[p * 3] - b[q * 3], da = a[p * 3 + 1] - b[q * 3 + 1], db = a[p * 3 + 2] - b[q * 3 + 2]
    return dL * dL + da * da + db * db <= DOT_TONE * DOT_TONE
  }
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const c = y * w + x, p = dots[c]
    if (p < 0) continue
    let dx = 1
    while (dx <= DOT_MAX_SPACING && x + dx < w - 1 && dots[c + dx] < 0) dx++
    if (dx < DOT_MIN_SPACING || dx > DOT_MAX_SPACING || x + dx >= w - 1) continue
    const other = c + dx, q = dots[other]
    if (!close(raw, p, raw, q)) continue
    let isolated = true
    const first = Math.max(0, x - DOT_MAX_SPACING), last = Math.min(w - 1, x + dx + DOT_MAX_SPACING)
    for (let j = -1; j <= 1 && isolated; j++) for (let i = first; i <= last; i++) {
      const k = (y + j) * w + i
      const nearby = i >= x - 1 && i <= x + dx + 1
      if ((nearby && (!alpha[k] || !close(lab, c, lab, k))) || (k !== c && k !== other && dots[k] !== -1)) {
        isolated = false
        break
      }
    }
    if (!isolated) continue
    for (const k of [c, other]) {
      const s = dots[k] * 3
      for (let channel = 0; channel < 3; channel++) lab[k * 3 + channel] = raw[s + channel]
      dominance[k] = 1
    }
    x += dx
  }
}

/**
 * Step 5b selection per 4x4 block of the working image S: PixelOE contrast rule on L (min-L pixel
 * if the bright tail is long, max-L pixel in the mirror case, else the center-weighted medoid);
 * thin-feature ridge cells take their darkest (dark ridge) or brightest (light ridge) pixel. Ridges
 * are found and picked on `raw` (pre-Kuwahara), because Kuwahara erases lines thinner than r + 1.
 */
function select(flat: Float64Array, A: Float64Array, targetW: number, targetH: number, raw: Float64Array, ridge: Int8Array) {
  const sw = targetW * 4, n = targetW * targetH
  const out = new Float32Array(n * 3), alpha = new Uint8Array(n), dominance = new Float32Array(n)
  const ids = new Int32Array(16), Ls = new Float64Array(16), sorted = new Float64Array(16)
  for (let ty = 0; ty < targetH; ty++) {
    for (let tx = 0; tx < targetW; tx++) {
      const c = ty * targetW + tx, lab = ridge[c] ? raw : flat
      let m = 0, sum = 0, wsum = 0, wL = 0, wa = 0, wb = 0
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
        const q = (ty * 4 + j) * sw + tx * 4 + i
        if (A[q] < 0.5) continue
        const wt = CW[i] * CW[j]
        ids[m] = q; Ls[m] = lab[q * 3]; sum += Ls[m]; m++
        wsum += wt; wL += wt * lab[q * 3]; wa += wt * lab[q * 3 + 1]; wb += wt * lab[q * 3 + 2]
      }
      if (m < 8) { dominance[c] = 1; continue }
      alpha[c] = 255
      for (let k = 0; k < m; k++) { // stable insertion sort of Ls[0..m) (m <= 16) into sorted
        const v = Ls[k]
        let j = k
        for (; j > 0 && sorted[j - 1] > v; j--) sorted[j] = sorted[j - 1]
        sorted[j] = v
      }
      const med = (sorted[(m - 1) >> 1] + sorted[m >> 1]) / 2, mean = sum / m, lo = sorted[0], hi = sorted[m - 1]
      let pick = -1
      if (ridge[c] > 0) { for (let k = 0; k < m; k++) if (pick < 0 || Ls[k] < Ls[pick]) pick = k }
      else if (ridge[c] < 0) { for (let k = 0; k < m; k++) if (pick < 0 || Ls[k] > Ls[pick]) pick = k }
      else if (med < mean && hi - med > med - lo) { for (let k = 0; k < m; k++) if (pick < 0 || Ls[k] < Ls[pick]) pick = k }
      else if (med > mean && med - lo > hi - med) { for (let k = 0; k < m; k++) if (pick < 0 || Ls[k] > Ls[pick]) pick = k }
      else {
        wL /= wsum; wa /= wsum; wb /= wsum
        let bd = Infinity
        for (let k = 0; k < m; k++) {
          const o = ids[k] * 3, dL = lab[o] - wL, da = lab[o + 1] - wa, db = lab[o + 2] - wb, dd = dL * dL + da * da + db * db
          if (dd < bd) { bd = dd; pick = k }
        }
      }
      const o = ids[pick] * 3
      out[c * 3] = lab[o]; out[c * 3 + 1] = lab[o + 1]; out[c * 3 + 2] = lab[o + 2]
      let close = 0
      for (let k = 0; k < m; k++) {
        const p = ids[k] * 3, dL = lab[p] - lab[o], da = lab[p + 1] - lab[o + 1], db = lab[p + 2] - lab[o + 2]
        if (dL * dL + da * da + db * db < 0.05 * 0.05) close++
      }
      dominance[c] = close / m
    }
  }
  return { w: targetW, h: targetH, lab: out, alpha, dominance }
}

/** Premultiplied linear source (4 floats/px). */
function linearPremul(img: Image) {
  const W = img.width, H = img.height, d = img.data, src = new Float32Array(W * H * 4)
  for (let p = 0; p < W * H; p++) {
    const al = d[p * 4 + 3] / 255
    src[p * 4] = SRGB_TO_LINEAR[d[p * 4]] * al; src[p * 4 + 1] = SRGB_TO_LINEAR[d[p * 4 + 1]] * al
    src[p * 4 + 2] = SRGB_TO_LINEAR[d[p * 4 + 2]] * al; src[p * 4 + 3] = al
  }
  return src
}

/** areaCells(img, sw, sh) -> Cells: plain linear-light area cells (opaque at coverage >= 0.5), e.g. for a background mask. */
export function areaCells(img: Image, sw: number, sh: number) {
  const { lab, A } = areaResample(linearPremul(img), img.width, img.height, sw, sh)
  return { w: sw, h: sh, lab: Float32Array.from(lab), alpha: Uint8Array.from(A, (a) => (a >= 0.5 ? 255 : 0)), dominance: new Float32Array(sw * sh).fill(1) }
}

/** The linear-light area downsample to 4 x target that Smooth and Adaptive choose their colours from. */
export const workingImage = (img: Image, targetW: number, targetH: number) =>
  areaResample(linearPremul(img), img.width, img.height, targetW * 4, targetH * 4)

export const resampleToTarget = (img: Image, targetW: number, targetH: number, cutout = false) =>
  smoothCells(workingImage(img, targetW, targetH), img, targetW, targetH, cutout)

/**
 * smoothCells(workingImage, img, targetW, targetH) -> Cells: linear-light area downsample to S = 4 x target,
 * SAT Kuwahara (r = 2), then the Step 5b selection (with thin-feature ridges).
 * When the source resolves the working grid on both axes, recover paired interior dots.
 */
export function smoothCells(
  { lab, A }: ReturnType<typeof workingImage>, img: Image, targetW: number, targetH: number, cutout = false,
  ridge = ridges(lab, A, targetW, targetH),
) {
  const cells = select(kuwahara(lab, A, targetW * 4, targetH * 4, 2), A, targetW, targetH, lab, ridge)

  // select guarantees at least eight covered samples in every visible cell.
  // On cutouts Clean keeps supported outlines dark and flattens
  // midtones while favoring samples close to the selected color's chroma.
  if (cutout) {
    const sw = targetW * 4
    for (let p = 0; p < cells.alpha.length; p++) {
      if (!cells.alpha[p]) continue
      const x = p % targetW, start = (p - x) * 16 + x * 4
      const rim = (x && !cells.alpha[p - 1]) || (x + 1 < targetW && !cells.alpha[p + 1]) ||
        (p >= targetW && !cells.alpha[p - targetW]) || (p + targetW < cells.alpha.length && !cells.alpha[p + targetW])
      let first = -1, dark = 0, sum = 0, n = 0
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
        const q = start + j * sw + i
        if (A[q] < 0.5) continue
        sum += lab[q * 3]
        n++
        if (lab[q * 3] <= 0.35) dark++
        if (first < 0 || lab[q * 3] < lab[first * 3]) first = q
      }
      let pick = first
      if (!rim || dark < 2) {
        const c = p * 3, L = cells.lab[c]
        const lift = sum / n - L
        // Keep ink and glints. A colored stroke can sit well below the
        // footprint mean even when it is lighter than the outline cutoff.
        if (L <= 0.35 || L > 0.65 || lift >= 0.15) continue
        const aim = L + lift * 0.8
        let best = Infinity
        for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
          const q = start + j * sw + i
          if (A[q] < 0.5) continue
          const k = q * 3
          const d = (lab[k] - aim) ** 2 + (lab[k + 1] - cells.lab[c + 1]) ** 2 + (lab[k + 2] - cells.lab[c + 2]) ** 2
          if (d < best) { best = d; pick = q }
        }
      }
      for (let k = 0; k < 3; k++) cells.lab[p * 3 + k] = lab[pick * 3 + k]
    }
  }
  if (img.width >= targetW * 4 && img.height >= targetH * 4) restorePairedDots(lab, A, cells)
  return cells
}

const TAU_LO = 0.05 // ΔE (toe-L OKLab) under which two palette entries vote as one tone group
const TAU_HI = 0.15, BETA = 10 // salience: groups farther than TAU_HI from the regional color get boosted
const THIN_MIN = 0.25 // minimum opaque coverage for a thin-silhouette (ridge) cell
const FEAT = 0.4 // a source feature (tone-group component) needs this many output cells of area to be salient
const BRIDGE = 0.15 // feature coverage that lets a cell bridge a 1-cell gap between two cells of that feature
const EXTREME = 9, EXTREME_FEAT = 0.15 // extreme ratio: source px per output cell (r ~ 4.5); interior feature coverage floor
const NEAR_NATIVE = 1.5 // below this many source px per output cell, busy-spot accents from small source features stay
const TEXTURE = 4 // this many separate source pieces of a color near a cell make it texture, not an accent
const ACCENT = 2 // source components under this many output cells of area are intentional accents
const CONTINUITY = 1.5 // at >= this many source px per output side the outline-continuity steps run in both modes (D62)
const OL_FOOT = 0.25 // a silhouette cell whose own footprint is at least this much source outline takes the outline group
export const COVERAGE_BUDGET = 1 << 25 // max output cells x palette entries per coverage table (2 Float32 tables, 128 MiB each)

/**
 * reduceToTarget(indexed, tw, th) -> Indexed + dominance (Step 8, any ratio): native pixel art onto
 * a tw x th grid by exact fractional coverage. Palette entries are first merged into tone groups
 * (within TAU_LO of a more frequent entry; chroma counts double). Then per output cell:
 * 1. alpha: opaque coverage ≥ 0.5, or ≥ THIN_MIN where the cell is the ridge across a thin part;
 * 2. color: the group with the most coverage, unless a salient group (> TAU_HI from the 3x3
 *    regional group) from a source feature of ≥ FEAT cells is the ridge across that feature and
 *    its contrast-boosted coverage beats the rest of the cell (one cell per line crossing); a
 *    plain cell that joins two separate pieces of such a feature line bridges the gap;
 * 3. orphans keep only as accents (distinct from all neighbors; calm spot or a small source
 *    feature), else take the neighbor mode: no specks, no dashes from cut-off strands;
 * 4. outline: if most of the source silhouette is darker than inside, every output silhouette
 *    cell takes the dominant outline group near its footprint (closed 1 px outline).
 * Cleanup passes (gap bridging, step 3 and step 4) run only with `clean`; `changed` counts the
 * cells each one changed. Large reductions (>= CONTINUITY source px per output side) instead run
 * gap bridging in both modes, then two core outline-continuity steps (D62): `footprint` (a silhouette
 * cell whose own footprint is >= OL_FOOT source outline takes the outline group) and `gap` (a
 * silhouette cell joining two separate pieces of the output outline takes it); `steps` counts these
 * core changes, never `changed`. tw x th x K above COVERAGE_BUDGET throws 'algorithm-budget-exceeded'.
 * 5. shade: the cell's final entry is the member that covers over half of the winning group's part (D128).
 * dominance (for cleanup) = 1 for feature/accent/outline picks, else the winner's coverage share.
 */
export function reduceToTarget(indexed: Indexed, tw: number, th: number, { clean = true } = {}) {
  const { w, h, index, palette } = indexed, K = palette.length / 3, n = tw * th
  if (n * K > COVERAGE_BUDGET) throw new PixilateError('algorithm-budget-exceeded', `coverage table ${tw}x${th} cells x ${K} colors exceeds ${COVERAGE_BUDGET}`)
  const changed = { bridge: 0, orphan: 0, outline: 0 }, steps = { bridge: 0, footprint: 0, gap: 0 }
  const P = toe(palette)
  // tone groups: entries within TAU_LO of a more frequent entry join it (greedy by source count)
  // (group distance doubles chroma: hue/chroma shifts are features, small lightness steps are shading)
  const D = new Float32Array(K * K), DG = new Float32Array(K * K), uses = new Int32Array(K), rep = new Int16Array(K).fill(-1)
  for (let i = 0; i < K; i++) for (let j = 0; j < K; j++) {
    const dL = P[i * 3] - P[j * 3], da = P[i * 3 + 1] - P[j * 3 + 1], db = P[i * 3 + 2] - P[j * 3 + 2]
    D[i * K + j] = Math.sqrt(dL * dL + da * da + db * db)
    DG[i * K + j] = Math.sqrt(dL * dL + 4 * (da * da + db * db))
  }
  for (const v of index) if (v >= 0) uses[v]++
  const order = Array.from({ length: K }, (_, i) => i).sort((a, b) => uses[b] - uses[a] || a - b)
  for (const i of order) {
    if (!uses[i]) continue
    for (const j of order) if (rep[j] === j && DG[i * K + j] < TAU_LO) { rep[i] = j; break }
    if (rep[i] < 0) rep[i] = i
  }
  const G = Int16Array.from(index, (v) => (v < 0 ? -1 : rep[v])) // source as tone groups
  // source features: 8-connected same-group components; big = area >= FEAT output cells
  const size = new Int32Array(w * h), root = new Int32Array(w * h), seen = new Uint8Array(w * h), queue = new Int32Array(w * h)
  const cellArea = (w / tw) * (h / th), large = cellArea >= CONTINUITY * CONTINUITY
  for (let s0 = 0; s0 < w * h; s0++) {
    const g = G[s0]
    if (g < 0 || seen[s0]) continue
    let head = 0, tail = 0
    queue[tail++] = s0; seen[s0] = 1
    while (head < tail) {
      const p = queue[head++], x = p % w, y = (p - x) / w
      const left = x === 0 ? 0 : -1, right = x === w - 1 ? 0 : 1
      const top = y === 0 ? p : p - w, bottom = y === h - 1 ? p : p + w
      for (let row = top; row <= bottom; row += w) for (let q = row + left; q <= row + right; q++) {
        if (!seen[q] && G[q] === g) { seen[q] = 1; queue[tail++] = q }
      }
    }
    for (let i = 0; i < tail; i++) { size[queue[i]] = tail; root[queue[i]] = s0 }
  }
  // coverage per (cell, group): all source pixels (cov) and feature pixels only (covB)
  const tx = boxTaps(w, tw), ty = boxTaps(h, th), cov = new Float32Array(n * K), covB = new Float32Array(n * K), A = new Float32Array(n)
  for (let Y = 0; Y < th; Y++) for (let X = 0; X < tw; X++) {
    const c = Y * tw + X
    for (let j = 0; j < ty.len[Y]; j++) {
      const row = (ty.start[Y] + j) * w, wy = ty.w[ty.off[Y] + j]
      for (let i = 0; i < tx.len[X]; i++) {
        const p = row + tx.start[X] + i, v = G[p]
        if (v < 0) continue
        const wt = wy * tx.w[tx.off[X] + i]
        cov[c * K + v] += wt; A[c] += wt
        if (size[p] >= FEAT * cellArea) covB[c * K + v] += wt
      }
    }
  }
  // source outline: silhouette pixels darker than their inward neighbors (ol); gOut = its main
  // group, or -1 when under half the silhouette is outline (lineless art, opaque scenes)
  const ol = new Uint8Array(w * h), N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]]
  let gOut = -1
  if (index.some((v: number) => v < 0)) {
    const src = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? -1 : index[y * w + x])
    const sb = new Uint8Array(w * h), olCount = new Int32Array(K)
    let nb = 0, no = 0
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (src(x, y) >= 0 && N4.some(([dx, dy]) => src(x + dx, y + dy) < 0)) sb[y * w + x] = 1
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const p = y * w + x
      if (!sb[p]) continue
      let s = 0, m = 0
      for (const [dx, dy] of N4) { const v = src(x + dx, y + dy); if (v >= 0 && !sb[(y + dy) * w + x + dx]) { s += P[v * 3]; m++ } }
      if (!m) continue // thin part: classified below by the dominant outline group
      nb++
      if (P[G[p] * 3] <= s / m - 0.05) { ol[p] = 1; no++; olCount[G[p]]++ }
    }
    let g = 0
    for (let k = 1; k < K; k++) if (olCount[k] > olCount[g]) g = k
    for (let p = 0; p < w * h; p++) if (sb[p] && !ol[p] && G[p] === g) ol[p] = 1
    if (nb && no * 2 >= nb && olCount[g] * 4 >= nb) gOut = g // one outline group holds a real share of it (not an edge-noise band)
  }

  const at = (arr: Float32Array<ArrayBuffer>, k: number) => (X: number, Y: number) => (X < 0 || Y < 0 || X >= tw || Y >= th ? 0 : arr[(Y * tw + X) * K + k])
  // ridge test (ties go to the lower index): v is the across-feature maximum along x or y, and no
  // 4-neighbor holds more (a line's flank is no ridge)
  const ridge = (f: (x: number, y: number) => number, X: number, Y: number) => {
    const v = f(X, Y), l = f(X - 1, Y), r = f(X + 1, Y), u = f(X, Y - 1), d = f(X, Y + 1)
    return v >= Math.max(l, r, u, d) && ((v >= l && v > r) || (v >= u && v > d))
  }
  const Af = (X: number, Y: number) => (X < 0 || Y < 0 || X >= tw || Y >= th ? 0 : A[Y * tw + X])

  const out = new Int16Array(n).fill(-1), dominance = new Float32Array(n).fill(1), reg = new Float64Array(K)
  const ctx = new Int16Array(n), feat = new Int16Array(n).fill(-1), picked = new Uint8Array(n)
  const op = new Uint8Array(n)
  for (let Y = 0; Y < th; Y++) for (let X = 0; X < tw; X++) op[Y * tw + X] = A[Y * tw + X] >= 0.5 || (A[Y * tw + X] >= THIN_MIN && ridge(Af, X, Y)) ? 1 : 0
  const opaqueAt = (x: number, y: number) => x >= 0 && y >= 0 && x < tw && y < th && op[y * tw + x]
  // extreme ratios (16 px from 100+): interior cells read as flat masses, as a pixel artist draws
  // them. The outline group cannot win them by plain coverage (a big footprint sums every line into
  // a dark mass; the outline stays on the silhouette), and only features covering ≥ EXTREME_FEAT of
  // the cell (eyes, not hair strands) override the vote.
  const extreme = cellArea >= EXTREME
  const inner = (X: number, Y: number) => opaqueAt(X - 1, Y) && opaqueAt(X + 1, Y) && opaqueAt(X, Y - 1) && opaqueAt(X, Y + 1)
  // best salient feature at c whose boosted coverage beats the rest of the cell; with `claim` (pass
  // 2), neighbors won by a different feature do not count against the ridge (an iris under a lash)
  const feature = (X: number, Y: number, claim: Int16Array<ArrayBuffer>|null) => {
    const c = Y * tw + X, a = A[c]
    let f = -1, fm = 0
    for (let k = 0; k < K; k++) {
      const g = cov[c * K + k], gb = covB[c * K + k], d = D[k * K + ctx[c]]
      if (!gb || d <= TAU_HI || (extreme && gb < EXTREME_FEAT && inner(X, Y))) continue
      const fk = claim ? (x: number, y: number) => (x < 0 || y < 0 || x >= tw || y >= th || (claim[y * tw + x] >= 0 && claim[y * tw + x] !== k) ? 0 : covB[(y * tw + x) * K + k]) : at(covB, k)
      if (!ridge(fk, X, Y)) continue
      const m = gb * (1 + BETA * (d - TAU_HI)) - (a - g)
      if (m > fm) { fm = m; f = k }
    }
    return f
  }
  for (let Y = 0; Y < th; Y++) for (let X = 0; X < tw; X++) {
    const c = Y * tw + X, a = A[c]
    if (!op[c]) continue
    // regional color: the group with the most coverage over the 3x3 neighborhood
    reg.fill(0)
    for (let y = Math.max(0, Y - 1); y <= Math.min(th - 1, Y + 1); y++) for (let x = Math.max(0, X - 1); x <= Math.min(tw - 1, X + 1); x++) {
      for (let k = 0, o = (y * tw + x) * K; k < K; k++) reg[k] += cov[o + k]
    }
    const skip = extreme && gOut >= 0 && inner(X, Y) && cov[c * K + gOut] < a ? gOut : -1
    let best = skip === 0 ? 1 : 0, r = 0
    for (let k = 1; k < K; k++) { if (reg[k] > reg[r]) r = k; if (k !== skip && cov[c * K + k] > cov[c * K + best]) best = k }
    ctx[c] = r
    feat[c] = feature(X, Y, null)
    picked[c] = feat[c] >= 0 ? 1 : 0
    out[c] = feat[c] >= 0 ? feat[c] : best
    dominance[c] = feat[c] >= 0 ? 1 : Math.min(a, cov[c * K + best] / a)
  }
  for (let Y = 0; Y < th; Y++) for (let X = 0; X < tw; X++) {
    const c = Y * tw + X
    if (out[c] < 0 || feat[c] >= 0) continue
    const f = feature(X, Y, feat)
    if (f >= 0) { out[c] = f; dominance[c] = 1; picked[c] = 1 }
  }
  // bridge 1-cell gaps in lines: a plain (non-feature) cell that would join two separate pieces of
  // a contrasting group k among its 8 neighbors, and whose footprint holds part of a k feature,
  // takes k (line steps that no cell's ridge claimed). The pieces must be one source line thinner
  // than an output cell: at least two of them hold the same source feature component, and that
  // component crosses this cell with a run thinner than a cell side (a thick stroke cannot lose a
  // step to the reduction; dots, dither and separate strokes are not bridged into blobs).
  // A core step on large reductions (counted in `steps`), else a Clean pass.
  if (clean || large) {
    const old = Int16Array.from(out), NB = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]]
    const nv = new Int16Array(8), cc = new Int8Array(8), side = Math.sqrt(cellArea)
    const run = new Int32Array(w * h) // min(horizontal, vertical) same-group run through each pixel
    {
      const hr = new Int32Array(w * h), vr = new Int32Array(w * h)
      for (let y = 0; y < h; y++) for (let x = 0, s0 = 0; x <= w; x++) if (x === w || (x > s0 && G[y * w + x] !== G[y * w + s0])) { for (let i = s0; i < x; i++) hr[y * w + i] = x - s0; s0 = x }
      for (let x = 0; x < w; x++) for (let y = 0, s0 = 0; y <= h; y++) if (y === h || (y > s0 && G[y * w + x] !== G[s0 * w + x])) { for (let i = s0; i < y; i++) vr[i * w + x] = y - s0; s0 = y }
      for (let p = 0; p < w * h; p++) run[p] = Math.min(hr[p], vr[p])
    }
    const rootsIn = (X: number, Y: number, k: number, into: Set<number>, thin?: boolean) => { // feature component roots of group k in the cell footprint
      for (let y = ty.start[Y]; y < ty.start[Y] + ty.len[Y]; y++) for (let x = tx.start[X]; x < tx.start[X] + tx.len[X]; x++) {
        const p = y * w + x
        if (G[p] === k && size[p] >= FEAT * cellArea && (!thin || run[p] < side)) into.add(root[p])
      }
      return into
    }
    const sameLine = (X: number, Y: number, k: number, pieces: number) => {
      const R = rootsIn(X, Y, k, new Set(), true)
      let hits = 0
      for (let piece = 0; piece < pieces; piece++) {
        const S = new Set<number>()
        for (let j = 0; j < 8; j++) if (cc[j] === piece && nv[j] === k) rootsIn(X + NB[j][0], Y + NB[j][1], k, S)
        for (const r of S) if (R.has(r)) { hits++; break }
      }
      return hits >= 2
    }
    for (let Y = 0; Y < th; Y++) for (let X = 0; X < tw; X++) {
      const c = Y * tw + X, v = old[c]
      if (v < 0 || picked[c]) continue
      for (let i = 0; i < 8; i++) { const x = X + NB[i][0], y = Y + NB[i][1]; nv[i] = x < 0 || y < 0 || x >= tw || y >= th ? -1 : old[y * tw + x] }
      let pick = -1
      for (let i = 0; i < 8; i++) {
        const k = nv[i]
        if (k < 0 || k === v || covB[c * K + k] < BRIDGE || D[k * K + v] <= TAU_HI || (pick >= 0 && covB[c * K + k] <= covB[c * K + pick])) continue
        // separate pieces of k around c: ring members joined when 8-adjacent to each other
        cc.fill(-1)
        let pieces = 0
        for (let j = 0; j < 8; j++) {
          if (nv[j] !== k || cc[j] >= 0) continue
          const stack: number[] = [j]; cc[j] = pieces
          while (stack.length) {
            const q = stack.pop()!
            for (let t = 0; t < 8; t++) if (nv[t] === k && cc[t] < 0 && Math.abs(NB[t][0] - NB[q][0]) <= 1 && Math.abs(NB[t][1] - NB[q][1]) <= 1) { cc[t] = pieces; stack.push(t) }
          }
          pieces++
        }
        if (pieces >= 2 && sameLine(X, Y, k, pieces)) pick = k
      }
      if (pick >= 0) { out[c] = pick; dominance[c] = 1; if (large) steps.bridge++; else changed.bridge++ }
    }
  }

  // D62 outline continuity on large reductions (core, both modes): a 1-px source outline covers a
  // fraction of a cell, so the vote breaks it. A silhouette cell that is not the outline group takes
  // it when (footprint) its own footprint is >= OL_FOOT source outline pixels of that group, or (gap)
  // it joins two separate 8-connected pieces of the output outline among its 8 neighbours and its
  // footprint grown by one cell holds such a pixel. A salient pick of another colour (a light staff,
  // an eye on the edge) keeps its colour. Each step decides all cells first, then applies.
  if (large && gOut >= 0) {
    const oat = (X: number, Y: number) => (X < 0 || Y < 0 || X >= tw || Y >= th ? -1 : out[Y * tw + X])
    const sil = (X: number, Y: number) => oat(X, Y) >= 0 && N4.some(([dx, dy]) => oat(X + dx, Y + dy) < 0)
    const keep = (c: number) => out[c] < 0 || out[c] === gOut || (picked[c] && D[out[c] * K + gOut] > TAU_HI)
    let res = Int16Array.from(out)
    for (let Y = 0; Y < th; Y++) for (let X = 0; X < tw; X++) {
      const c = Y * tw + X
      if (keep(c) || !sil(X, Y)) continue
      let f = 0
      for (let j = 0; j < ty.len[Y]; j++) {
        const row = (ty.start[Y] + j) * w, wy = ty.w[ty.off[Y] + j]
        for (let i = 0; i < tx.len[X]; i++) { const p = row + tx.start[X] + i; if (ol[p] && G[p] === gOut) f += wy * tx.w[tx.off[X] + i] }
      }
      if (f >= OL_FOOT) { res[c] = gOut; dominance[c] = 1; steps.footprint++ }
    }
    out.set(res)
    res = Int16Array.from(out)
    const NB = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]], ring = new Uint8Array(8), lab = new Int8Array(8)
    const ry = Math.ceil(h / th), rx = Math.ceil(w / tw)
    for (let Y = 0; Y < th; Y++) for (let X = 0; X < tw; X++) {
      const c = Y * tw + X
      if (keep(c) || !sil(X, Y)) continue
      for (let i = 0; i < 8; i++) { const x = X + NB[i][0], y = Y + NB[i][1]; ring[i] = oat(x, y) === gOut && sil(x, y) ? 1 : 0 }
      let pieces = 0
      lab.fill(-1)
      for (let i = 0; i < 8; i++) {
        if (!ring[i] || lab[i] >= 0) continue
        const stack = [i]; lab[i] = pieces
        while (stack.length) {
          const q = stack.pop()!
          for (let t = 0; t < 8; t++) if (ring[t] && lab[t] < 0 && Math.abs(NB[t][0] - NB[q][0]) <= 1 && Math.abs(NB[t][1] - NB[q][1]) <= 1) { lab[t] = pieces; stack.push(t) }
        }
        pieces++
      }
      if (pieces < 2) continue
      let near = false
      for (let y = Math.max(0, ty.start[Y] - ry); y < Math.min(h, ty.start[Y] + ty.len[Y] + ry) && !near; y++) for (let x = Math.max(0, tx.start[X] - rx); x < Math.min(w, tx.start[X] + tx.len[X] + rx); x++) if (ol[y * w + x] && G[y * w + x] === gOut) { near = true; break }
      if (near) { res[c] = gOut; dominance[c] = 1; steps.gap++ }
    }
    out.set(res)
  }

  // orphans (no same-group 8-neighbor) survive only as accents: distinct (> TAU_HI) from every
  // opaque neighbor, and either in a calm spot (<= 3 neighbor groups) or a small isolated feature
  // in the source too (eye, glint). Others (specks, cut-off strand pieces) take the neighbor mode.
  if (clean) {
    const old = Int16Array.from(out), nb = new Int16Array(8), rootSeen = new Int32Array(TEXTURE)
    for (let Y = 0; Y < th; Y++) for (let X = 0; X < tw; X++) {
      const c = Y * tw + X, v = old[c]
      if (v < 0) continue
      let m = 0, same = false
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const x = X + dx, y = Y + dy
        if ((dx || dy) && x >= 0 && y >= 0 && x < tw && y < th && old[y * tw + x] >= 0) { nb[m++] = old[y * tw + x]; if (nb[m - 1] === v) same = true }
      }
      if (same || !m) continue
      let groups = 0, minD = Infinity, mode = -1, mc = 0
      for (let i = 0; i < m; i++) {
        let cnt = 0, first = true
        for (let j = 0; j < m; j++) { if (nb[j] === nb[i]) cnt++; if (j < i && nb[j] === nb[i]) first = false }
        if (first) groups++
        if (cnt > mc || (cnt === mc && nb[i] < mode)) { mc = cnt; mode = nb[i] }
        minD = Math.min(minD, D[v * K + nb[i]])
      }
      if (minD > TAU_HI) {
        // separate source pieces of v around c (5x5 cells, 3x3 at extreme ratios): an accent is a few, texture many
        const R = extreme ? 1 : 2, xa = Math.max(0, X - R), xb = Math.min(tw - 1, X + R), ya = Math.max(0, Y - R), yb = Math.min(th - 1, Y + R)
        const x0 = tx.start[xa], x1 = tx.start[xb] + tx.len[xb], y0 = ty.start[ya], y1 = ty.start[yb] + ty.len[yb]
        let pieces = 0, src = 0
        for (let y = y0; y < y1 && pieces < TEXTURE; y++) for (let x = x0; x < x1 && pieces < TEXTURE; x++) {
          const p = y * w + x
          if (G[p] !== v) continue
          let known = false
          for (let i = 0; i < pieces; i++) if (rootSeen[i] === root[p]) known = true
          if (!known) rootSeen[pieces++] = root[p]
          src = Math.max(src, size[p])
        }
        // calm accent (eye, glint), or a compact feature filling most of its cell (an eye under busy shading)
        if (pieces < TEXTURE && (groups <= 3 || cov[c * K + v] >= 0.5 * A[c])) continue
        if (cellArea < NEAR_NATIVE && src < ACCENT * cellArea) continue // near-native small detail
      }
      if (out[c] !== mode) changed.orphan++
      out[c] = mode
      dominance[c] = 1
    }
  }

  // outline rebuild: each output silhouette cell takes the outline group found near its footprint
  if (clean && gOut >= 0) {
    const cnt = new Int32Array(K), oat = (X: number, Y: number) => (X < 0 || Y < 0 || X >= tw || Y >= th ? -1 : out[Y * tw + X])
    const res = Int16Array.from(out)
    for (let Y = 0; Y < th; Y++) for (let X = 0; X < tw; X++) {
      const c = Y * tw + X
      if (out[c] < 0 || !N4.some(([dx, dy]) => oat(X + dx, Y + dy) < 0)) continue
      // a salient feature's ridge on a thin protrusion (transparency within 2 cells on both opposite
      // sides: a staff, an antenna) keeps its colour; only the true outer boundary takes the outline
      const gap = (dx: number, dy: number) => oat(X + dx, Y + dy) < 0 || oat(X + 2 * dx, Y + 2 * dy) < 0
      if (picked[c] && out[c] !== gOut && ((gap(-1, 0) && gap(1, 0)) || (gap(0, -1) && gap(0, 1)))) continue
      cnt.fill(0)
      // footprint grown by one output cell: neighboring outline cells agree on the color
      const ry = Math.ceil(h / th), rx = Math.ceil(w / tw)
      const y0 = Math.max(0, ty.start[Y] - ry), y1 = Math.min(h, ty.start[Y] + ty.len[Y] + ry)
      const x0 = Math.max(0, tx.start[X] - rx), x1 = Math.min(w, tx.start[X] + tx.len[X] + rx)
      let k = -1
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const p = y * w + x
        if (ol[p] && ++cnt[G[p]] > (k < 0 ? 0 : cnt[k])) k = G[p]
      }
      // one outline color unless this stretch is clearly another (a colored selout)
      if (k >= 0) { res[c] = D[k * K + gOut] > TAU_HI ? k : gOut; dominance[c] = 1 }
    }
    for (let c = 0; c < n; c++) if (res[c] !== out[c]) changed.outline++
    out.set(res)
  }
  // an isolated cell that is mostly a source feature (spark, dot) is content, not a speck: full
  // dominance keeps cleanup's island rule off it
  for (let Y = 0; Y < th; Y++) for (let X = 0; X < tw; X++) {
    const c = Y * tw + X, k = out[c]
    if (k < 0 || covB[c * K + k] < 0.5 * cov[c * K + k]) continue
    let alone = true
    for (let dy = -1; dy <= 1 && alone; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && X + dx >= 0 && Y + dy >= 0 && X + dx < tw && Y + dy < th && out[(Y + dy) * tw + X + dx] >= 0) { alone = false; break }
    if (alone) dominance[c] = 1
  }
  // D128: the vote is per tone group, the shade is not: a cell takes the member that covers over half of its group's part, so
  // a dark cliff and the night sky behind it stay apart. Outline cells keep the one outline colour, and only
  // pixels inside their tone group count: the others are blended borders.
  const hasShades = new Uint8Array(K)
  for (let v = 0; v < K; v++) if (rep[v] >= 0 && rep[v] !== v && rep[v] !== gOut) hasShades[rep[v]] = 1
  if (!hasShades.some(Boolean)) return { w: tw, h: th, index: out, palette, rgb: indexed.rgb, dominance, changed, steps }
  const inside = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y * w + x, g = G[p]
    if (hasShades[g] && (!x || G[p - 1] === g) && (x === w - 1 || G[p + 1] === g) &&
        (!y || G[p - w] === g) && (y === h - 1 || G[p + w] === g)) inside[p] = 1
  }
  const share = new Float64Array(K)
  const used: number[] = []
  for (let Y = 0; Y < th; Y++) for (let X = 0; X < tw; X++) {
    const c = Y * tw + X, k = out[c]
    if (!hasShades[k]) continue
    let best = k
    used.length = 0
    let covered = 0
    for (let j = 0; j < ty.len[Y]; j++) {
      const row = (ty.start[Y] + j) * w + tx.start[X], wy = ty.w[ty.off[Y] + j]
      for (let i = 0; i < tx.len[X]; i++) {
        const p = row + i
        if (G[p] !== k) continue
        const part = wy * tx.w[tx.off[X] + i]
        covered += part
        if (!inside[p]) continue
        const v = index[p]
        if (!share[v]) used.push(v)
        share[v] += part
      }
    }
    for (const v of used) if (share[v] > share[best] || (share[v] === share[best] && v < best)) best = v
    if (2 * share[best] > covered) out[c] = best
    for (const v of used) share[v] = 0
  }
  // a shade no neighbour shares follows the most common shade of its group around it: no low-contrast specks
  const shades = Int16Array.from(out)
  for (let Y = 0; Y < th; Y++) for (let X = 0; X < tw; X++) {
    const c = Y * tw + X, v = shades[c]
    if (v < 0 || !hasShades[rep[v]]) continue
    used.length = 0
    let best = v
    for (let y = Math.max(0, Y - 1); y <= Math.min(th - 1, Y + 1); y++) for (let x = Math.max(0, X - 1); x <= Math.min(tw - 1, X + 1); x++) {
      const u = shades[y * tw + x]
      if ((x === X && y === Y) || u < 0 || rep[u] !== rep[v]) continue
      if (!share[u]) used.push(u)
      share[u]++
    }
    if (!share[v]) for (const u of used) if (best === v || share[u] > share[best] || (share[u] === share[best] && u < best)) best = u
    for (const u of used) share[u] = 0
    out[c] = best
  }
  return { w: tw, h: th, index: out, palette, rgb: indexed.rgb, dominance, changed, steps }
}

/** Nearest-neighbor integer upscale. */
export function upscaleInteger(indexed: Indexed, kx: number, ky: number) {
  const { w, h, index, palette } = indexed, ow = w * kx, out = new Int16Array(ow * h * ky)
  for (let y = 0; y < h * ky; y++) for (let x = 0; x < ow; x++) out[y * ow + x] = index[((y / ky) | 0) * w + ((x / kx) | 0)]
  return { w: ow, h: h * ky, index: out, palette, rgb: indexed.rgb }
}

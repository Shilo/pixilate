import type { Image, Grid, Axis, Numbers, Pair, GridCandidate, WarpAxis } from './types.ts'
type EdgeProfile = ReturnType<typeof edgeProfiles>
type Spectrum = ReturnType<typeof spectrum>
type AxisSetup = ReturnType<typeof setupAxis>
export interface EdgeState { pr: EdgeProfile; axes: AxisSetup[]; lines: ReturnType<typeof sampleLines>[] }
export interface GridOptions { targetW?: number; targetH?: number; mask?: Uint8Array | null; preset?: { jpegStrict?: boolean }; profile?: string; noRefine?: boolean; edges?: Map<string, EdgeState> | null; noDrift?: boolean }

/** Uniform integer scaling, including an unchanged lattice. */
export function cellScale(cols: number, rows: number, width: number, height: number) {
  const scale = width / cols
  return Number.isInteger(scale) && scale >= 1 && height === scale * rows ? scale : 0
}
// Grid detection (contract Step 3): recover the fake-pixel lattice per axis — period, phase and
// (optionally drifting) cut positions — plus a gridded/illustration verdict with evidence.
// Deterministic: + - * / sqrt floor round abs only; twiddles come from color.js sinDet/cosDet;
// every argmax keeps the first (lowest-index) maximum.
import { srgbToOklab, sinDet, cosDet } from './color.ts'

const TWO_PI = 6.283185307179586
const FLOOR = 8 // per-term L1 noise floor (sum of 4 premultiplied channels): flat-area grain/JPEG noise
const QMIN = 2.1 // smallest period searched
const QUAL = 0.78 // smallest-qualified rule
const LINES = 96 // sampled rows/columns for the within-cell uniformity guard
const FINE = 24 // D98: fine bands per axis for band-local (drifting) cuts

// ---------------------------------------------------------------- FFT (radix-2, table twiddles)

const twiddles = new Map() // N -> { c, s }; built once per size, deterministic values
function tw(N: number) {
  let t = twiddles.get(N)
  if (!t) {
    const c = new Float64Array(N / 2), s = new Float64Array(N / 2)
    for (let k = 0; k < N / 2; k++) { c[k] = cosDet((TWO_PI * k) / N); s[k] = sinDet((TWO_PI * k) / N) }
    twiddles.set(N, (t = { c, s }))
  }
  return t
}

/** In-place forward FFT (e^{-i}), N a power of two. */
function fft(re: Float64Array, im: Float64Array) {
  const n = re.length, { c, s } = tw(n)
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1, step = n / size
    for (let i = 0; i < n; i += size) {
      for (let k = 0; k < half; k++) {
        const wr = c[k * step], wi = -s[k * step], a = i + k, b = a + half
        const xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi
      }
    }
  }
}

// ---------------------------------------------------------------- edge profiles

/**
 * Premultiplied per-channel L1 differences between adjacent pixels, soft-thresholded by FLOOR
 * (flat backgrounds and grain contribute nothing), clamped at the p95 of unmasked terms above the
 * median, summed per boundary. Boundary i sits between pixel i-1 and i (P[0] = P[len] = 0).
 * Also: 3 band profiles per axis (for windowed agreement) and period-8 JPEG blockiness.
 * profile 'd2': boundary-centred second differences |d(i+1) - d(i-1)| (d = the first difference)
 * replace them: a smooth (bilinear/bicubic) upscale has no steps, its lattice is in the slope kinks
 * at the sample centres (no blockiness then).
 */
function edgeProfiles(img: Image, mask?: Uint8Array | null, profile = 'd1') {
  const W = img.width, H = img.height, d = img.data, n = W * H
  const pm = new Uint8Array(n * 4)
  for (let o = 0; o < n * 4; o += 4) {
    const a = d[o + 3]
    pm[o + 3] = a
    if (a === 255) { pm[o] = d[o]; pm[o + 1] = d[o + 1]; pm[o + 2] = d[o + 2] }
    else { pm[o] = (d[o] * a + 127) / 255; pm[o + 1] = (d[o + 1] * a + 127) / 255; pm[o + 2] = (d[o + 2] * a + 127) / 255 }
  }
  const tx = new Uint16Array(n), ty = new Uint16Array(n), hist = new Float64Array(1021)
  let terms = 0
  // Blockiness: mean small difference by position mod 7/8/9 (period 8 = JPEG, 7/9 = controls).
  const bs = [new Float64Array(7), new Float64Array(8), new Float64Array(9)], bc = bs.map((a) => new Float64Array(a.length))
  const block = (pos: number, v: number) => { for (let m = 0; m < 3; m++) { const r = pos % (7 + m); bs[m][r] += v; bc[m][r]++ } }
  const d2 = profile === 'd2' // its terms read pixels -2..+1 along the axis; the mask test covers all four
  const sd = (o: number, s: number) => { // second difference at the boundary before pixel offset o (s = pixel stride in bytes), clamped
    let v = 0
    for (let c = 0; c < 4; c++) v += Math.abs(pm[o + s + c] - pm[o + c] - pm[o - s + c] + pm[o - 2 * s + c])
    return v < 1020 + FLOOR ? v : 1020 + FLOOR
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = y * W + x, o = p * 4
      if ((d2 ? x >= 2 && x < W - 1 : x > 0) && !(mask && (mask[p] || mask[p - 1] || (d2 && (mask[p - 2] || mask[p + 1]))))) {
        const v = d2 ? sd(o, 4) : Math.abs(pm[o] - pm[o - 4]) + Math.abs(pm[o + 1] - pm[o - 3]) + Math.abs(pm[o + 2] - pm[o - 2]) + Math.abs(pm[o + 3] - pm[o - 1])
        if (!d2 && v < 12 && (y & 3) === 0) block(x, v)
        terms++
        if (v > FLOOR) { tx[p] = v - FLOOR; hist[v - FLOOR]++ } else hist[0]++
      }
      if ((d2 ? y >= 2 && y < H - 1 : y > 0) && !(mask && (mask[p] || mask[p - W] || (d2 && (mask[p - 2 * W] || mask[p + W]))))) {
        const q = o - 4 * W
        const v = d2 ? sd(o, 4 * W) : Math.abs(pm[o] - pm[q]) + Math.abs(pm[o + 1] - pm[q + 1]) + Math.abs(pm[o + 2] - pm[q + 2]) + Math.abs(pm[o + 3] - pm[q + 3])
        if (!d2 && v < 12 && (x & 3) === 0) block(y, v)
        terms++
        if (v > FLOOR) { ty[p] = v - FLOOR; hist[v - FLOOR]++ } else hist[0]++
      }
    }
  }
  // Median of all unmasked terms, then p95 of the terms above it.
  let acc = 0, med = 0
  while (med < 1020 && acc + hist[med] <= terms / 2) acc += hist[med++]
  let above = 0
  for (let v = med + 1; v <= 1020; v++) above += hist[v]
  let clamp = 1020
  if (above > 0) {
    acc = 0
    for (clamp = med + 1; clamp < 1020; clamp++) if ((acc += hist[clamp]) >= 0.95 * above) break
  }
  const Px = new Float64Array(W + 1), Py = new Float64Array(H + 1)
  const bx = [0, 1, 2].map(() => new Float64Array(W + 1)), by = [0, 1, 2].map(() => new Float64Array(H + 1))
  const bandX = new Uint8Array(W), fineX = new Uint8Array(W)
  // D98: FINE row bands of x profiles (and column bands of y profiles) for band-local cuts
  const fx = Array.from({ length: FINE }, () => new Float64Array(W + 1)), fy = Array.from({ length: FINE }, () => new Float64Array(H + 1))
  for (let x = 0; x < W; x++) { bandX[x] = Math.floor((x * 3) / W); fineX[x] = Math.floor((x * FINE) / W) }
  for (let y = 0; y < H; y++) {
    const rowBand = bx[Math.floor((y * 3) / H)], rowFine = fx[Math.floor((y * FINE) / H)]
    for (let x = 0, p = y * W; x < W; x++, p++) {
      let v = tx[p]
      if (v) { v = v < clamp ? v : clamp; rowBand[x] += v; rowFine[x] += v }
      v = ty[p]
      if (v) { v = v < clamp ? v : clamp; by[bandX[x]][y] += v; fy[fineX[x]][y] += v }
    }
  }
  for (let b = 0; b < 3; b++) {
    for (let i = 0; i <= W; i++) Px[i] += bx[b][i]
    for (let i = 0; i <= H; i++) Py[i] += by[b][i]
  }
  // Blockiness per period: best-phase mean / mean of the other phases.
  const blockiness = bs.map((s, m) => {
    let tot = 0, cnt = 0, best = 0, bi = 0
    for (let r = 0; r < s.length; r++) {
      tot += s[r]; cnt += bc[m][r]
      const mean = bc[m][r] ? s[r] / bc[m][r] : 0
      if (mean > best) { best = mean; bi = r }
    }
    const rest = cnt - bc[m][bi]
    return rest > 0 && tot - s[bi] > 0 ? best / ((tot - s[bi]) / rest) : 1
  })
  return { W, H, pm, Px, Py, bx, by, fx, fy, blockiness, d2 }
}

// ---------------------------------------------------------------- spectra and scores

/** Hann-windowed, mean-removed, >= 8x zero-padded FFT magnitude of P[a..b). */
function spectrum(P: Float64Array, a: number, b: number) {
  const n = b - a
  let N = 1
  while (N < n) N <<= 1
  N *= 8
  const re = new Float64Array(N), im = new Float64Array(N)
  let mean = 0
  for (let i = a; i < b; i++) mean += P[i]
  mean /= n
  for (let i = 0; i < n; i++) re[i] = (P[a + i] - mean) * (0.5 - 0.5 * cosDet((TWO_PI * i) / (n - 1)))
  fft(re, im)
  const M = new Float64Array(N / 2 + 1)
  for (let k = 0; k <= N / 2; k++) M[k] = Math.sqrt(re[k] * re[k] + im[k] * im[k])
  return { M, N, n }
}

const magAt = (sp: Pick<Spectrum, "M" | "N">, f: number) => {
  const x = f * sp.N, i = Math.floor(x), t = x - i
  return i + 1 < sp.M.length ? sp.M[i] * (1 - t) + sp.M[i + 1] * t : sp.M[sp.M.length - 1]
}

/** Median magnitude over the searched band (noise level for prominence and the harmonic sum). */
function bandMedian(sp: Spectrum, qmax: number) {
  const lo = Math.max(1, Math.floor(sp.N / qmax)), hi = Math.min(sp.M.length - 1, Math.ceil(sp.N / QMIN))
  const v = Float64Array.from(sp.M.subarray(lo, hi + 1)).sort()
  return v.length ? v[v.length >> 1] : 0
}

/**
 * Line spectrum: magnitude / local mean over +-24 natural bins (broad content energy such as sprite
 * shapes scores ~1; only line-like lattice harmonics stand out), then a running max over +-1.5
 * natural bins so the 0.25% period grid and drift sidebands do not miss a smeared line.
 */
function whiten(sp: Spectrum) {
  const { M, N, n } = sp, K = M.length, bin = N / n, r = Math.max(1, Math.round(24 * bin)), pre = new Float64Array(K + 1)
  for (let k = 0; k < K; k++) pre[k + 1] = pre[k] + M[k]
  const Wh = new Float64Array(K), Pk = new Float64Array(K), rm = Math.max(1, Math.round(1.5 * bin))
  for (let k = 0; k < K; k++) {
    const a = Math.max(0, k - r), b = Math.min(K, k + r + 1), m = (pre[b] - pre[a]) / (b - a)
    Wh[k] = m > 0 ? M[k] / m : 0
  }
  for (let k = 0; k < K; k++) {
    let m = 0
    for (let j = Math.max(0, k - rm); j <= Math.min(K - 1, k + rm); j++) if (Wh[j] > m) m = Wh[j]
    Pk[k] = m
  }
  return { M: Pk, N }
}

/**
 * Harmonic sum over h/q below Nyquist of the line excess (<= 2 x local mean adds nothing), weighted
 * 1/h: a multiple kq of the true period then scores ~S(q)/k instead of a superset of S(q).
 */
function harmonicSum(wh: ReturnType<typeof whiten>, q: number) {
  let s = 0
  for (let h = 1; h / q < 0.5; h++) { const m = magAt(wh, h / q) - 2; if (m > 0) s += m / h }
  return s
}

/**
 * Period candidates = local maxima of the harmonic sum on a 0.25% log grid over [2.1, qmax],
 * plus optional extra periods (target prior). Returns the smallest scoring >= 0.78 x best
 * (allowed(q) may veto a candidate, e.g. JPEG-like periods) and every qualified [q, score] by q.
 */
function smallestQualified(sp: Spectrum, qmax: number, extra: number[] = [], allowed: ((q: number) => boolean) | null = null) {
  if (qmax < QMIN) return null
  const wh = whiten(sp), qs = [], ss = []
  for (let q = QMIN; q <= qmax; q *= 1.0025) { qs.push(q); ss.push(harmonicSum(wh, q)) }
  const cand = []
  for (let i = 0; i < qs.length; i++) {
    if ((i === 0 || ss[i] > ss[i - 1]) && (i === qs.length - 1 || ss[i] >= ss[i + 1]) && ss[i] > 0) cand.push([qs[i], ss[i]])
  }
  for (const q of extra) if (q >= QMIN && q <= qmax) cand.push([q, harmonicSum(wh, q)])
  const ok = allowed ? cand.filter(([q]) => allowed(q)) : cand
  let best = 0
  for (const [, s] of ok) if (s > best) best = s
  if (best <= 0) return null
  let pick = Infinity
  for (const [q, s] of ok) if (s >= QUAL * best && q < pick) pick = q
  const qualified = (q: number) => { // within +-1% (the 0.25% grid's peaks are sharp)
    for (let k = -4; k <= 4; k++) if (harmonicSum(wh, q * (1 + 0.0025 * k)) >= QUAL * best) return true
    return false
  }
  const alternatives = ok.filter(([, s]) => s >= QUAL * best).sort((a, b) => a[0] - b[0])
  return { q: pick, score: best, qualified, alternatives }
}

/** Exact DFT of the mean-removed profile x at frequency f (rotation recurrence, one sinDet). */
function dft(x: Float64Array, f: number) {
  const c = cosDet(TWO_PI * f), s = sinDet(TWO_PI * f)
  let wr = 1, wi = 0, re = 0, im = 0
  for (let i = 0; i < x.length; i++) {
    re += x[i] * wr; im -= x[i] * wi
    const t = wr * c - wi * s
    wi = wr * s + wi * c; wr = t
  }
  return Math.sqrt(re * re + im * im)
}

/** Cosine-comb score, maximized over phase: sum of DFT magnitudes at harmonics h <= H below Nyquist. */
function combScore(x: Float64Array, q: number) {
  const H = Math.min(8, Math.ceil(q / 2) - 1)
  let s = 0
  for (let h = 1; h <= H && h / q < 0.5; h++) s += dft(x, h / q)
  return s
}

/**
 * Refine the period around q0 maximizing combScore: 5 zoom rounds of 17 points over +-2% or
 * +-1.5 natural FFT bins, whichever is wider (few cells = coarse spectral peaks).
 */
function refinePeriod(x: Float64Array, q0: number) {
  let q = q0, hw = q0 * Math.max(0.02, (1.5 * q0) / x.length), best = combScore(x, q0)
  for (let r = 0; r < 5; r++) {
    const c = q
    for (let k = -8; k <= 8; k++) {
      const t = c + (k * hw) / 8
      if (t < QMIN || k === 0) continue
      const s = combScore(x, t)
      if (s > best) { best = s; q = t }
    }
    hw /= 4
  }
  return { q, score: best }
}

/** Mean-removed copy of the profile interior (boundaries 1..len-1; ends set to 0). */
function centered(P: Float64Array) {
  const len = P.length - 1, x = new Float64Array(len + 1)
  let m = 0
  for (let i = 1; i < len; i++) m += P[i]
  m /= Math.max(1, len - 1)
  for (let i = 1; i < len; i++) x[i] = P[i] - m
  return x
}

/** Normalized edge signal for comb/DP: max(own, half the stronger neighbour) / p90, capped at 1. */
function edgeSignal(P: Float64Array) {
  const len = P.length - 1, e = new Float64Array(len + 1)
  for (let i = 1; i < len; i++) e[i] = Math.max(P[i], 0.5 * Math.max(P[i - 1], P[i + 1]))
  const s = Float64Array.from(e.subarray(1, len).filter((v) => v > 0)).sort() // nonzero: sparse sprites keep a real scale
  const p90 = s.length ? s[Math.floor(0.9 * (s.length - 1))] : 0
  for (let i = 0; i <= len; i++) e[i] = p90 > 0 ? Math.min(1, e[i] / p90) : 0
  return e
}

const interp = (e: Float64Array, t: number) => {
  const i = Math.floor(t)
  if (i < 0) return e[0]
  if (i >= e.length - 1) return e[e.length - 1]
  return e[i] + (e[i + 1] - e[i]) * (t - i)
}

/** Phase by quarter-pixel comb search: argmax over phi of the mean interpolated edge at phi + k p. */
function phaseOf(e: Float64Array, len: number, p: number) {
  let best = -1, phase = 0
  for (let j = 0; j < 4 * p; j++) {
    const phi = j / 4
    let s = 0, n = 0
    for (let c = phi; c <= len; c += p) { s += interp(e, c); n++ }
    if (s / n > best) { best = s / n; phase = phi }
  }
  return p - phase < 0.125 ? 0 : phase // same lattice within 1/8 px: keep phase in [0, p) visibly (no "16 of 16")
}

// ---------------------------------------------------------------- cuts

/** Regular cuts phase + k p, with cuts[0] = 0, cuts[N] = len; edge slivers < half a cell merge inward. */
function regularCuts(len: number, p: number, phase: number) {
  const c = [0]
  for (let k = phase > 1e-9 ? 0 : 1; phase + k * p < len - 1e-9; k++) c.push(phase + k * p)
  c.push(len)
  return mergeSlivers(c, p)
}

function mergeSlivers(c: number[], p: number) {
  if (c.length > 2 && c[1] < 0.5 * p) c.splice(1, 1)
  if (c.length > 2 && c[c.length - 1] - c[c.length - 2] <= 0.5 * p) c.splice(c.length - 2, 1)
  return c
}

/**
 * Elastic cuts: DP on a quarter-pixel lattice maximizing sum of edge strength at cuts minus
 * lambda (s - p)^2, lambda = 1 / (0.25 p)^2, widths in [0.75p, 1.3p]; free partial first/last cell.
 */
function elasticCuts(e: Float64Array, len: number, p: number) {
  const L = len * 4, lam = 1 / (0.25 * p * (0.25 * p))
  const smin = Math.ceil(3 * p), smax = Math.floor(5.2 * p)
  const pen = new Float64Array(smax + 1)
  for (let s = smin; s <= smax; s++) { const dd = s / 4 - p; pen[s] = lam * dd * dd }
  const F = new Float64Array(L + 1).fill(-Infinity), from = new Int32Array(L + 1).fill(-1)
  for (let j = 1; j < L; j++) {
    let best = j <= smax ? 0 : -Infinity, arg = -1
    for (let s = smin, jp = j - smin; s <= smax && jp >= 1; s++, jp--) {
      const v = F[jp] - pen[s]
      if (v > best) { best = v; arg = jp }
    }
    if (best > -Infinity) { F[j] = best + interp(e, j / 4); from[j] = arg }
  }
  let bj = -1, bv = -Infinity
  for (let j = Math.max(1, L - smax); j < L; j++) if (F[j] > bv) { bv = F[j]; bj = j }
  const inner = []
  for (let j = bj; j > 0; j = from[j]) inner.push(j / 4)
  return mergeSlivers([0, ...inner.reverse(), len], p)
}

/**
 * Count-constrained cuts (idea: Real-PixelArt `targetAxis`, MIT; clean-room, D52): exactly n cells over
 * [0, len]. Interior cut k lies within +-0.45p of its anchor k p + d (d = the comb phase, signed: the
 * regular lattice after sliver merging); quarter-pixel DP minimizing sum over cuts of -e(c) +
 * 1.2 ((c - anchor) / p)^2 plus sum over interior cells of 3.5 ((width - p) / p)^2; the two edge cells
 * are free within [0.5p, 1.5p]. Null when no path exists.
 */
function countCuts(e: Float64Array, len: number, n: number, phase: number) {
  const p = len / n, R = 0.45 * p, d = phase > p / 2 ? phase - p : phase
  const gapC = (g: number, edge: boolean) => { if (edge) return g < 0.5 * p || g > 1.5 * p ? Infinity : 0; const t = (g - p) / p; return 3.5 * t * t }
  let prevPos = [0], prevCost = [0]
  const levels = []
  for (let k = 1; k < n; k++) {
    const a = k * p + d, lo = Math.max(1, Math.ceil((a - R) * 4)), hi = Math.min(len * 4 - 1, Math.floor((a + R) * 4))
    const pos = [], cost = [], from = []
    for (let j = lo; j <= hi; j++) {
      const c = j / 4
      let bv = Infinity, bi = -1
      for (let i = 0; i < prevPos.length && prevPos[i] < c; i++) {
        const v = prevCost[i] + gapC(c - prevPos[i], k === 1)
        if (v < bv) { bv = v; bi = i }
      }
      if (bv === Infinity) continue
      const t = (c - a) / p
      from.push(bi); pos.push(c); cost.push(bv - interp(e, c) + 1.2 * t * t)
    }
    if (!pos.length) return null
    levels.push({ pos, from })
    prevPos = pos; prevCost = cost
  }
  let bv = Infinity, bi = -1
  for (let i = 0; i < prevPos.length; i++) { const v = prevCost[i] + gapC(len - prevPos[i], true); if (v < bv) { bv = v; bi = i } }
  if (bi < 0) return null
  const cuts = new Array(n + 1)
  cuts[0] = 0; cuts[n] = len
  for (let k = n - 1; k >= 1; k--) { const L = levels[k - 1]; cuts[k] = L.pos[bi]; bi = L.from[bi] }
  return cuts
}

function capture(e: Float64Array, cuts: Numbers) {
  let s = 0
  for (let k = 1; k < cuts.length - 1; k++) s += interp(e, cuts[k])
  return s
}

/** |sum x_i e^{-2 pi i u(i)}| / sum |x_i|, u = cell coordinate warped through the cuts (= DFT coherence when regular). */
function coherence(x: Float64Array, cuts: Numbers) {
  const N = cuts.length - 1, len = x.length - 1
  let re = 0, im = 0, tot = 0, k = 0
  for (let i = 1; i < len; i++) {
    while (k < N - 1 && i >= cuts[k + 1]) k++
    // edge cells extrapolate with their inner neighbour's width (cut 0 / len are canvas borders)
    let u
    if (k === 0 && N > 1) u = 1 - (cuts[1] - i) / (cuts[2] - cuts[1] || 1)
    else u = k + (i - cuts[k]) / (cuts[k + 1] - cuts[k])
    const a = TWO_PI * (u - Math.floor(u))
    re += x[i] * cosDet(a); im += x[i] * sinDet(a); tot += Math.abs(x[i])
  }
  return tot > 0 ? Math.sqrt(re * re + im * im) / tot : 0
}

const expNeg = (x: number) => { if (x >= 40) return 0; let v = 1 - x / 1024; for (let i = 0; i < 10; i++) v *= v; return v } // ~e^-x with * only

/**
 * Chance-corrected edge support (idea: Real-PixelArt, MIT; clean-room, D52): peaks of the edge signal
 * (local maxima, first index of a plateau, above min + 0.16 range) weighted by height; match =
 * gauss(d / tol), d = distance to the nearest cut ('d2': nearest cell centre), tol = max(0.65, 0.14p);
 * chance = min(0.85, 2.5066 tol / p) (the share uniform edges would reach); support =
 * clip((match - chance) / (1 - chance), 0, 1). Null below 4 peaks.
 */
function edgeSupport(A: AxisSetup, cuts: Numbers, p: number) {
  const e = A.e, len = A.len
  let lo = Infinity, hi = -Infinity
  for (let i = 1; i < len; i++) { if (e[i] < lo) lo = e[i]; if (e[i] > hi) hi = e[i] }
  const amp = hi - lo
  if (!(amp > 0)) return null
  let ref = Array.from(cuts)
  if (A.d2) { const m = []; for (let k = 0; k + 1 < ref.length; k++) m.push((ref[k] + ref[k + 1]) / 2); ref = m }
  const thr = lo + 0.16 * amp, tol = Math.max(0.65, 0.14 * p), chance = Math.min(0.85, (2.5066 * tol) / p)
  let sw = 0, sm = 0, np = 0, k = 0
  for (let i = 1; i < len; i++) {
    const v = e[i]
    if (v <= thr || v < e[i - 1] || v < e[i + 1] || (v === e[i - 1] && i > 1)) continue
    while (k + 1 < ref.length && ref[k + 1] <= i) k++
    let d = Math.abs(i - ref[k])
    if (k + 1 < ref.length) d = Math.min(d, Math.abs(ref[k + 1] - i))
    const w = (v - lo) / amp, z = d / tol
    sw += w; sm += w * expNeg((z * z) / 2); np++
  }
  if (np < 4) return null
  const s = (sm / sw - chance) / (1 - chance)
  return s < 0 ? 0 : s > 1 ? 1 : s
}

// ---------------------------------------------------------------- within-cell uniformity (anti-octave guard)

/** OKLab prefix sums along LINES sampled rows (axis 0) or columns (axis 1). */
function sampleLines(pr: EdgeProfile, axis: number) {
  const { W, H, pm } = pr, len = axis ? H : W, other = axis ? W : H, nl = Math.min(other, LINES)
  const pre = new Float64Array(nl * (len + 1) * 4), t = new Float64Array(3)
  for (let l = 0; l < nl; l++) {
    const o = Math.floor(((l + 0.5) * other) / nl), base = l * (len + 1) * 4
    for (let i = 0, prev = -1; i < len; i++) {
      const q = (axis ? i * W + o : o * W + i) * 4, b = base + i * 4
      // runs of one colour (flat cells) reuse the previous conversion
      if (prev < 0 || pm[q] !== pm[prev] || pm[q + 1] !== pm[prev + 1] || pm[q + 2] !== pm[prev + 2]) srgbToOklab(pm[q], pm[q + 1], pm[q + 2], t, 0)
      prev = q
      pre[b + 4] = pre[b] + t[0]; pre[b + 5] = pre[b + 1] + t[1]; pre[b + 6] = pre[b + 2] + t[2]
      pre[b + 7] = pre[b + 3] + t[0] * t[0] + t[1] * t[1] + t[2] * t[2]
    }
  }
  return { pre, nl, len }
}

/**
 * Mean OKLab variance in fixed-width windows (w0 px, half-overlapping) tiled over each cell's
 * 25%-inset interior. A fixed window keeps in-cell gradients from favouring small cells; a
 * window straddling a true seam (wrong period) shows up as variance. Edge cells are skipped.
 */
function uniformity(lines: ReturnType<typeof sampleLines>, cuts: number[], w0: number) {
  const { pre, nl } = lines, stride = (lines.len + 1) * 4
  let sum = 0, cnt = 0
  for (let k = 1; k < cuts.length - 2; k++) {
    const c = cuts[k], q = cuts[k + 1] - c
    let a0 = Math.ceil(c + 0.25 * q - 0.5), a1 = Math.floor(c + 0.75 * q - 0.5)
    if (a1 - a0 + 1 < w0) { a0 = Math.max(0, Math.round(c + 0.5 * q - w0 / 2)); a1 = Math.min(lines.len - 1, a0 + w0 - 1) } // tiny cells: one centred window
    const w = Math.min(a1 - a0 + 1, w0), step = Math.max(1, w >> 1)
    for (let st = a0; ; st += step) {
      const e = Math.min(st + w - 1, a1), s0 = e - w + 1
      for (let l = 0; l < nl; l++) {
        const A = l * stride + s0 * 4, B = l * stride + (e + 1) * 4
        const L = pre[B] - pre[A], aa = pre[B + 1] - pre[A + 1], bb = pre[B + 2] - pre[A + 2], S2 = pre[B + 3] - pre[A + 3]
        sum += S2 / w - (L * L + aa * aa + bb * bb) / (w * w)
        cnt++
      }
      if (e >= a1) break
    }
  }
  return cnt ? sum / cnt : Infinity
}

/** Line at q's fundamental / line at 2/q: ~0 when q is twice the true period (its odd harmonics are empty). */
const fundRatio = (A: AxisSetup, q: number) => linePeak(A.sp, 1 / q) / Math.max(1e-12, linePeak(A.sp, 2 / q))

/**
 * Anti-octave guard over p, 2p, p/2 (each refined, on its own cuts, elastic when adopted).
 * Within-cell uniformity uses one fixed window (p/2's inset width) so in-cell gradients cannot
 * favour small cells. Up to 2p when it is spectrally qualified, has its own fundamental and
 * explains cells about as well; down to p/2 when p lacks its fundamental and p/2 explains cells
 * clearly better. Fundamental ratio measured on the real samples + synthetic: true period >= 0.88,
 * twice the true period <= 0.32 (threshold 0.6).
 */
function octaveGuard(lines: () => ReturnType<typeof sampleLines>, A: AxisSetup, p: number, qualified: (q: number) => boolean, ev: string[], name: string) {
  for (let it = 0; it < 3; it++) {
    const double = 2 * p <= A.qmax && qualified(2 * p) && fundRatio(A, 2 * p) >= 0.6
    const half = p / 2 >= QMIN && fundRatio(A, p) < 0.6
    if (!double && !half) break
    const samples = lines(), w0 = Math.max(2, Math.floor(0.25 * p)), u = uniformity(samples, cutsFor(A, p).cuts, w0)
    if (double) {
      const q = refinePeriod(A.x, 2 * p).q, u2 = uniformity(samples, cutsFor(A, q).cuts, w0)
      if (u2 <= 1.3 * u + 1e-5) {
        ev.push(`${name}: octave guard ${f2(p)} -> ${f2(q)} (var ${f5(u)} vs ${f5(u2)})`)
        p = q
        continue
      }
    }
    if (half) {
      const q = refinePeriod(A.x, p / 2).q, uh = uniformity(samples, cutsFor(A, q).cuts, w0)
      if (uh < 0.5 * u - 1e-5) {
        ev.push(`${name}: octave guard ${f2(p)} -> ${f2(q)} (var ${f5(u)} vs ${f5(uh)})`)
        p = q
        continue
      }
    }
    break
  }
  return p
}

// ---------------------------------------------------------------- purity and agreement

/**
 * Cell purity on subsampled cells (4x4 interior samples at 30-70%):
 * ratio = median interior OKLab std of non-flat cells / median across-boundary contrast (grid < 0.5);
 * step = median |in-cell slope| extrapolated over one cell / the neighbour contrast: ~1 for smooth
 * (seamless) fields such as painted waves, low for flat cells with real seams. Measured: gridded
 * real samples 0.12-0.69, the painted wizard 1.00, a sinusoid field 1.32.
 */
function purity(pr: EdgeProfile, cx: Float64Array, cy: Float64Array) {
  const { W, pm } = pr, nx = cx.length - 1, ny = cy.length - 1, t = new Float64Array(3)
  const sx = Math.max(1, Math.floor(nx / 40)), sy = Math.max(1, Math.floor(ny / 40))
  const cellStat = (i: number, j: number) => {
    const x0 = cx[i], x1 = cx[i + 1], y0 = cy[j], y1 = cy[j + 1], m = new Float64Array(15) // mean, left, right, top, bottom (3 each)
    let S2 = 0, prev = -1
    for (let v = 0; v < 4; v++) {
      const y = Math.floor(y0 + (y1 - y0) * (0.3 + 0.4 * (v / 3)))
      for (let u = 0; u < 4; u++) {
        const x = Math.floor(x0 + (x1 - x0) * (0.3 + 0.4 * (u / 3))), q = (y * W + x) * 4
        if (prev < 0 || pm[q] !== pm[prev] || pm[q + 1] !== pm[prev + 1] || pm[q + 2] !== pm[prev + 2]) srgbToOklab(pm[q], pm[q + 1], pm[q + 2], t, 0)
        prev = q
        const h = 3 + (u < 2 ? 0 : 3), w = 9 + (v < 2 ? 0 : 3)
        for (let c = 0; c < 3; c++) { m[c] += t[c] / 16; m[h + c] += t[c] / 8; m[w + c] += t[c] / 8 }
        S2 += (t[0] * t[0] + t[1] * t[1] + t[2] * t[2]) / 16
      }
    }
    return { m, sd: Math.sqrt(Math.max(0, S2 - m[0] * m[0] - m[1] * m[1] - m[2] * m[2])) }
  }
  // Adjacent comparisons can hit the same cell when the subsampling stride is one.
  const stats = new Map<number, ReturnType<typeof cellStat>>()
  const stat = sx > 1 && sy > 1 ? cellStat : (i: number, j: number) => {
    const key = j * nx + i
    let s = stats.get(key)
    if (!s) { s = cellStat(i, j); stats.set(key, s) }
    return s
  }
  const de = (A: Float64Array<ArrayBuffer>, a: number, B: Float64Array<ArrayBuffer>, b: number) => { const l = A[a] - B[b], u = A[a + 1] - B[b + 1], v = A[a + 2] - B[b + 2]; return Math.sqrt(l * l + u * u + v * v) }
  const sds = [], cons = [], steps = []
  for (let j = 0; j + 1 < ny; j += sy) {
    for (let i = 0; i + 1 < nx; i += sx) {
      const c = stat(i, j), R = stat(i + 1, j), D = stat(i, j + 1), r = de(c.m, 0, R.m, 0), dn = de(c.m, 0, D.m, 0)
      if (c.sd > 0.006 || r > 0.03 || dn > 0.03) sds.push(c.sd)
      // half-means sit 0.267 cell apart: slope x 1 cell = their distance / 0.267
      if (r > 0.03) { cons.push(r); steps.push(Math.min(2, de(c.m, 3, c.m, 6) / 0.267 / r)) }
      if (dn > 0.03) { cons.push(dn); steps.push(Math.min(2, de(c.m, 9, c.m, 12) / 0.267 / dn)) }
    }
  }
  if (!cons.length) return { ratio: Infinity, step: Infinity }
  return { ratio: median(sds) / median(cons), step: median(steps) }
}

const median = (a: Iterable<number>) => { const s = Float64Array.from(a).sort(); return s.length ? s[s.length >> 1] : 0 }

/**
 * Energy-weighted share of overlapping windows (3 bands x 50%-overlap segments of max(256, 8p) px)
 * whose local pitch is within 12% of p or where p is still a qualified pitch. Below 256 px there is no room for windows: returns 1 (n/a).
 */
function agreement(bands: Float64Array[], len: number, p: number) {
  if (len < 256) return 1
  const Lw = Math.min(len, Math.max(256, Math.ceil(8 * p))), step = Math.max(1, Lw >> 1)
  let tot = 0, ok = 0, maxE = 0
  const wins: [Float64Array, number, number, number][] = []
  for (const band of bands) {
    for (let a = 0; a + Lw <= len || a === 0; a += step) {
      const b = Math.min(len + 1, a + Lw + 1)
      let E = 0
      for (let i = a; i < b; i++) E += band[i]
      wins.push([band, a, b, E])
      if (E > maxE) maxE = E
      if (a + Lw >= len) break
    }
  }
  for (const [band, a, b, E] of wins) {
    if (E < 0.05 * maxE || E <= 0) continue
    const r = smallestQualified(spectrum(band, a, b), Math.min((b - a) / 4, 128))
    tot += E
    if (r && (Math.abs(r.q / p - 1) <= 0.12 || r.qualified(p))) ok += E // local pick ~p, or p still qualifies there
  }
  return tot > 0 ? ok / tot : 0
}

// ---------------------------------------------------------------- assembly

const f2 = (v: number | null | undefined) => (Math.round(v! * 100) / 100).toString()
const f5 = (v: number) => v.toExponential(2)
const r3 = (v: number) => Math.round(v * 1000) / 1000
const near16k = (p: number) => { for (let k = 1; k <= 8; k++) if (Math.abs(p - 16 / k) <= 0.005 * (16 / k)) return true; return false }

/**
 * Phase, then regular cuts or elastic DP cuts (p >= 4, adopted at >= 1.5x capture and, if given, the fixed count).
 * Second-difference profile: peaks sit at cell centres, so the phase moves by p/2; regular cuts only.
 */
function cutsFor(A: AxisSetup, p: number, fixedCount?: number) {
  let phase = phaseOf(A.e, A.len, p)
  if (A.d2) { phase = (phase + p / 2) % p; if (p - phase < 0.125) phase = 0 }
  let cuts = regularCuts(A.len, p, phase), elastic = false, gain = 1
  if (p >= 4 && !A.d2) {
    const el = elasticCuts(A.e, A.len, p)
    gain = capture(A.e, el) / Math.max(1e-9, capture(A.e, cuts))
    if (gain >= 1.5 && (fixedCount == null || el.length - 1 === fixedCount)) { cuts = el; elastic = true }
  }
  return { phase, cuts, elastic, gain }
}

/** Build one axis from a period: cuts, prominence (line peak / band median), coherence over the cuts. */
function buildAxis(A: AxisSetup, p: number, fixedCount?: number) {
  const { phase, cuts, elastic, gain } = cutsFor(A, p, fixedCount)
  return {
    period: p, phase, cuts: Float64Array.from(cuts), count: cuts.length - 1, elastic,
    prominence: linePeak(A.sp, 1 / p) / Math.max(1e-12, A.med), coherence: coherence(A.x, cuts), gain, support: edgeSupport(A, cuts, p),
  }
}

/** Max raw magnitude within +-1.5 natural bins of f (drift splits a line into sidebands). */
function linePeak(sp: Spectrum, f: number) {
  const c = f * sp.N, r = 1.5 * (sp.N / sp.n)
  let m = 0
  for (let k = Math.max(0, Math.ceil(c - r)); k <= Math.min(sp.M.length - 1, Math.floor(c + r)); k++) if (sp.M[k] > m) m = sp.M[k]
  return m
}

function setupAxis(P: Float64Array, len: number, bands: Float64Array[], d2: boolean) {
  const qmax = Math.min(len / 4, 128), sp = spectrum(P, 0, len + 1)
  return { P, len, bands, qmax, sp, med: bandMedian(sp, qmax), x: centered(P), e: edgeSignal(P), d2 }
}

/** Edge profiles and both axes of (img, mask, profile); `edges` (a Map owned by the caller, one img and mask only) keeps them per profile. */
function edgeSetup(img: Image, mask: Uint8Array | null | undefined, profile: string, edges?: Map<string, EdgeState> | null): EdgeState {
  let s = edges?.get(profile)
  if (!s) {
    const pr = edgeProfiles(img, mask, profile)
    s = { pr, axes: [setupAxis(pr.Px, pr.W, pr.bx, pr.d2), setupAxis(pr.Py, pr.H, pr.by, pr.d2)], lines: [] }
    edges?.set(profile, s)
  }
  return s
}

function regularAxis(len: number, p: number) {
  const n = Math.max(1, Math.round(len / p)), cuts = new Float64Array(n + 1)
  for (let i = 0; i <= n; i++) cuts[i] = (i * len) / n
  return { period: len / n, phase: 0, cuts, count: n, elastic: false, prominence: Infinity, coherence: 1 }
}

export const gcd = (a: number, b: number) => { while (b) [a, b] = [b, a % b]; return a }

// Exact constant-block factorization (canonical-rgba-geometry-spike.md "Exact factorization and
// ambiguity"). Serialized policy: cuts at phase + k*scale with partial edge cells kept as cells; a
// candidate is valid when every change position lies on a cut; an axis with < 2 change positions is
// bounded by the canvas edges (aligned divisor scales only) and is underdetermined.
const EXACT_POLICY = 'cuts at phase + k*scale, partial edge cells kept; an axis with < 2 change positions is bounded by the canvas edges (underdetermined)'

/**
 * One axis. Change position i: line i differs from line i - 1 somewhere (canonical RGBA). Valid
 * scales = divisors of G = gcd of the gaps between change positions; phase = first change mod scale.
 * streak: longest run of consecutive change positions. O(N) worst case, per-line early exit otherwise.
 */
function exactAxis(u32: Uint32Array, W: number, H: number, axis: number) {
  const len = axis ? H : W, other = axis ? W : H, step = axis ? W : 1, stride = axis ? 1 : W
  let first = -1, prev = -1, G = 0, changes = 0, run = 0, streak = 0
  for (let i = 1; i < len; i++) {
    let diff = false
    for (let j = 0, p = i * step; j < other; j++, p += stride) if (u32[p] !== u32[p - step]) { diff = true; break }
    if (!diff) continue
    changes++
    run = prev === i - 1 ? run + 1 : 1
    if (run > streak) streak = run
    if (first < 0) first = i
    else G = gcd(G, i - prev)
    prev = i
  }
  if (changes < 2) G = changes ? gcd(first, len) : len
  const scales = []
  for (let s = G; s >= 1; s--) if (G % s === 0) scales.push(s)
  return { scales, streak, phase: (s: number) => (first < 0 ? 0 : first % s), under: changes < 2 && len > 1 }
}

const cellCount = (len: number, s: number, phase: number) => (phase ? 1 + Math.ceil((len - phase) / s) : Math.ceil(len / s))

/**
 * Every valid factorization {sx, sy, phaseX, phaseY, countX, countY}, independent axes, coarsest first
 * (area desc, then sx desc); always includes the trivial 1:1 candidate. ambiguous: more than one
 * non-trivial candidate, or an underdetermined axis. No candidate is the original grid by itself.
 */
function factorize(img: Image) {
  const W = img.width, H = img.height, d = img.data, n = W * H
  const raw = new Uint32Array(d.buffer, d.byteOffset, n), u32 = new Uint32Array(n)
  for (let p = 0; p < n; p++) u32[p] = d[p * 4 + 3] ? raw[p] : 0 // RGB under alpha 0 is not evidence
  const X = exactAxis(u32, W, H, 0), Y = exactAxis(u32, W, H, 1), candidates = []
  for (const sx of X.scales) {
    for (const sy of Y.scales) {
      const phaseX = X.phase(sx), phaseY = Y.phase(sy)
      candidates.push({ sx, sy, phaseX, phaseY, countX: cellCount(W, sx, phaseX), countY: cellCount(H, sy, phaseY) })
    }
  }
  candidates.sort((a, b) => b.sx * b.sy - a.sx * a.sy || b.sx - a.sx)
  const under = X.under || Y.under
  return { u32, candidates, under, streaks: [X.streak, Y.streak], ambiguous: under || candidates.filter((c) => c.sx > 1 || c.sy > 1).length > 1 }
}

/** Integer cuts of an exact lattice: 0, phase (if > 0), phase + k s, len. */
function latticeAxis(len: number, s: number, phase: number) {
  const cuts = [0]
  for (let c = phase || s; c < len; c += s) cuts.push(c)
  cuts.push(len)
  return { period: s, phase, cuts: Float64Array.from(cuts), count: cuts.length - 1, elastic: false, prominence: Infinity, coherence: 1 }
}

/**
 * 1:1 heuristic, not proof: <= 256 exact colours, binary alpha, and >= 3 consecutive changing
 * columns/rows on one axis (>= 2 on the other). An NN upscale by s >= 3 (integer or not, seams
 * anti-aliased over <= 1 px) changes at most 2 lines in a row. ponytail: NN upscales below 3x can
 * pass; they then rely on the spectral path unless the sparse-art guard below applies.
 */
function nativeLooking(img: Image, u32: Uint32Array, [sx, sy]: number[]) {
  if (Math.max(sx, sy) < 3 || Math.min(sx, sy) < 2) return null
  const seen = new Set()
  for (let p = 0; p < u32.length; p++) {
    const a = img.data[p * 4 + 3]
    if (a !== 0 && a !== 255) return null
    seen.add(u32[p])
    if (seen.size > 256) return null
  }
  return `${seen.size} exact colours, binary alpha, ${sx}/${sy} consecutive changing columns/rows (an NN upscale >= 3x has <= 2)`
}

/**
 * D52: an axis below the prominence gate still counts when its lattice is coherent and its edges sit on
 * the cuts far above chance (sparse 1-bit art and fractional NN upscales have weak spectral lines).
 */
const admitted = (a: Pick<Axis, "prominence" | "coherence" | "agreement" | "support">) => a.prominence >= 2.5 && a.coherence >= 0.4 && a.agreement! >= 0.5 && a.support != null && a.support >= 0.7

/** Shared gate: class, confidence, evidence from two finished axes. */
function classify(pr: EdgeProfile, X: Axis, Y: Axis, jpeg: boolean, ev: string[], forced: string | null) {
  const thr = (a: Axis) => (jpeg && near16k(a.period) ? 0.3 : 0.15)
  const ok = (a: Axis) => (a.prominence >= 5 && a.coherence >= thr(a) && a.agreement! >= 0.5) || admitted(a)
  const { ratio: pur, step } = purity(pr, X.cuts, Y.cuts)
  for (const [n, a] of [['x', X], ['y', Y]] as const) {
    ev.push(`${n}: period ${f2(a.period)} phase ${f2(a.phase)} count ${a.count} prominence ${f2(a.prominence)} coherence ${f2(a.coherence)} (min ${thr(a)}) agreement ${f2(a.agreement)} elastic ${a.countDP ? 'no, count-constrained DP' : a.elastic ? 'yes' : 'no'} (gain ${f2(a.gain)})`)
    if (!(a.prominence >= 5 && a.coherence >= thr(a) && a.agreement! >= 0.5) && admitted(a)) ev.push(`${n}: admitted by edge support ${f2(a.support)} (>= 0.7) below the prominence gate (D52)`)
  }
  ev.push(`purity ratio ${f2(pur)} (grid < 0.5), cell step ratio ${f2(step)} (seamless >= 0.85)`)
  const sup = (a: Axis) => (a.support == null ? '-' : f2(a.support))
  ev.push(`edge support x ${sup(X)} y ${sup(Y)} (chance-corrected; an axis is admitted at >= 0.7, a coarse lattice needs a mean >= 0.15)`)
  const both = ok(X) && ok(Y), any = forced ? ok(forced === 'x' ? Y : X) : both
  let cls: Grid['class'] = 'none'
  if (any && step < 0.85) cls = pur < 0.5 && !forced ? 'grid' : 'weak'
  else if (any) ev.push('none: periodic but seamless (in-cell slopes explain the cell-to-cell change)')
  // D52: a coarse lattice (< 12 cells on an axis) whose edges barely beat chance is a shapes scene, not a grid
  if (cls !== 'none' && X.support != null && Y.support != null && (X.support + Y.support) / 2 < 0.15 && Math.min(X.count, Y.count) < 12) {
    ev.push(`none: mean edge support ${f2((X.support + Y.support) / 2)} < 0.15 on a coarse ${X.count}x${Y.count} lattice`)
    cls = 'none'
  }
  const q = (a: Axis) => Math.min(1, a.prominence / 15) * Math.min(1, a.coherence / (2 * thr(a))) * Math.min(1, a.agreement!)
  const confidence = Math.max(0, Math.min(1, Math.min(q(X), q(Y)) * Math.min(1, Math.max(0.1, 1 - pur))))
  return { cls, confidence: Math.round(confidence * 1000) / 1000 }
}

function emptyGrid(img: Image, ev: string[], why: string, alternatives: NonNullable<Grid["alternatives"]> = { x: [], y: [] }): Grid {
  ev.push(why)
  return { x: regularAxis(img.width, img.width), y: regularAxis(img.height, img.height), class: 'none', confidence: 0, evidence: ev, alternatives }
}

/**
 * detectGrid(img, { targetW?, targetH?, mask?, preset?, profile?, noRefine?, edges? }) -> Grid.
 * noRefine: skip the D52 count refinement (the pipeline sets it under Trim). edges: see edgeSetup.
 * mask: Uint8Array (1 = excluded pixel, e.g. watermark/checkerboard). preset.jpegStrict = JPEG container.
 * profile: 'd1' (default, first differences) or 'd2' (second differences, smooth upscales; see edgeProfiles);
 * spectral grids carry it as grid.profile so lockGrid can re-solve on the same profile.
 * Grid adds: candidates (every valid exact factorization, coarsest first; see factorize), ambiguous,
 * suggestedSize ([w, h] evidence only, never a target; null when no size is supported) and
 * alternatives ({ x, y }: qualified spectral periods [{ period, count, score }], empty on the exact path).
 * class 'exact' = a valid exact lattice (the instructed candidate when targetW x targetH equals one,
 * else the coarsest) or the 1:1 heuristic (confidence < 1); it is original-grid recovery only when
 * instructed or not ambiguous.
 */
export function detectGrid(img: Image, opts: GridOptions = {}): Grid {
  const W = img.width, H = img.height, f = factorize(img), top = f.candidates[0]
  // D56: no pixel with alpha > 0 is no evidence of any grid (not a 1 x 1 exact lattice)
  if (!f.u32.some((v) => v)) return Object.assign(emptyGrid(img, [], 'none: no pixel with alpha > 0'), { candidates: [], ambiguous: false, suggestedSize: null })
  const done = (g: Grid, suggestedSize: Pair | null) => Object.assign(g, { candidates: f.candidates, ambiguous: f.ambiguous, suggestedSize, alternatives: g.alternatives ?? { x: [], y: [] } })
  const exactOf = (c: GridCandidate, confidence: number, ev: string[], suggested: Pair | null) => done({ x: latticeAxis(W, c.sx, c.phaseX), y: latticeAxis(H, c.sy, c.phaseY), class: 'exact', confidence, evidence: ev }, suggested)
  // A scale-1 axis must itself look native (>= 3 changing lines in a row); otherwise it is a
  // non-integer upscale on that axis and the approximate detector decides (candidates still listed).
  const mixedNonint = (top.sx === 1 && f.streaks[0] < 3) || (top.sy === 1 && f.streaks[1] < 3)
  if ((top.sx > 1 || top.sy > 1) && !mixedNonint) {
    const ev = [`exact policy: ${EXACT_POLICY}`, `exact: ${f.candidates.length} valid factorizations, largest ${top.sx}x${top.sy} px cells (phase ${top.phaseX}, ${top.phaseY}) -> ${top.countX}x${top.countY}`]
    const inst = f.candidates.find((c) => c.countX === opts.targetW && c.countY === opts.targetH)
    if (inst) ev.push(`exact: target ${inst.countX}x${inst.countY} matches candidate ${inst.sx}x${inst.sy} px cells: instructed lattice`)
    else if (f.under) ev.push('exact: ambiguous, an axis has < 2 change positions (no size suggested); original grid not identified')
    else if (f.ambiguous) ev.push('exact: ambiguous, using the largest valid factorization; original grid not identified')
    return exactOf(inst || top, 1, ev, f.under ? null : [top.countX, top.countY])
  }
  const g = spectralGrid(img, opts), native = nativeLooking(img, f.u32, f.streaks)
  // D67: flat transparent cells can dominate median purity. A coarse grid needs
  // corroboration when *both* axes have more consecutive changes than cells.
  if (native && g.class === 'grid' && top.sx === 1 && top.sy === 1 &&
      [g.x, g.y].every((axis, i) => axis.count < 12 && f.streaks[i] > axis.count &&
        axis.support != null && axis.support < 0.7) && f.u32.includes(0)) {
    return exactOf(top, 0.9, [`1:1 candidate (heuristic, not proof): ${native}`,
      `rejected coarse ${g.x.count}x${g.y.count} grid: weak edge support on both axes and consecutive changes within cells`, ...g.evidence], [W, H])
  }
  // D98: a drift lattice (accepted after the spectral gates failed) does not override the 1:1 heuristic
  if (!native || (g.class === 'grid' && !g.evidence.some((e) => e.startsWith('drift: accepted')))) {
    if (native) g.evidence.unshift(`not 1:1: ${native}, but a pure grid was found`)
    if (g.base) done(g.base, g.base.class === 'none' ? null : [g.base.x.count, g.base.y.count])
    return done(g, g.class === 'none' ? null : [g.x.count, g.y.count])
  }
  // <= 256 colours + binary alpha, no pure grid: the trivial candidate, reported as a heuristic.
  return exactOf(top, 0.9, [`1:1 candidate (heuristic, not proof): ${native}`], [W, H])
}
function spectralGrid(img: Image, opts: GridOptions = {}, halve = true): Grid {
  const { targetW, targetH, mask, preset, profile = 'd1', noRefine = false, edges = null, noDrift = false } = opts
  const ev: string[] = [], alternatives: NonNullable<Grid["alternatives"]> = { x: [], y: [] }
  if (img.width < 16 || img.height < 16) return emptyGrid(img, ev, 'none: image smaller than 16 px')
  const { pr, axes, lines } = edgeSetup(img, mask, profile, edges)
  const [b7, b8, b9] = pr.blockiness
  const jpeg = !!preset?.jpegStrict || b8 >= 1.2 * Math.max(b7, b9)
  ev.push(`JPEG evidence: ${jpeg ? 'yes' : 'no'} (container ${preset?.jpegStrict ? 'jpeg' : 'n/a'}, blockiness 8: ${f2(b8)} vs 7/9: ${f2(b7)}/${f2(b9)})`)
  const targets = [targetW, targetH], names = ['x', 'y'] as const, periods: number[] = []
  for (let a = 0; a < 2; a++) {
    const A = axes[a], T = targets[a]
    // JPEG-like periods (8, 16/k within 0.5%) need coherence >= 0.30 to compete when JPEG evidence exists.
    const allowed = jpeg ? (q: number) => !near16k(q) || coherence(A.x, regularCuts(A.len, q, phaseOf(A.e, A.len, q))) >= 0.3 : null
    const sq = smallestQualified(A.sp, A.qmax, T ? [A.len / T] : [], allowed)
    if (!sq) return emptyGrid(img, ev, `none: no periodic edge energy on ${names[a]}`, alternatives)
    alternatives[names[a]] = sq.alternatives.map(([q, s]) => ({ period: r3(q), count: Math.round(A.len / q), score: r3(s / sq.score) }))
    let p = refinePeriod(A.x, sq.q).q
    ev.push(`${names[a]}: smallest-qualified period ${f2(sq.q)} -> refined ${f2(p)}`)
    periods.push(octaveGuard(() => lines[a] ??= sampleLines(pr, a), A, p, sq.qualified, ev, names[a]))
  }
  // D102: one axis at about twice the other's period is either double-wide art or an octave error on that axis alone.
  // Edge mass at its half cuts (the drift lattice's anti-octave measure) tells them apart. With about as much edge there
  // as at the cuts, neither period is a lattice (a sheet of repeating sprites 1.07; octave errors 0.18-0.43).
  const c = periods[0] > periods[1] ? 0 : 1, aspect = periods[c] / periods[1 - c]
  let halved = false
  if (halve && aspect > 1.8 && aspect < 2.2) {
    const A = axes[c], mass = midRatio(c ? pr.fy : pr.fx, axes[1 - c].len, cutsFor(A, periods[c]).cuts, null, periods[c]).mass, half = mass >= DRIFT_OCTAVE && mass < OCTAVE_MAX, q = refinePeriod(A.x, periods[c] / 2).q
    ev.push(`${names[c]}: period ${f2(periods[c])} is ${f2(aspect)}x the other axis's, edge mass at half cells ${f2(mass)}${half ? ` in ${DRIFT_OCTAVE}-${OCTAVE_MAX}: halved to ${f2(q)}` : ': kept'}`)
    if (half) { periods[c] = q; halved = true }
  }
  // Unify to the geometric mean only if neither axis's count moves by >= 0.25 cell.
  const gm = Math.sqrt(periods[0] * periods[1])
  if (axes.every((A: { len: number }, a: number) => Math.abs(A.len / gm - A.len / periods[a]) < 0.25)) {
    if (periods[0] !== periods[1]) ev.push(`axes unified to ${f2(gm)}`)
    periods[0] = periods[1] = gm
  }
  // Integer lock: within 0.25 cell of a whole count and >= 97% of the comb score.
  for (let a = 0; a < 2; a++) {
    const A = axes[a], p = periods[a], N = Math.round(A.len / p)
    if (N >= 1 && Math.abs(A.len / p - N) <= 0.25 && combScore(A.x, A.len / N) >= 0.97 * combScore(A.x, p)) {
      periods[a] = A.len / N
      ev.push(`${names[a]}: integer lock to ${N} cells`)
    }
  }
  // D52 count refinement: among regular lattices with N0 +- K cells (K = 5 %, 1..2), keep the most coherent.
  // Off below 12 cells, at coherence < 0.25 and under Trim (a full canvas with wide margins extrapolates
  // the period over the margins); reverted below when the refined axis loses confidence.
  const unrefined = periods.slice()
  if (!noRefine) for (let a = 0; a < 2; a++) {
    const A = axes[a], reg = (q: number) => {
      let ph = phaseOf(A.e, A.len, q)
      if (A.d2) { ph = (ph + q / 2) % q; if (q - ph < 0.125) ph = 0 }
      return regularCuts(A.len, q, ph)
    }
    const c0 = reg(periods[a]), N0 = c0.length - 1, base = coherence(A.x, c0)
    if (N0 < 12 || base < 0.25) continue
    const K = Math.min(2, Math.max(1, Math.round(0.05 * N0)))
    let best = base, bn = N0
    for (let n = N0 - K; n <= N0 + K; n++) {
      if (n === N0 || A.len / n < QMIN) continue
      let c = reg(A.len / n)
      if (c.length - 1 !== n) c = Array.from(regularAxis(A.len, A.len / n).cuts)
      const h = coherence(A.x, c)
      if (h > best + 1e-9) { best = h; bn = n }
    }
    if (bn !== N0) { ev.push(`${names[a]}: count refinement ${N0} -> ${bn} cells (coherence ${f2(base)} -> ${f2(best)})`); periods[a] = A.len / bn }
  }
  let [X, Y] = axes.map((A, a) => ({ ...buildAxis(A, periods[a]), agreement: agreement(A.bands, A.len, periods[a]) }))
  // An unconfident axis borrows the confident axis's period.
  const conf = (a: Axis) => (a.prominence >= 5 && a.coherence >= 0.15 && a.agreement! >= 0.5) || admitted(a)
  for (let a = 0; a < 2; a++) {
    if (periods[a] === unrefined[a] || conf(a ? Y : X)) continue
    const A = axes[a], o = { ...buildAxis(A, unrefined[a]), agreement: agreement(A.bands, A.len, unrefined[a]) }
    if (!conf(o)) continue
    ev.push(`${names[a]}: count refinement reverted (refined axis not confident)`)
    periods[a] = unrefined[a]
    if (a) Y = o; else X = o
  }
  let forced = null
  if (conf(X) !== conf(Y)) {
    const [src, dst, d] = conf(X) ? [X, 1, 'y'] : [Y, 0, 'x']
    const A = axes[dst], N = Math.max(1, Math.round(A.len / src.period))
    const ax = { ...buildAxis(A, A.len / N), agreement: agreement(A.bands, A.len, A.len / N) }
    if (dst) Y = ax; else X = ax
    forced = d
    ev.push(`${d}: not confident, borrows period ${f2(src.period)}`)
  }
  let { cls, confidence } = classify(pr, X, Y, jpeg, ev, forced)
  // D102: correcting a misread axis moves the cuts but does not make the reading more certain than it was
  if (halved && cls === 'grid' && spectralGrid(img, { ...opts, noDrift: true }, false).class !== 'grid') {
    cls = 'weak'
    ev.push('weak: the lattice was not clear before one axis was halved')
  }
  if (cls !== 'grid' && profile === 'd1' && !noDrift) { // D98: a drifting AI lattice the spectral gates miss
    const dev: string[] = [], D = driftGrid(img, pr, axes, mask, dev, [X.period, Y.period])
    let ok = D && driftAccepted(pr, D, dev)
    if (ok?.faint && cls !== 'none') ok = null
    if (D && ok && targetW && targetH) {
      const scale = cellScale(D.X.count, D.Y.count, targetW, targetH)
      if (!scale) {
        dev.push(`drift: the requested ${targetW}x${targetH} is not a whole multiple of the drift lattice ${D.X.count}x${D.Y.count}; the spectral reading stays`)
        ok = null
      } else if (scale > 1 && finerDriftReading(img, D.X, D.Y, scale, opts)) {
        dev.push('drift: a finer second-difference lattice supports the requested count; the spectral reading stays')
        ok = null
      }
    }
    ev.push(...dev)
    if (D && ok) {
      // the spectral reading, for requests outside whole multiples of the trimmed drift basis
      const base: Grid = { x: X, y: Y, class: cls, confidence, evidence: ev.slice(), alternatives, profile }
      if (cls === 'weak') {
        // Keep an already reported lattice when both periods agree or its counts are within one cell.
        if ((D.X.period === X.period && D.Y.period === Y.period) || (Math.abs(D.X.count - X.count) <= 1 && Math.abs(D.Y.count - Y.count) <= 1)) {
          ev.push(`drift: agrees with the weak ${X.count}x${Y.count} lattice, which keeps its cuts and class`)
          return { x: X, y: Y, class: cls, confidence, evidence: ev, alternatives, profile }
        }
        ev.push(`drift: replaces the cuts of the weak ${X.count}x${Y.count} lattice, which keeps its class`)
        return { x: D.X, y: D.Y, class: cls, confidence, evidence: ev, alternatives, profile, warp: D.warp, base }
      }
      // A lattice accepted by the drift gates can agree with periods from an unclassified spectral reading.
      return { x: D.X, y: D.Y, class: ok.faint ? 'weak' : 'grid', confidence: ok.confidence, evidence: ev, alternatives, profile, warp: D.warp, base }
    }
  }
  return { x: X, y: Y, class: cls, confidence, evidence: ev, alternatives, profile }
}

/** Thin lines on soft alpha can bypass the RGB ramp guard and give drift half the real count. */
export function finerDriftReading(img: Image, x: Axis, y: Axis, scale: number, opts: GridOptions) {
  const targetW = x.count * scale, targetH = y.count * scale
  const finer = spectralGrid(img, { ...opts, targetW, targetH, profile: 'd2' })
  const coherence = Math.min(finer.x.coherence, finer.y.coherence)
  return finer.class !== 'none' && finer.x.count === targetW && finer.y.count === targetH &&
    coherence >= Math.max(0.3, Math.min(x.coherence, y.coherence) + 0.05)
}

/**
 * lockGrid(img, countX, countY, { mask?, preset?, profile?, edges? }) -> Grid with period len/count; phase and
 * elastic cuts re-solved (on the given edge profile, see detectGrid).
 */
export function lockGrid(img: Image, countX: number, countY: number, { mask, preset, profile = 'd1', edges = null }: GridOptions = {}): Grid {
  const ev = [`locked to ${countX}x${countY} cells`]
  const { pr, axes } = edgeSetup(img, mask, profile, edges)
  const [b7, b8, b9] = pr.blockiness
  const jpeg = !!preset?.jpegStrict || b8 >= 1.2 * Math.max(b7, b9)
  const [X, Y] = [countX, countY].map((n, a) => {
    const A = axes[a], ax = lockedAxis(A, n, ev, a ? 'y' : 'x')
    return { ...ax, agreement: agreement(A.bands, A.len, ax.period) }
  })
  const { cls, confidence } = classify(pr, X, Y, jpeg, ev, null)
  return { x: X, y: Y, class: cls, confidence, evidence: ev, profile }
}

function lockedAxis(A: AxisSetup, n: number, ev?: string[], name?: string): Axis {
  const p = A.len / n, ax = buildAxis(A, p, n)
  // D52: elastic cuts rejected for their count, or regular cuts with the wrong count: count-constrained DP
  if (!A.d2 && p >= 4 && n >= 2 && (ax.count !== n || (!ax.elastic && ax.gain >= 1.5))) {
    const cc = countCuts(A.e, A.len, n, ax.phase)
    if (cc) {
      Object.assign(ax, { cuts: Float64Array.from(cc), count: n, elastic: false, countDP: true, coherence: coherence(A.x, cc), support: edgeSupport(A, cc, p) })
      ev?.push(`${name}: count-constrained cuts (${n - 1} by DP; elastic missed the count)`)
    }
  }
  if (ax.count !== n) { // a numeric edge case: fall back to n regular cells
    let c = regularCuts(A.len, p, ax.phase)
    if (c.length - 1 !== n) c = Array.from(regularAxis(A.len, p).cuts)
    Object.assign(ax, { cuts: Float64Array.from(c), count: n, elastic: false, coherence: coherence(A.x, c), support: edgeSupport(A, c, p) })
  }
  return ax
}

// ---------------------------------------------------------------- drifting AI lattices (D98)

// DRIFT_AGREE: an axis whose spectral period is within 3 % of the autocorrelation period takes the spectral one
// (a whole-profile DFT fit, more precise than the autocorrelation centroids when its lines exist)
const soft = (a: number) => a >= 32 && a < 224
// DRIFT_OCTAVE: midpoint excess (midRatio) at or above which the drift cell is halved. OBSERVED, local-only, not
// rights-cleared: correct tuning cells 0.01-0.11 (one at 0.11, the rest <= 0.05), a two-cell synthetic lattice with
// one-cell details 0.19
const DRIFT_OCTAVE = 0.15
/** D102: at this share of the cuts' edge mass or more at the half cuts, the period is a repeat of the picture, not a cell. */
const OCTAVE_MAX = 0.75
// DRIFT_DIVIDE (D101): the largest sub-cell count the anti-octave check tests (1/2 and 1/3). OBSERVED (bench seeds 0-1,
// 161 drift lattices): at 1/4, soft-alpha UI sprites reach a joint excess of 0.21-0.36 from soft matte ramps
const DRIFT_DIVIDE = 3
// DRIFT_INNER (D101): the per-cell sub-cell excess (midRatio .cell, max over k <= DRIFT_DIVIDE) below which a drift
// lattice is accepted. OBSERVED, local-only, not rights-cleared: accepted real lattices 0.01-0.16, a 3x UI card (V20) 0.24
// (a 3x lattice: the coarse font carries the edge mass, hill and cloud stair-steps sit inside its cells)
const DRIFT_INNER = 0.2
const DRIFT_T = 24, DRIFT_CLAMP = 200, DRIFT_QMIN = 3, DRIFT_K = 6, DRIFT_LINES = 256, DRIFT_AGREE = 0.03

/**
 * Summed autocorrelation of per-line edge terms (rows for x, columns for y; <= DRIFT_LINES evenly
 * spaced lines): premultiplied 4-channel L1 step minus DRIFT_T, capped at DRIFT_CLAMP. Each line
 * keeps its own phase, so a lattice whose phase slips across the image (AI drift) still peaks at
 * multiples of the cell size, where the projected profile's spectrum smears. Two lines per complex
 * FFT; one transform of the summed power gives the (unnormalized) autocorrelation.
 */
function lineAcf(pr: EdgeProfile, mask: Uint8Array | null | undefined, axis: number, maxLag: number) {
  const { W, H, pm } = pr, len = axis ? H : W, other = axis ? W : H
  let N = 1
  while (N < len + maxLag + 1) N <<= 1
  const nl = Math.min(other, DRIFT_LINES), pw = new Float64Array(N), re = new Float64Array(N), im = new Float64Array(N)
  let events = 0, anySoft = false
  for (let i = 3; i < pm.length && !anySoft; i += 4) anySoft = soft(pm[i])
  const al = (l: number, i: number) => i < 0 || i >= len ? 0 : pm[4 * (axis ? i * W + l : l * W + i) + 3]
  const ramp = (l: number, i: number) => soft(al(l, i)) && (soft(al(l, i - 1)) || soft(al(l, i + 1))) // in a run of >= 2 soft pixels
  const term = (l: number, i: number) => { // step before pixel i on line l
    const p = axis ? i * W + l : l * W + i, q = axis ? p - W : p - 1
    if (mask && (mask[p] || mask[q])) return 0
    const o = 4 * p, r = 4 * q
    if (anySoft && (ramp(l, i) || ramp(l, i - 1))) return 0 // a soft matte ramp sits where the matte is, not on the lattice
    const v = Math.abs(pm[o] - pm[r]) + Math.abs(pm[o + 1] - pm[r + 1]) + Math.abs(pm[o + 2] - pm[r + 2]) + Math.abs(pm[o + 3] - pm[r + 3]) - DRIFT_T
    return v <= 0 ? 0 : v < DRIFT_CLAMP ? v : DRIFT_CLAMP
  }
  for (let k = 0; k < nl; k += 2) {
    re.fill(0); im.fill(0)
    const la = Math.floor(((k + 0.5) * other) / nl), lb = k + 1 < nl ? Math.floor(((k + 1.5) * other) / nl) : -1
    for (let i = 1; i < len; i++) { re[i] = term(la, i); if (lb >= 0) im[i] = term(lb, i); if (re[i]) events++; if (im[i]) events++ }
    fft(re, im)
    // two real lines in one transform: |A_f|^2 + |B_f|^2 = (|Z_f|^2 + |Z_(N-f)|^2) / 2
    for (let f = 0; f < N; f++) { const g = (N - f) & (N - 1); pw[f] += (re[f] * re[f] + im[f] * im[f] + re[g] * re[g] + im[g] * im[g]) / 2 }
  }
  im.fill(0)
  fft(pw, im) // the power is real and even: its transform is real, N x the autocorrelation
  return { a: pw.slice(0, maxLag + 1), events: events / nl }
}

/** Peak-minus-trough comb on the autocorrelation: mean over k <= DRIFT_K of a(kq) - a((k - 1/2) q); its share of the mean peak. */
function acfContrast(a: Float64Array, q: number) {
  let pk = 0, tr = 0, n = 0
  for (let k = 1; k <= DRIFT_K && k * q <= a.length - 1; k++) { pk += interp(a, k * q); tr += interp(a, (k - 0.5) * q); n++ }
  return n && pk > 0 ? { s: (pk - tr) / n, share: (pk - tr) / pk } : { s: 0, share: 0 }
}

/**
 * One cell size for both axes (square AI cells): argmax over q in [DRIFT_QMIN, qmax] (0.4 % log grid)
 * of the axes' max-normalized contrast sum. A comb at twice the period puts its troughs on peaks and
 * scores low, so the argmax is not drawn to multiples; at half the period it scores half, so 2q
 * replaces q while the best 2q (+-3 %) keeps > 1/2 the score (half-cell features). Each axis then
 * refines by centroid regression (acfRefine).
 */
function driftPeriod(ax: Float64Array, ay: Float64Array, qmaxX: number, qmaxY: number) {
  const qmin = DRIFT_QMIN, qmax = Math.min(qmaxX, qmaxY)
  if (qmax < qmin) return null
  const qs = [], sx = [], sy = []
  for (let q = qmin; q <= qmax; q *= 1.004) { qs.push(q); sx.push(acfContrast(ax, q).s); sy.push(acfContrast(ay, q).s) }
  let mx = 0, my = 0
  for (let i = 0; i < qs.length; i++) { if (sx[i] > mx) mx = sx[i]; if (sy[i] > my) my = sy[i] }
  if (!(mx > 0 && my > 0)) return null
  const J = (q: number) => acfContrast(ax, q).s / mx + acfContrast(ay, q).s / my
  let bi = 0
  for (let i = 1; i < qs.length; i++) if (sx[i] / mx + sy[i] / my > sx[bi] / mx + sy[bi] / my) bi = i
  let q = qs[bi]
  for (let it = 0; it < 2; it++) {
    let b2 = -Infinity, q2 = 0
    for (let t = 1.94 * q; t <= 2.06 * q && t <= qmax; t *= 1.004) { const v = J(t); if (v > b2) { b2 = v; q2 = t } }
    if (q2 && b2 > 0.5 * J(q)) q = q2
    else break
  }
  // per axis (AI cells can be a few % anisotropic); a refinement that leaves +-10 % or loses > 25 % of the axis's
  // contrast share at q (a weak axis drawn to a trough) keeps q
  const refined = (a: Float64Array) => { const r = acfRefine([a], q); return Math.abs(r / q - 1) <= 0.1 && acfContrast(a, r).share >= 0.75 * acfContrast(a, q).share ? r : q }
  return { q, qmin, score: J(q) / 2, x: refined(ax), y: refined(ay) }
}

/**
 * Sub-pixel period: an off-integer lattice splits each autocorrelation peak over the integer lags around
 * k q, so the centroid of the peak (lags within +-0.3 q, above the mean of the two neighbouring troughs)
 * locates it; q = sum m_k k c_k / sum m_k k^2 over k <= DRIFT_K and the given autocorrelations (m_k = peak
 * mass, each autocorrelation's masses scaled to sum 1), three rounds. OBSERVED (committed synthetic presets,
 * per axis): median period error 1.7 % -> 1.0 %.
 */
function acfRefine(acfs: Float64Array[], q0: number) {
  let q = q0
  for (let it = 0; it < 3; it++) {
    let num = 0, den = 0
    for (const a of acfs) {
      let n = 0, d = 0, mt = 0
      for (let k = 1; k <= DRIFT_K && (k + 0.5) * q <= a.length - 1; k++) {
        const base = (interp(a, (k - 0.5) * q) + interp(a, (k + 0.5) * q)) / 2
        let m = 0, c = 0
        for (let l = Math.ceil(k * q - 0.3 * q); l <= Math.floor(k * q + 0.3 * q); l++) { const v = a[l] - base; if (v > 0) { m += v; c += v * l } }
        if (m > 0) { n += m * k * (c / m); d += m * k * k; mt += m }
      }
      if (mt > 0) { num += n / mt; den += d / mt }
    }
    if (den > 0) q = num / den
  }
  return q
}

/**
 * Cuts with the anchors' count: interior cut k within +-p/2 of anchor k; quarter-pixel DP minimizing
 * sum of -w e(c) + 1.2 ((c - anchor) / p)^2 plus 3.5 ((width - anchor width) / p)^2 per cell (so
 * partial edge cells stay partial); widths >= half the anchor width. The anchors when no path exists.
 */
function anchoredCuts(e: Float64Array, len: number, anc: Numbers, p: number, w: number, R = 0.5 * p, S = 4) {
  const n = anc.length - 1
  if (n < 2) return Float64Array.from(anc)
  let prevPos = [0], prevCost = [0]
  const levels = []
  for (let k = 1; k < n; k++) {
    const a = anc[k], wa = anc[k] - anc[k - 1], gmin = Math.max(0.25, 0.5 * wa)
    const lo = Math.max(1, Math.ceil((a - R) * S)), hi = Math.min(len * S - 1, Math.floor((a + R) * S))
    const pos = [], cost = [], from = []
    for (let j = lo; j <= hi; j++) {
      const c = j / S
      let bv = Infinity, bi = -1
      for (let i = 0; i < prevPos.length; i++) {
        const g = c - prevPos[i]
        if (g < gmin) break // prevPos ascends
        const t = (g - wa) / p, v = prevCost[i] + 3.5 * t * t
        if (v < bv) { bv = v; bi = i }
      }
      if (bi < 0) continue
      const t = (c - a) / p
      pos.push(c); from.push(bi); cost.push(bv - w * interp(e, c) + 1.2 * t * t)
    }
    if (!pos.length) return Float64Array.from(anc)
    levels.push({ pos, from })
    prevPos = pos; prevCost = cost
  }
  const wl = len - anc[n - 1]
  let bv = Infinity, bi = -1
  for (let i = 0; i < prevPos.length; i++) {
    if (len - prevPos[i] < Math.max(0.25, 0.5 * wl)) continue
    const t = (len - prevPos[i] - wl) / p, v = prevCost[i] + 3.5 * t * t
    if (v < bv) { bv = v; bi = i }
  }
  if (bi < 0) return Float64Array.from(anc)
  const cuts = new Float64Array(n + 1)
  cuts[n] = len
  for (let k = n - 1; k >= 1; k--) { const L = levels[k - 1]; cuts[k] = L.pos[bi]; bi = L.from[bi] }
  return cuts
}

const median3 = (a: number, b: number, c: number) => Math.max(Math.min(a, b), Math.min(Math.max(a, b), c))

/**
 * Band-local cuts of one axis (D98): the FINE band profiles grouped into bands about 5 cells deep
 * along the other axis (2..FINE); each band's cuts by anchoredCuts (the middle band on the axis's global
 * cuts, the others outward on their solved neighbour), its edge term weighted by min(1, band energy / mean
 * band energy) so empty bands keep their anchors; then a 3-tap median per cut across bands. A band keeps its own
 * cuts only when its edge capture there beats the global cuts by BAND_MARGIN (else quantization noise moves cells
 * a lattice without drift does not have). Null below 2 bands.
 */
const BAND_MARGIN = 0.05
function bandCuts(fine: Float64Array[], len: number, otherLen: number, cuts: Numbers, p: number, pOther: number) {
  const nb = Math.min(FINE, Math.round(otherLen / (5 * pOther)))
  if (nb < 2) return null
  const at = new Float64Array(nb), prof: Float64Array[] = [], E = new Float64Array(nb)
  let Et = 0
  for (let b = 0; b < nb; b++) {
    const f0 = Math.floor((b * FINE) / nb), f1 = Math.floor(((b + 1) * FINE) / nb), P = new Float64Array(len + 1)
    for (let f = f0; f < f1; f++) { const F = fine[f]; for (let i = 0; i <= len; i++) P[i] += F[i] }
    for (let i = 0; i <= len; i++) E[b] += P[i]
    Et += E[b]
    at[b] = (((f0 + f1) / 2) * otherLen) / FINE
    prof.push(P)
  }
  // the middle band is anchored on the global cuts, then each band outward on its solved neighbour, so a slow
  // drift can accumulate past half a cell; a near-empty band copies its neighbour
  const raw: Float64Array[] = new Array(nb), mid = nb >> 1
  // a band anchored on its solved neighbour moves at most a quarter cell from it (half-pixel steps)
  const solve = (b: number, anc: Numbers) => { const w = Et > 0 ? Math.min(1, (E[b] * nb) / Et) : 0; raw[b] = w > 0.05 ? (b === mid ? anchoredCuts(edgeSignal(prof[b]), len, anc, p, w) : anchoredCuts(edgeSignal(prof[b]), len, anc, p, w, 0.25 * p, 2)) : Float64Array.from(anc) }
  solve(mid, cuts)
  for (let b = mid - 1; b >= 0; b--) solve(b, raw[b + 1])
  for (let b = mid + 1; b < nb; b++) solve(b, raw[b - 1])
  const out = raw.map((c, b) => {
    if (b === 0 || b === nb - 1) return c
    const m = new Float64Array(c.length)
    for (let k = 0; k < c.length; k++) m[k] = median3(raw[b - 1][k], c[k], raw[b + 1][k])
    return m
  })
  // a band leaves the global cuts only when its edges sit on its cuts by a margin (else it is noise)
  let moved = 0
  for (let b = 0; b < nb; b++) {
    const e = edgeSignal(prof[b])
    if (capture(e, out[b]) > (1 + BAND_MARGIN) * capture(e, cuts)) moved++
    else out[b] = Float64Array.from(cuts)
  }
  return { at, cuts: out, moved }
}

/**
 * Sub-cell evidence (D98, D101) for k equal sub-cells of each interior cell, on the fine band profiles at each band's
 * own (warped) cuts; peaks within +-max(1, 0.2 p / k). The floor is the mean peak at the sub-cells' centres (j + 1/2)/k.
 * mass: edge mass at the sub-cuts j/k over the mass at the cuts, both above the floor: max(0, M - Q) / (C - Q); near 0
 * when the cells are real (flat inside), comparable to 1 when the lattice is k cells (k = 2 is D98's midpoint excess).
 * cell (D101): per active cell (its strongest cut or sub-cut peak at least a tenth of the profiles' maximum), the
 * strongest sub-cut peak above the floor over that strongest peak, averaged: the share of cells that hold an edge as
 * crisp as their own boundaries, whatever its contrast. mass is dominated by the highest-contrast edges, cell is not.
 */
function midRatio(fine: Float64Array[], otherLen: number, cuts: Numbers, warp: WarpAxis | null, p: number, k = 2) {
  const r = Math.max(1, (0.2 * p) / k), n = cuts.length - 1
  let C = 0, M = 0, Q = 0, S = 0, N = 0, gmax = 0
  for (const F of fine) for (let i = 1; i < F.length - 1; i++) if (F[i] > gmax) gmax = F[i]
  const peak = (F: Float64Array, c: number) => {
    let m = 0
    for (let i = Math.max(1, Math.ceil(c - r)); i <= Math.min(F.length - 2, Math.floor(c + r)); i++) if (F[i] > m) m = F[i]
    return m
  }
  for (let f = 0; f < FINE; f++) {
    const F = fine[f], t = ((f + 0.5) * otherLen) / FINE
    for (let c = 1; c < n - 1; c++) {
      const a = warp ? warpCut(warp, c, t) : cuts[c], b = warp ? warpCut(warp, c + 1, t) : cuts[c + 1]
      let m = 0, q = 0, top = 0
      for (let j = 1; j < k; j++) { const u = j / k, v = peak(F, a * (1 - u) + b * u); m += v; if (v > top) top = v }
      for (let j = 0; j < k; j++) { const u = (j + 0.5) / k; q += peak(F, a * (1 - u) + b * u) }
      const ca = peak(F, a), e = Math.max(ca, peak(F, b), top)
      C += ca; M += m / (k - 1); Q += q / k
      if (e >= 0.1 * gmax && e > 0) { S += Math.max(0, top - q / k) / e; N++ }
    }
  }
  return { mass: C > Q ? Math.max(0, M - Q) / (C - Q) : 0, cell: N ? S / N : 0 }
}

/** Cut k of a warped axis at other-axis coordinate t: linear between band centres, clamped at the ends. */
export function warpCut(wa: WarpAxis, k: number, t: number) {
  const at = wa.at, n = at.length
  if (t <= at[0]) return wa.cuts[0][k]
  if (t >= at[n - 1]) return wa.cuts[n - 1][k]
  let b = 0
  while (b < n - 2 && t > at[b + 1]) b++
  const u = (t - at[b]) / (at[b + 1] - at[b])
  return wa.cuts[b][k] + (wa.cuts[b + 1][k] - wa.cuts[b][k]) * u
}

/** A drift axis: anchoredCuts on the given anchors (their count is kept) and the evidence classify() reads. */
function driftAxis(A: AxisSetup, p: number, anchors: Numbers) {
  const cuts = anchoredCuts(A.e, A.len, anchors, p, 1)
  return { period: p, phase: cuts.length > 2 ? cuts[1] % p : 0, cuts: Float64Array.from(cuts), count: cuts.length - 1, elastic: true, prominence: linePeak(A.sp, 1 / p) / Math.max(1e-12, A.med), coherence: coherence(A.x, cuts), support: edgeSupport(A, cuts, p), agreement: agreement(A.bands, A.len, p) }
}

/**
 * Drift-robust lattice (D98) for images the spectral detector leaves weak or none: one cell size from
 * per-line edge autocorrelations (driftPeriod; per axis the spectral period instead when it agrees within
 * DRIFT_AGREE), anchoredCuts on the regular lattice per axis, band-local
 * cuts (bandCuts) as grid.warp, and the evidence classify() uses on its global cuts. Null without a
 * periodic autocorrelation on both axes.
 */
function driftGrid(img: Image, pr: EdgeProfile, axes: AxisSetup[], mask: Uint8Array | null | undefined, ev: string[], spectral: Pair) {
  const W = img.width, H = img.height
  const LX = lineAcf(pr, mask, 0, Math.min(W - 1, 768)), LY = lineAcf(pr, mask, 1, Math.min(H - 1, 768)), ax = LX.a, ay = LY.a
  const per = driftPeriod(ax, ay, Math.min(W / 4, 128), Math.min(H / 4, 128))
  if (!per) { ev.push('drift: no periodic edge autocorrelation'); return null }
  const build = (qx: number, qy: number) => {
    const [X, Y] = axes.map((A, a) => {
      const q = a ? qy : qx, p = Math.abs(spectral[a] / q - 1) <= DRIFT_AGREE ? spectral[a] : q
      return driftAxis(A, p, regularCuts(A.len, p, phaseOf(A.e, A.len, p)))
    })
    const wx = bandCuts(pr.fx, W, H, X.cuts, X.period, Y.period), wy = bandCuts(pr.fy, H, W, Y.cuts, Y.period, X.period)
    return { X, Y, wx, wy }
  }
  let qx = per.x, qy = per.y, L = build(qx, qy)
  // anti-octave (D98, D101): edge mass at the cuts of k equal sub-cells above the floor between them means the
  // lattice is k cells. k = 2 and 3 are tested; the one with more excess divides the cell and the divided lattice is
  // tested again (up to three rounds), so 4-, 6- and 9-fold lattices resolve step by step. Larger k is not tested:
  // soft matte ramps put edge mass at a cell's quarter points (DRIFT_DIVIDE)
  let kd = 1, excText = ''
  for (let round = 0; round < 3; round++) {
    const exc: number[] = []
    let kb = 2
    // k > 2 only with room for its sub-cell: below the minimum cell its peak windows overlap the cuts' blur
    for (let k = 2; k <= DRIFT_DIVIDE && (k === 2 || Math.min(qx, qy) / k >= per.qmin); k++) {
      exc.push((midRatio(pr.fx, H, L.X.cuts, L.wx, L.X.period, k).mass + midRatio(pr.fy, W, L.Y.cuts, L.wy, L.Y.period, k).mass) / 2)
      if (exc[k - 2] > exc[kb - 2]) kb = k
    }
    excText += (round ? '; then ' : '') + exc.map((e, i) => `1/${i + 2} ${f2(e)}`).join(', ')
    if (exc[kb - 2] < DRIFT_OCTAVE) break
    // with no room for the sub-cell the lattice contradicts itself
    if (Math.min(qx, qy) / kb < per.qmin) { ev.push(`drift: sub-cell excess ${excText} at cell ${f2(per.q)}: 1/${kb} >= ${DRIFT_OCTAVE}, and that cell is below ${f2(per.qmin)}: no lattice`); return null }
    qx /= kb; qy /= kb; kd *= kb; L = build(qx, qy)
    excText += `: 1/${kb} >= ${DRIFT_OCTAVE}, divided`
  }
  const { X, Y, wx, wy } = L
  // inner edges (D101): crisp edges inside the cells of the final lattice, per cell whatever their contrast
  let inner = 0
  for (let k = 2; k <= DRIFT_DIVIDE && (k === 2 || Math.min(qx, qy) / k >= per.qmin); k++) inner = Math.max(inner, (midRatio(pr.fx, H, X.cuts, wx, X.period, k).cell + midRatio(pr.fy, W, Y.cuts, wy, Y.period, k).cell) / 2)
  const share = [acfContrast(ax, qx).share, acfContrast(ay, qy).share]
  const strength = [acfContrast(ax, qx).s / Math.max(1e-12, ax[0]), acfContrast(ay, qy).s / Math.max(1e-12, ay[0])]
  ev.push(`drift: autocorrelation cell ${f2(per.q)} (joint score ${f2(per.score)}), -> x ${f2(per.x)} y ${f2(per.y)}, sub-cell excess ${excText}${kd > 1 ? ` (cell divided by ${kd})` : ''}, cuts at x ${f2(X.period)} y ${f2(Y.period)}, contrast share x ${f2(share[0])} y ${f2(share[1])}, strength x ${strength[0].toFixed(3)} y ${strength[1].toFixed(3)}, edge support x ${X.support == null ? '-' : f2(X.support)} y ${Y.support == null ? '-' : f2(Y.support)}, edges per line x ${f2(LX.events)} y ${f2(LY.events)}, ${X.count}x${Y.count} cells, bands x ${wx ? wx.at.length : 0} y ${wy ? wy.at.length : 0} (off the global cuts x ${wx ? wx.moved : 0} y ${wy ? wy.moved : 0})`)
  return { X, Y, share, strength, inner, events: [LX.events, LY.events], score: per.score, warp: wx && wy ? { x: wx, y: wy } : null }
}

/**
 * D98 acceptance, calibrated on real AI images (OBSERVED, local-only, not rights-cleared): both axes'
 * autocorrelation contrast share >= DRIFT_SHARE (gridded 0.18-1.00, the no-grid scene 0.01-0.02), purity
 * ratio < DRIFT_PURITY and cell step ratio < DRIFT_STEP on the global cuts (gridded <= 0.10 and <= 0.27,
 * the scene 0.70 and 1.51), >= 8 cells per axis and >= DRIFT_EVENTS edge terms per sampled line on both
 * axes (real images >= 7.8; a few sparks on a masked checker 0.3-1.0, too little evidence for a lattice).
 * At most DRIFT_PER_CELL edge terms per line per cell on both axes: edges of flat cells sit on the cuts, at most a
 * boundary blurred over two pixels each (accepted real lattices <= 1.36; a sprite sheet's frame tiling 3.4, rejected
 * textured images 4.3-19.8). Confidence = min share x (1 - purity).
 */
// D134: with no other reading, a lattice just short of DRIFT_SHARE or DRIFT_STRENGTH is still offered as a weak one when
// its cells are clearly flat and its cuts hold edges on both axes
const FAINT_SHARE = 0.1, FAINT_STRENGTH = 0.005, FAINT_PURITY = 0.15, FAINT_SUPPORT = 0.3
const DRIFT_SHARE = 0.15, DRIFT_PURITY = 0.3, DRIFT_STEP = 0.5, DRIFT_EVENTS = 2, DRIFT_STRENGTH = 0.008, DRIFT_PER_CELL = 2
function driftAccepted(pr: EdgeProfile, D: NonNullable<ReturnType<typeof driftGrid>>, ev: string[]) {
  const { ratio, step } = purity(pr, D.X.cuts, D.Y.cuts), share = Math.min(D.share[0], D.share[1])
  const events = Math.min(D.events[0], D.events[1]), perCell = Math.max(D.events[0] / D.X.count, D.events[1] / D.Y.count)
  const strength = Math.min(D.strength[0], D.strength[1]), support = Math.min(D.X.support ?? 0, D.Y.support ?? 0)
  const cells = step < DRIFT_STEP && Math.min(D.X.count, D.Y.count) >= 8 && events >= DRIFT_EVENTS && perCell <= DRIFT_PER_CELL && D.inner < DRIFT_INNER
  const ok = cells && share >= DRIFT_SHARE && ratio < DRIFT_PURITY && strength >= DRIFT_STRENGTH
  const faint = !ok && cells && share >= FAINT_SHARE && ratio < FAINT_PURITY && strength >= FAINT_STRENGTH && support >= FAINT_SUPPORT
  ev.push(`drift: ${ok ? 'accepted' : faint ? 'faint' : 'rejected'} (min contrast share ${f2(share)} >= ${DRIFT_SHARE}, purity ${f2(ratio)} < ${DRIFT_PURITY}, step ${f2(step)} < ${DRIFT_STEP}, ${D.X.count}x${D.Y.count} >= 8 cells, ${f2(events)} >= ${DRIFT_EVENTS} edges per line, strength ${strength.toFixed(3)} >= ${DRIFT_STRENGTH}, inner edges ${f2(D.inner)} < ${DRIFT_INNER}, ${f2(perCell)} <= ${DRIFT_PER_CELL} edges per line per cell)`)
  return ok || faint ? { confidence: Math.round(share * Math.max(0, 1 - ratio) * 1000) / 1000, faint } : null
}

/** Edge magnitudes in alpha and premultiplied OKLab, across evenly sampled scan lines. */
function phaseEnergy(img: Image, vertical: boolean) {
  const { width, height, data } = img
  const len = vertical ? height : width, across = vertical ? width : height
  const stride = vertical ? width * 4 : 4, lineStride = vertical ? 4 : width * 4
  const energy = new Float64Array(len), lab = new Float64Array(3)
  const lines = Math.min(LINES, across)
  for (let line = 0; line < lines; line++) {
    const base = Math.floor((line + 0.5) * across / lines) * lineStride
    let alpha = 0, lightness = 0, a = 0, b = 0, rgb = -1
    for (let i = 0; i < len; i++) {
      const p = base + i * stride, nextAlpha = data[p + 3] / 255
      const key = (data[p] << 16) | (data[p + 1] << 8) | data[p + 2]
      if (nextAlpha && key !== rgb) {
        srgbToOklab(data[p], data[p + 1], data[p + 2], lab, 0)
        rgb = key
      }
      const nextLightness = nextAlpha * lab[0], nextA = nextAlpha * lab[1], nextB = nextAlpha * lab[2]
      if (i) {
        const edge = Math.sqrt((nextAlpha - alpha) ** 2 + (nextLightness - lightness) ** 2 + (nextA - a) ** 2 + (nextB - b) ** 2)
        if (edge > 0.015) energy[i] += edge
      }
      alpha = nextAlpha
      lightness = nextLightness
      a = nextA
      b = nextB
    }
  }
  return energy
}

function positionedAxis(energy: Float64Array, count: number, detected: Axis) {
  const len = energy.length, p = len / count
  let real = 0, imaginary = 0, mass = 0
  for (let i = 1; i < len; i++) {
    const angle = TWO_PI * i / p
    real += energy[i] * cosDet(angle)
    imaginary += energy[i] * sinDet(angle)
    mass += energy[i]
  }
  if (mass < 0.1 || real * real + imaginary * imaginary < (0.52 * mass) ** 2) return null
  // Penalize strong edges left inside a cell. Include the detector's phase
  // when its period agrees, and keep the zero phase on close scores.
  const residual = (phase: number) => {
    let loss = 0
    for (let i = 1; i < len; i++) {
      const cycles = i / p - phase
      loss += energy[i] * (cycles - Math.round(cycles)) ** 2
    }
    return loss
  }
  let phase = 0, loss = residual(0)
  const zero = loss
  const detectedPhase = detected.phase / detected.period
  const trials = [-0.5, -0.375, -0.25, -0.125, 0.125, 0.25, 0.375]
  if (Math.abs(detected.period / p - 1) < 0.02) trials.push(detectedPhase - Math.round(detectedPhase))
  for (const candidate of trials) {
    const next = residual(candidate)
    if (next < loss) {
      phase = candidate
      loss = next
    }
  }
  // Refine the winner for subpixel edges split between two source pixels.
  const coarse = phase
  for (let i = -7; i <= 7; i++) {
    const nextPhase = coarse + i / 64
    const signed = nextPhase - Math.round(nextPhase)
    const next = residual(signed)
    if (next < loss) {
      phase = signed
      loss = next
    }
  }
  if (Math.abs(phase) > 0.39) return null
  if (loss > 0.85 * zero) phase = 0
  const axis = regularAxis(len, p)
  // First and last cells absorb the clipped edge slivers. Interior cell k
  // stays paired with the nearest origin-aligned output cell k.
  axis.phase = (phase < 0 ? phase + 1 : phase) * p
  for (let k = 1; k < count; k++) axis.cuts[k] = (k + phase) * p
  return axis
}

/** Pixels at least half opaque whose centres lie in [from, to) along one axis. */
function inkBetween(img: Image, vertical: boolean, from: number, to: number) {
  const { width, height, data } = img
  const len = vertical ? height : width, across = vertical ? width : height
  const a = Math.max(0, Math.floor(from - 0.5) + 1), b = Math.min(len, Math.ceil(to - 0.5))
  let ink = 0
  for (let line = 0; line < across; line++) {
    for (let i = a; i < b; i++) if (data[(vertical ? i * width + line : line * width + i) * 4 + 3] >= 128) ink++
  }
  return ink
}

/**
 * Whole-cell registration guard for transparent art. Offsets f and f - 1 or f + 1 share every
 * seam. The nearest offset implies that the art ends |f| cells before the canvas edge: before the
 * first seam for f > 0, after the last seam for f < 0. Ink in that strip means the art may sit one
 * cell further along, which would move every output pixel by one cell, so the fallback declines.
 * Choosing the farther offset instead is unsafe: elastic drift can also push ink into the strip.
 * Opaque art carries no such cue.
 */
function strayInk(img: Image, vertical: boolean, axis: Axis, count: number) {
  const len = vertical ? img.height : img.width, p = len / count, f = axis.cuts[1] / p - 1
  if (!f) return false
  const ink = f > 0 ? inkBetween(img, vertical, 0, f * p) : inkBetween(img, vertical, len + f * p, len)
  return ink >= Math.max(2, p)
}

/** Recover a requested lattice only when both axes have independent phase evidence. */
export function alignRequestedGrid(img: Image, grid: Grid, w: number, h: number): Grid | null {
  const px = img.width / w, py = img.height / h
  if (w < 4 || h < 4 || Math.min(px, py) < 2.25 || Math.max(px, py) > 8 ||
      Math.abs(px / py - 1) > 0.04 || grid.class === 'grid' || !!grid.warp ||
      grid.class === 'exact' || grid.profile === 'd2') return null
  const x = positionedAxis(phaseEnergy(img, false), w, grid.x)
  const y = positionedAxis(phaseEnergy(img, true), h, grid.y)
  if (!x || !y || (!x.phase && !y.phase)) return null
  let transparent = false
  for (let i = 3; i < img.data.length && !transparent; i += 4) transparent = img.data[i] < 128
  if (transparent && (strayInk(img, false, x, w) || strayInk(img, true, y, h))) return null
  const suggestedSize = grid.suggestedSize === undefined && grid.class === 'weak'
    ? [grid.x.count, grid.y.count] as Pair : grid.suggestedSize ?? null
  return { ...grid, x, y, class: 'weak', profile: 'aligned', suggestedSize,
    evidence: [...grid.evidence, 'requested grid: phase aligned by alpha and OKLab edges'] }
}
/** Compare the fundamental phase across strips with a bounded shear in either direction. */
function stripFits(A: AxisSetup, fine: Float64Array[], other: number, denoise: boolean) {
  const window = Float64Array.from(fine[0], (_, i) => 0.5 - 0.5 * cosDet(TWO_PI * i / A.len))
  const bands = fine.map(F => {
    const v = Float64Array.from(F, (e, i) => e * window[i])
    return { v, mass: v.reduce((a, b) => a + b, 0) }
  })
  const mass = bands.reduce((a, b) => a + b.mass, 0)
  const px = new Float64Array(A.len), py = new Float64Array(A.len)
  const re = new Float64Array(FINE), im = new Float64Array(FINE)
  const out = []
  for (let n = 8; n <= Math.min(128, A.len / 3.5); n++) {
    const p = A.len / n
    const c = cosDet(TWO_PI / p), s = sinDet(TWO_PI / p)
    let x = 1, y = 0
    for (let i = 1; i < A.len; i++) {
      const next = x * c - y * s
      y = x * s + y * c
      x = next
      px[i] = x
      py[i] = y
    }
    for (let b = 0; b < FINE; b++) {
      const edge = bands[b].v
      let rx = 0, ry = 0
      for (let i = 1; i < A.len; i++) {
        rx += edge[i] * px[i]
        ry += edge[i] * py[i]
      }
      re[b] = rx
      im[b] = ry
    }
    let score = 0, slope = 0, center = 0
    for (let skew = -8; skew <= 8; skew++) {
      const a = -TWO_PI * (skew * 0.008) * other / (p * FINE)
      const cs = cosDet(a), sn = sinDet(a)
      let u = cosDet(-a * (FINE - 1) / 2), v = sinDet(-a * (FINE - 1) / 2), rx = 0, ry = 0
      for (let b = 0; b < FINE; b++) {
        rx += re[b] * u - im[b] * v
        ry += re[b] * v + im[b] * u
        const next = u * cs - v * sn
        v = v * cs + u * sn
        u = next
      }
      const fit = Math.sqrt(rx * rx + ry * ry) / Math.max(1, mass)
      if (fit > score) { score = fit; slope = skew * 0.008; center = rx / Math.max(1e-12, fit * mass) }
    }
    out.push({ n, p, score, slope, center })
  }
  out.sort((a, b) => b.score - a.score)
  const best = out[0]
  // A sharp seam also fits a finer harmonic. Prefer the coarsest divisor when it explains the same mass.
  const divides = (a: number, b: number) => b === 2 * a || b === 3 * a || b === 4 * a
  const fit = denoise && best
    ? out.reduce((a, b) => divides(b.n, best.n) && b.score >= best.score - 0.025 && b.n < a.n ? b : a, best)
    : best
  const runner = fit && out.find(b => b !== fit && !(denoise && divides(fit.n, b.n) && b.score <= fit.score + 0.025))
  return fit ? { ...fit, margin: fit.score - (runner?.score ?? 0) } : null
}

/** Pool signed steps along the seam before measuring contrast so grain does not add up like a real edge. */
function denoisedStrips(pr: EdgeProfile, mask: GridOptions['mask'], axis: number) {
  const { W, H, pm } = pr, len = axis ? H : W, other = axis ? W : H
  const stride = axis ? W : 1, cross = axis ? 1 : W
  const profiles = Array.from({ length: FINE }, () => new Float64Array(len + 1))
  const lines = Math.min(4 * FINE, other - 6)
  for (let k = 0; k < lines; k++) {
    const t = 3 + Math.floor((k + 0.5) * (other - 6) / lines)
    const profile = profiles[Math.floor(t * FINE / other)]
    for (let i = 1; i < len; i++) {
      const pos = i * stride + t * cross
      let r = 0, g = 0, b = 0, a = 0, n = 0
      for (let d = -3; d <= 3; d++) {
        const p = pos + d * cross, q = p - stride
        if (mask && (mask[p] || mask[q])) continue
        const u = 4 * p, v = 4 * q
        r += pm[u] - pm[v]
        g += pm[u + 1] - pm[v + 1]
        b += pm[u + 2] - pm[v + 2]
        a += pm[u + 3] - pm[v + 3]
        n++
      }
      if (!n) continue
      const edge = (Math.abs(r) + Math.abs(g) + Math.abs(b) + Math.abs(a)) / n
      const v = Math.min(120, Math.max(0, edge - 23))
      profile[i] += v * v
    }
  }
  return profiles
}

function denseSmallSteps(pr: EdgeProfile) {
  const { W, H, pm } = pr
  let count = 0
  for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) {
    const p = 4 * (Math.floor((y + 0.5) * H / 24) * W + Math.max(1, Math.floor((x + 0.5) * W / 24)))
    const d = Math.abs(pm[p] - pm[p - 4]) + Math.abs(pm[p + 1] - pm[p - 3]) + Math.abs(pm[p + 2] - pm[p - 2])
    if (pm[p + 3] === 255 && pm[p - 1] === 255 && d >= 12 && d <= 90) count++
  }
  return count >= 0.6 * 24 * 24
}

// D121: how much evidence a strip lattice needs. A picture with a few straight edges fits one of the tried counts by
// chance, so below STRIP_LINES lines in use on an axis the cells must also be square within STRIP_SQUARE, or the
// requested size must be that very count.
const STRIP_LINES = 8, STRIP_SQUARE = 1.03

/**
 * Lock the accepted count while centering the global cuts on the deskewed profile. `lines`: how many interior lines
 * share the edge strength, (sum)^2 / (sum of squares), so one long edge counts as one line.
 */
function stripAxis(A: AxisSetup, fine: Float64Array[], other: number, n: number, slope: number): { axis: Axis; lines: number } {
  const period = A.len / n, deskewed = new Float64Array(A.len + 1)
  for (let b = 0; b < FINE; b++) {
    const offset = slope * other * ((b + 0.5) / FINE - 0.5)
    for (let i = 1; i < A.len; i++) {
      const pos = i + offset
      if (pos > 0 && pos < A.len) deskewed[i] += interp(fine[b], pos)
    }
  }
  const phase = phaseOf(deskewed, A.len, period)
  const solved = countCuts(edgeSignal(deskewed), A.len, n, phase)
  const cuts = solved ? Float64Array.from(solved) : regularAxis(A.len, period).cuts
  const tol = 0.14 * period
  let sum = 0, squares = 0
  for (let k = 1; k < n; k++) {
    let mass = 0
    for (let i = Math.max(1, Math.round(cuts[k] - tol)); i <= Math.min(A.len - 1, Math.round(cuts[k] + tol)); i++) mass += deskewed[i]
    sum += mass
    squares += mass * mass
  }
  return {
    lines: squares ? sum * sum / squares : 0,
    axis: {
      period, phase, cuts, count: n, elastic: false, countDP: !!solved,
      prominence: linePeak(A.sp, 1 / period) / Math.max(1e-12, A.med),
      coherence: coherence(A.x, cuts), support: edgeSupport(A, cuts, period),
      agreement: agreement(A.bands, A.len, period),
    },
  }
}

/** Recover a canvas-spanning count when neither the spectral nor drift reading is conclusive. */
export function secondOpinion(img: Image, prior: Grid, opts: GridOptions): Grid {
  if (prior.class === 'grid' || prior.confidence === 1 || prior.candidates?.length === 0 || img.width < 32 || img.height < 32) return prior
  const { pr, axes } = edgeSetup(img, opts.mask, 'd1', opts.edges)
  const denoise = denseSmallSteps(pr)
  const profiles = denoise ? [denoisedStrips(pr, opts.mask, 0), denoisedStrips(pr, opts.mask, 1)] : [pr.fx, pr.fy]
  const [x, y] = axes.map((A, axis) => stripFits(A, profiles[axis], axes[1 - axis].len, denoise))
  if (!x || !y) return prior
  const margin = Math.min(x.margin, y.margin)
  const rotates = x.slope * y.slope < 0 && Math.abs(x.slope + y.slope) <= 0.016
  const score = Math.min(x.score, y.score)
  const center = Math.min(x.center, y.center)
  const evidence = `strip lattice ${x.n}x${y.n}: scores ${f2(x.score)}/${f2(y.score)}, margin ${f2(margin)}, shear ${f2(x.slope)}/${f2(y.slope)}, canvas phase ${f2(center)}${denoise ? ', grain suppressed' : ''}`
  // Opposite, similar shears corroborate rotation independently of the phase score.
  if (score < (rotates ? 0.27 : 0.45) || margin < 0.012 || center < 0.45 ||
      Math.max(x.p / y.p, y.p / x.p) > 1.45) {
    return { ...prior, evidence: [...prior.evidence, `${evidence}; rejected`] }
  }
  if (prior.suggestedSize?.[0] === x.n && prior.suggestedSize[1] === y.n) return prior
  const { axis: X, lines: lx } = stripAxis(axes[0], profiles[0], pr.H, x.n, x.slope)
  const { axis: Y, lines: ly } = stripAxis(axes[1], profiles[1], pr.W, y.n, y.slope)
  const requested = opts.targetW === x.n && opts.targetH === y.n
  if (!requested && Math.min(lx, ly) < STRIP_LINES && Math.max(x.p / y.p, y.p / x.p) > STRIP_SQUARE) {
    return { ...prior, evidence: [...prior.evidence, `${evidence}; rejected: ${f2(lx)}/${f2(ly)} lines in use and cells not square`] }
  }
  const wx = bandCuts(pr.fx, pr.W, pr.H, X.cuts, X.period, Y.period)
  const wy = bandCuts(pr.fy, pr.H, pr.W, Y.cuts, Y.period, X.period)
  return {
    ...prior, x: X, y: Y, class: 'weak', confidence: score, suggestedSize: [x.n, y.n],
    evidence: [...prior.evidence, `${evidence}; accepted as weak`],
    warp: wx && wy ? { x: wx, y: wy } : null,
  }
}

type InteriorCuts = Pick<Grid, 'x' | 'y' | 'warp'>

/** Sample a stratified subset of cells, using the same two band lookups as cell sampling. */
function interiorLoss(img: Image, grid: InteriorCuts, budget: number, salt: number) {
  const { width: W, height: H, data } = img
  const { x: X, y: Y, warp } = grid
  const cells = X.count * Y.count, count = Math.min(cells, budget)
  const colors = new Float32Array(48), l = new Float32Array(16), a = new Float32Array(16), b = new Float32Array(16)
  const offsets = new Int32Array(16)
  const rgba = new DataView(data.buffer, data.byteOffset, data.byteLength)
  let far = 0
  for (let i = 0; i < count; i++) {
    const start = Math.floor(i * cells / count), end = Math.floor((i + 1) * cells / count)
    const cell = start + ((Math.imul(i + 1 + salt, 0x9e3779b9) ^ (i >>> 3)) >>> 0) % (end - start)
    const x = cell % X.count, y = Math.floor(cell / X.count)
    let x0 = X.cuts[x], x1 = X.cuts[x + 1], y0 = Y.cuts[y], y1 = Y.cuts[y + 1]
    if (warp) for (let round = 0; round < 2; round++) {
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2
      x0 = warpCut(warp.x, x, cy); x1 = warpCut(warp.x, x + 1, cy)
      y0 = warpCut(warp.y, y, cx); y1 = warpCut(warp.y, y + 1, cx)
    }
    let j = 0
    for (let v = 1; v <= 4; v++) {
      const py = Math.min(H - 1, Math.max(0, Math.floor(y0 + (y1 - y0) * v / 5)))
      for (let u = 1; u <= 4; u++) {
        const px = Math.min(W - 1, Math.max(0, Math.floor(x0 + (x1 - x0) * u / 5)))
        offsets[j++] = py * W + px
      }
    }
    const first = rgba.getUint32(4 * offsets[0])
    if (offsets.every((offset) => rgba.getUint32(4 * offset) === first)) continue
    for (let j = 0; j < offsets.length; j++) {
      const p = 4 * offsets[j]
      if (data[p + 3] < 128) {
        colors[3 * j] = 2; colors[3 * j + 1] = colors[3 * j + 2] = 0
      } else srgbToOklab(data[p], data[p + 1], data[p + 2], colors, 3 * j)
      l[j] = colors[3 * j]; a[j] = colors[3 * j + 1]; b[j] = colors[3 * j + 2]
    }
    const L = l.sort()[8], A = a.sort()[8], B = b.sort()[8]
    for (let p = 0; p < colors.length; p += 3) {
      if (Math.abs(colors[p] - L) + Math.abs(colors[p + 1] - A) + Math.abs(colors[p + 2] - B) > 0.1) far++
    }
  }
  return far / (16 * count)
}

const MIXED = 0.12 // D129: more than this share of off-color samples means the cells are not single pixels (real grids: up to 0.09)

/** D124: verify count changes using cell interiors. An existing grid must vouch for the picture. */
export function verifyInterior(img: Image, prior: Grid, opts: GridOptions): Grid {
  if (opts.mask || opts.preset?.jpegStrict || prior.profile !== 'd1' ||
      (prior.class !== 'grid' && prior.class !== 'weak') || prior.confidence >= 0.8) return prior
  const { width: W, height: H } = img
  const nx = prior.x.count, ny = prior.y.count, px = W / nx, py = H / ny
  if (Math.min(nx, ny) < 24 || Math.min(px, py) < 4 || Math.max(px / py, py / px) > 1.15) return prior
  if (prior.class === 'grid' && Math.min(px, py) >= 8) {
    const split = splitMixed(img, prior, opts)
    if (split !== prior) return split
  }
  const hypotheses: Pair[] = []
  const square = (x: number) => hypotheses.push([x, Math.round(x * H / W)])
  // Test half cells only when the current reading is weak. Include exact doubling
  // for pictures with partial cells at the frame.
  if (prior.class === 'weak' && Math.min(px, py) >= 8) {
    hypotheses.push([2 * nx, 2 * ny])
    const twice = Math.round(nx + W / py)
    for (let d = -1; d <= 1; d++) square(twice + d)
  }
  // When drift replaced coherent spectral evidence, check that pitch, using
  // the axis that measured it to recover a near-square pair.
  if (prior.base) {
    for (const [axis, len, old] of [[prior.base.x, W, nx], [prior.base.y, H, ny]] as const) {
      const n = Math.round(len / axis.period)
      if ((axis.agreement ?? 0) < 0.5 || n < old * 1.04 || n > old * 1.25) continue
      const x = Math.round(W / axis.period)
      square(x)
      square(x + 1)
    }
  }
  if (!hypotheses.length) return prior
  const { pr, axes } = edgeSetup(img, opts.mask, 'd1', opts.edges)
  const [b7, b8, b9] = pr.blockiness
  if (b8 >= 1.2 * Math.max(b7, b9)) return prior
  const sample = (g: InteriorCuts) => interiorLoss(img, g, 384, 0)
  const priorLoss = sample(prior)
  if (priorLoss < 0.015) return prior
  const mx = new Map<number, Axis>(), my = new Map<number, Axis>()
  const lock = (axis: number, n: number, cache: Map<number, Axis>) => {
    const old = cache.get(n)
    if (old) return old
    const fresh = lockedAxis(axes[axis], n)
    cache.set(n, fresh)
    return fresh
  }
  const cuts = (x: number, y: number): InteriorCuts => ({ x: lock(0, x, mx), y: lock(1, y, my) })
  const current = cuts(nx, ny), currentLoss = sample(current)
  if (currentLoss < 0.015) return prior
  const normal = (g: InteriorCuts, raw: number) => raw * Math.sqrt(g.x.count * g.y.count / (nx * ny))
  const seen = new Set([nx * (H + 1) + ny])
  const candidates: { g: InteriorCuts; score: number }[] = []
  for (const [x, y] of hypotheses) {
    const key = x * (H + 1) + y
    if (seen.has(key) || x > W / 4 || y > H / 4 || x < nx || y < ny) continue
    seen.add(key)
    const g = cuts(x, y)
    candidates.push({ g, score: normal(g, sample(g)) })
  }
  candidates.sort((a, b) => a.score - b.score)
  if (!candidates.length || candidates[0].score >= Math.min(priorLoss, currentLoss) * (prior.warp ? 1.25 : 0.8)) return prior

  const confirm = (g: InteriorCuts) => interiorLoss(img, g, 2000, 113)
  const baseline = Math.min(confirm(prior), confirm(current))
  let best: InteriorCuts | null = null, bestScore = baseline * 0.74
  for (const { g } of candidates.slice(0, 2)) {
    if (prior.warp) {
      const x = bandCuts(pr.fx, W, H, g.x.cuts, g.x.period, g.y.period)
      const y = bandCuts(pr.fy, H, W, g.y.cuts, g.y.period, g.x.period)
      if (x && y) g.warp = { x, y }
    }
    const raw = confirm(g), score = normal(g, raw)
    if (score >= bestScore || raw >= 0.09 || baseline - raw < 0.006) continue
    best = g
    bestScore = score
  }
  if (!best) return prior
  return { ...prior, ...best, warp: best.warp ?? null, base: null, interiorVerified: true,
    suggestedSize: [best.x.count, best.y.count],
    evidence: [...prior.evidence, `interior loss: ${nx}x${ny} -> ${best.x.count}x${best.y.count}, normalized loss down ${Math.round(100 * (1 - bestScore / baseline))}%`],
  }
}

/**
 * D129: a clear grid whose cells hold several colors each is drawn at half that pitch: large shapes
 * sit on every second line, lettering and rain do not. Halve the cells when that removes nearly half
 * of the mixing.
 */
function splitMixed(img: Image, prior: Grid, opts: GridOptions): Grid {
  const nx = prior.x.count, ny = prior.y.count
  const before = interiorLoss(img, prior, 2000, 113)
  if (before < MIXED) return prior
  const { pr, axes } = edgeSetup(img, opts.mask, 'd1', opts.edges)
  const [b7, b8, b9] = pr.blockiness
  if (b8 >= 1.2 * Math.max(b7, b9)) return prior
  const xs = [2 * nx - 1, 2 * nx, 2 * nx + 1].map((n) => lockedAxis(axes[0], n))
  const ys = [2 * ny - 1, 2 * ny, 2 * ny + 1].map((n) => lockedAxis(axes[1], n))
  let best: InteriorCuts | null = null, after = 0.55 * before
  for (const x of xs) for (const y of ys) {
    const loss = interiorLoss(img, { x, y, warp: null }, 2000, 113)
    if (loss < after) { after = loss; best = { x, y, warp: null } }
  }
  if (!best) return prior
  return { ...prior, ...best, base: null, interiorVerified: true, suggestedSize: [best.x.count, best.y.count],
    evidence: [...prior.evidence, `mixed cells: ${nx}x${ny} -> ${best.x.count}x${best.y.count}, off-color samples ${Math.round(100 * before)}% -> ${Math.round(100 * after)}%`],
  }
}

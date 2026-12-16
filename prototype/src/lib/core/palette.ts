import type { Cells, Numbers } from './types.ts'
// Step 6: palette from cell colors (contract: algorithm-design.md; literature C.6).
// Dedupe by RGB8 -> Wu (1991) box cuts on OKLab -> weighted Lloyd -> Ward merge -> medoids.
// Deconvolved smooth-upscale cells with a near-exact kernel keep close colours apart unless the pair
// looks like one colour (D48).
// All distances use toe-corrected L (toeL); palette entries keep the true OKLab of their medoid.
import { COVERAGE_BUDGET } from './resample.ts'
import { dist2, oklabToSrgb, srgbToOklab, toe, toeL } from './color.ts'

const TAU_MERGE = 0.045, TAU_PROTECT = 0.12, MAX_LLOYD = 20, K_MAX = 64
// D48 split gate: kernel residual below SPLIT_RMS_MAX (fitcells EARLY_RMS, premultiplied RGB RMS);
// a near pair still merges when closer than TAU_FLOOR, when it is a small (< SPLIT_MIN_CELLS) sliver
// touching its partner within TAU_DUP, or when >= MID_SHARE of its cells project into the middle band
// (MID_BAND .. 1 - MID_BAND) of the centroid axis (overlapping, not separable, clusters).
const SPLIT_RMS_MAX = 1, TAU_FLOOR = 0.015, TAU_DUP = 0.03, SPLIT_MIN_CELLS = 10, MID_BAND = 1 / 3, MID_SHARE = 0.1
// D116 area split (see splitAreas)
// D125 shades: the same cuts without the border step, on pictures that already earned more than SHADE_FROM colours
const SHADE_FROM = 48, SHADE_MIN = 60, SHADE_TAU = 0.025, SHADE_KAPPA = 0.6, DARK_TAU = 0.03
const WHITE_MIN = 246, WHITE_TINT = 0.015, WHITE_CELLS = 3 // D127
const AREA_MAX = 128, AREA_CELLS = 100, AREA_MIN = 12, AREA_TAU = 0.04, AREA_HUE = 2, AREA_DARK = 0.25, AREA_BLACK = 0.12, AREA_KAPPA = 0.5, AREA_STEP = 0.5, AREA_NEAR = 2, AREA_SETTLE = 8
// Wu lattice: 32 bins per axis over the sRGB gamut in OKLab (out-of-range values clamp to edge bins)
const BINS = 32, S1 = BINS + 1, LO = [0, -0.25, -0.33], HI = [1, 0.28, 0.21]

export function nearest(P: Numbers, k: number, x: number, y: number, z: number) {
  let best = 0, bd = Infinity
  for (let q = 0; q < k; q++) {
    let dd = x - P[q * 3]
    dd *= dd
    if (dd >= bd) continue
    const da = y - P[q * 3 + 1], db = z - P[q * 3 + 2]
    dd += da * da + db * db
    if (dd < bd) { bd = dd; best = q }
  }
  return best
}

/** Wu's variance-minimizing box cuts on a cumulative-moment lattice; returns a bin-id -> box map. */
function wu(U: Numbers, wt: Numbers, nu: number, k: number) {
  const bin = new Int32Array(nu), M = [0, 1, 2, 3, 4].map(() => new Float64Array(S1 * S1 * S1))
  const at = (r: number, g: number, b: number) => (r * S1 + g) * S1 + b
  for (let i = 0; i < nu; i++) {
    const q = [0, 1, 2].map((a) => 1 + Math.min(BINS - 1, Math.max(0, Math.floor(((U[i * 3 + a] - LO[a]) / (HI[a] - LO[a])) * BINS))))
    const o = at(q[0], q[1], q[2]), w = wt[i], x = U[i * 3], y = U[i * 3 + 1], z = U[i * 3 + 2]
    bin[i] = o
    M[0][o] += w; M[1][o] += w * x; M[2][o] += w * y; M[3][o] += w * z; M[4][o] += w * (x * x + y * y + z * z)
  }
  for (const m of M) {
    for (let r = 1; r < S1; r++) for (let g = 1; g < S1; g++) for (let b = 1; b < S1; b++) {
      m[at(r, g, b)] += m[at(r - 1, g, b)] + m[at(r, g - 1, b)] + m[at(r, g, b - 1)]
        - m[at(r - 1, g - 1, b)] - m[at(r - 1, g, b - 1)] - m[at(r, g - 1, b - 1)] + m[at(r - 1, g - 1, b - 1)]
    }
  }
  // box = [r0, r1, g0, g1, b0, b1], lower bound exclusive
  const vol = (bx: number[], m: number[]|Float64Array<ArrayBuffer>) => m[at(bx[1], bx[3], bx[5])] - m[at(bx[0], bx[3], bx[5])] - m[at(bx[1], bx[2], bx[5])] - m[at(bx[1], bx[3], bx[4])]
    + m[at(bx[0], bx[2], bx[5])] + m[at(bx[0], bx[3], bx[4])] + m[at(bx[1], bx[2], bx[4])] - m[at(bx[0], bx[2], bx[4])]
  const gain = (bx: number[]) => { const w = vol(bx, M[0]); if (w <= 0) return 0; const x = vol(bx, M[1]), y = vol(bx, M[2]), z = vol(bx, M[3]); return (x * x + y * y + z * z) / w }
  const variance = (bx: number[]) => (vol(bx, M[0]) > 0 ? vol(bx, M[4]) - gain(bx) : 0)
  const boxes = [[0, BINS, 0, BINS, 0, BINS]], vars = [variance(boxes[0])]
  while (boxes.length < k) {
    let bi = 0
    for (let b = 1; b < boxes.length; b++) if (vars[b] > vars[bi]) bi = b
    if (vars[bi] <= 0) break
    const bx = boxes[bi]
    let best = -Infinity, cut = null
    for (let ax = 0; ax < 3; ax++) {
      for (let p = bx[ax * 2] + 1; p < bx[ax * 2 + 1]; p++) {
        const A = bx.slice(), B = bx.slice()
        A[ax * 2 + 1] = p; B[ax * 2] = p
        if (vol(A, M[0]) <= 0 || vol(B, M[0]) <= 0) continue
        const g = gain(A) + gain(B)
        if (g > best) { best = g; cut = [A, B] }
      }
    }
    if (!cut) { vars[bi] = 0; continue }
    boxes[bi] = cut[0]; vars[bi] = variance(cut[0])
    boxes.push(cut[1]); vars.push(variance(cut[1]))
  }
  const assign = new Int32Array(nu)
  for (let i = 0; i < nu; i++) {
    const o = bin[i], r = Math.floor(o / (S1 * S1)), g = Math.floor(o / S1) % S1, b = o % S1
    for (let q = 0; q < boxes.length; q++) {
      const bx = boxes[q]
      if (r > bx[0] && r <= bx[1] && g > bx[2] && g <= bx[3] && b > bx[4] && b <= bx[5]) { assign[i] = q; break }
    }
  }
  return { assign, k: boxes.length }
}

/**
 * buildPalette(cells, { colors, palette, exact, kernelRms })
 * -> Indexed { w, h, index, palette (OKLab), rgb (flat RGB8, the rendered bytes), warnings }.
 * Transparent cells get -1. `palette`: imported RGB entries, nearest-entry snap (rendered byte-exact).
 * `exact` (class 'exact', or ≥ 95% of cells `pure`; colors 'auto'; ≤ 256 unique colors, else Wu as
 * usual, warned): palette = the unique cell colors. Every entry's RGB8 is the cell's exact source RGB
 * when it is pure (`cells.rgb`), else its OKLab rounded once. Watermark-masked cells
 * (`cells.masked`) do not shape the palette; they snap to the nearest entry.
 * `kernelRms`: the cell-deconvolution kernel residual of a smooth-upscale grid (null otherwise); below
 * SPLIT_RMS_MAX the near-pair merge is gated (D48), so close true colours of clean upscales survive.
 */
export function buildPalette(cells: Cells, { colors = 'auto', palette, exact = false, kernelRms = null, areas = 'all' }: { colors?: 'auto' | number; palette?: Numbers | null; exact?: boolean; kernelRms?: number | null; areas?: 'all' | 'large' | 'none' } = {}) {
  const { w, h, lab, alpha } = cells, n = w * h, masked = cells.masked, exactRgb = cells.rgb
  const index = new Int16Array(n).fill(-1), warnings: string[] = []
  const snap = (pal: Numbers, keys: number[]) => {
    const k = pal.length / 3
    const P = toe(pal), rgb = new Uint8Array(k * 3)
    for (let q = 0; q < k; q++) { rgb[q * 3] = keys[q] >> 16; rgb[q * 3 + 1] = (keys[q] >> 8) & 255; rgb[q * 3 + 2] = keys[q] & 255 }
    for (let c = 0; c < n; c++) if (alpha[c] && index[c] < 0) index[c] = k ? nearest(P, k, toeL(lab[c * 3]), lab[c * 3 + 1], lab[c * 3 + 2]) : -1
    return { w, h, index, palette: Float32Array.from(pal), rgb, warnings }
  }
  if (palette) {
    const k = palette.length / 3, pl = new Float64Array(k * 3), keys = []
    for (let q = 0; q < k; q++) { srgbToOklab(palette[q * 3], palette[q * 3 + 1], palette[q * 3 + 2], pl, q * 3); keys.push((palette[q * 3] << 16) | (palette[q * 3 + 1] << 8) | palette[q * 3 + 2]) }
    return snap(pl, keys)
  }
  // dedupe by RGB8 (first occurrence is the representative) with counts
  const keyOf = new Map(), cellU = new Int32Array(n).fill(-1), rgb = new Float64Array(3)
  const Ulist: number[] = [], wlist: number[] = [], klist: number[] = []
  for (let c = 0; c < n; c++) {
    if (!alpha[c] || (masked && masked[c])) continue
    let key = exactRgb ? exactRgb[c] : -1
    if (key < 0) { oklabToSrgb(lab[c * 3], lab[c * 3 + 1], lab[c * 3 + 2], rgb, 0); key = (rgb[0] << 16) | (rgb[1] << 8) | rgb[2] }
    let u = keyOf.get(key)
    if (u === undefined) { u = wlist.length; keyOf.set(key, u); Ulist.push(lab[c * 3], lab[c * 3 + 1], lab[c * 3 + 2]); wlist.push(0); klist.push(key) }
    wlist[u]++; cellU[c] = u
  }
  const nu = wlist.length
  // a clean grid (≥ 95% of palette cells pure, ≤ 256 colors) is treated like class 'exact'
  let shaping = 0, pureCells = 0
  for (let c = 0; c < n; c++) if (cellU[c] >= 0) { shaping++; if (cells.pure && cells.pure[c]) pureCells++ }
  if (shaping && pureCells >= 0.95 * shaping) exact = true
  if (exact && colors === 'auto') {
    if (nu <= 256) { // larger palettes would overflow Int16 indices and K x K tables
      for (let c = 0; c < n; c++) index[c] = cellU[c]
      return snap(Ulist, klist)
    }
    warnings.push(`exact art quantized: ${nu} unique colors > 256`)
  }
  if (nu === 0) return snap([], [])
  const U = toe(Ulist), wt = Float64Array.from(wlist)
  const maxK = colors === 'auto' ? Infinity : Math.max(1, colors | 0)
  if (colors !== 'auto' && maxK > K_MAX && nu > K_MAX) warnings.push(`palette capped at ${K_MAX} colors (requested ${maxK})`)

  // Wu init -> weighted Lloyd (empty clusters dropped, ties to the lowest index)
  let { assign, k } = wu(U, wt, nu, Math.min(K_MAX, nu)), C: Float64Array = null!, N: Float64Array = null!
  const centroids = () => {
    const S = new Float64Array(k * 3), Mw = new Float64Array(k)
    for (let i = 0; i < nu; i++) {
      const a = assign[i], wi = wt[i]
      Mw[a] += wi; S[a * 3] += wi * U[i * 3]; S[a * 3 + 1] += wi * U[i * 3 + 1]; S[a * 3 + 2] += wi * U[i * 3 + 2]
    }
    const remap = new Int32Array(k).fill(-1)
    let j = 0
    for (let q = 0; q < k; q++) if (Mw[q] > 0) remap[q] = j++
    C = new Float64Array(j * 3); N = new Float64Array(j)
    for (let q = 0; q < k; q++) {
      const r = remap[q]
      if (r < 0) continue
      N[r] = Mw[q]; C[r * 3] = S[q * 3] / Mw[q]; C[r * 3 + 1] = S[q * 3 + 1] / Mw[q]; C[r * 3 + 2] = S[q * 3 + 2] / Mw[q]
    }
    for (let i = 0; i < nu; i++) assign[i] = remap[assign[i]]
    k = j
  }
  centroids()
  for (let it = 0; it < MAX_LLOYD; it++) {
    // Elkan's bound: a point strictly closer to its center than half that center's nearest-center
    // distance cannot change assignment, so skipping the scan is exact
    const half = new Float64Array(k).fill(Infinity)
    for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) {
      if (i === j) continue
      const dL = C[i * 3] - C[j * 3], da = C[i * 3 + 1] - C[j * 3 + 1], db = C[i * 3 + 2] - C[j * 3 + 2]
      half[i] = Math.min(half[i], (dL * dL + da * da + db * db) / 4)
    }
    let changed = 0
    for (let i = 0; i < nu; i++) {
      const c = assign[i], dL = U[i * 3] - C[c * 3], da = U[i * 3 + 1] - C[c * 3 + 1], db = U[i * 3 + 2] - C[c * 3 + 2]
      if (dL * dL + da * da + db * db < half[c]) continue
      const a = nearest(C, k, U[i * 3], U[i * 3 + 1], U[i * 3 + 2])
      if (a !== assign[i]) { assign[i] = a; changed++ }
    }
    if (!changed) break
    centroids()
  }

  // Ward merging: pairs closer than TAU_MERGE (never touching protected clusters), then down to maxK
  const alive = new Uint8Array(k).fill(1), parent = Int32Array.from({ length: k }, (_, q) => q)
  const d2 = (i: number, j: number) => { const dL = C[i * 3] - C[j * 3], da = C[i * 3 + 1] - C[j * 3 + 1], db = C[i * 3 + 2] - C[j * 3 + 2]; return dL * dL + da * da + db * db }
  let live = k
  const split = kernelRms !== null && kernelRms < SPLIT_RMS_MAX ? splitGate(cells, cellU, assign, U, wt, C, N, nu, k) : null
  while (live > 1) {
    const prot = new Uint8Array(k)
    for (let i = 0; i < k; i++) {
      if (!alive[i]) continue
      let nn = Infinity
      for (let j = 0; j < k; j++) if (j !== i && alive[j]) nn = Math.min(nn, d2(i, j))
      prot[i] = nn > TAU_PROTECT * TAU_PROTECT ? 1 : 0
    }
    const pick = (needClose: boolean, allowProt: boolean) => {
      let bi = -1, bj = -1, bc = Infinity
      for (let i = 0; i < k; i++) {
        if (!alive[i] || (!allowProt && prot[i])) continue
        for (let j = i + 1; j < k; j++) {
          if (!alive[j] || (!allowProt && prot[j])) continue
          const dd = d2(i, j)
          if (needClose && dd >= TAU_MERGE * TAU_MERGE) continue
          if (needClose && split && !split.mergeable(i, j, dd)) continue
          const cost = allowProt ? dd : (N[i] * N[j]) / (N[i] + N[j]) * dd // user cap over protection: plain distance spares far glints longest
          if (cost < bc) { bc = cost; bi = i; bj = j }
        }
      }
      return bi < 0 ? null : [bi, bj]
    }
    const pair = pick(true, false) || (live > maxK ? pick(false, false) || pick(false, true) : null)
    if (!pair) break
    const [i, j] = pair, s = N[i] + N[j]
    if (split) split.fold(i, j) // before the centroid update: verdicts are cleared, members and edges moved
    for (let a = 0; a < 3; a++) C[i * 3 + a] = (N[i] * C[i * 3 + a] + N[j] * C[j * 3 + a]) / s
    N[i] = s; alive[j] = 0; parent[j] = i; live--
  }
  const root = (q: number) => { while (parent[q] !== q) q = parent[q]; return q }
  // final clusters in order of first alive index
  const slot = new Int32Array(k).fill(-1), uCluster = new Int32Array(nu)
  let K = 0
  for (let q = 0; q < k; q++) if (alive[q]) slot[q] = K++
  for (let i = 0; i < nu; i++) uCluster[i] = slot[root(assign[i])]
  // D116: give back separately drawn areas that merging joined, where the picture has room for more colours
  let splitK = areas === 'none' ? null : splitAreas(areas === 'large' ? 3 * AREA_MIN : AREA_MIN, cells, cellU, uCluster, Ulist, wt, K, Math.min(colors === 'auto' ? Math.min(AREA_MAX, Math.floor(COVERAGE_BUDGET / n)) : K_MAX, maxK, Math.floor(shaping / AREA_CELLS)))
  K = splitK ?? K
  // D127: white highlights joined to a tinted light (cream fur, pink icing) get an entry of their own
  if (colors === 'auto' && K < AREA_MAX) {
    const white = (key: number) => Math.min(key >> 16, (key >> 8) & 255, key & 255) >= WHITE_MIN
    const L = new Float64Array(K), N = new Float64Array(K), Q = new Float64Array(K * 3)
    let lost = 0
    for (let i = 0; i < nu; i++) { const q = uCluster[i]; N[q] += wt[i]; L[q] += white(klist[i]) ? wt[i] : 0; for (let a = 0; a < 3; a++) Q[q * 3 + a] += wt[i] * Ulist[i * 3 + a] }
    const tinted = (q: number) => Math.sqrt(Q[q * 3 + 1] ** 2 + Q[q * 3 + 2] ** 2) >= WHITE_TINT * N[q]
    for (let q = 0; q < K; q++) if (tinted(q)) lost += L[q]
    if (lost >= WHITE_CELLS) {
      // the whites, and every colour nearer to plain white than to its tinted entry
      const far = (i: number, q: number) => (Ulist[i * 3] - Q[q * 3] / N[q]) ** 2 + (Ulist[i * 3 + 1] - Q[q * 3 + 1] / N[q]) ** 2 + (Ulist[i * 3 + 2] - Q[q * 3 + 2] / N[q]) ** 2
      for (let i = 0; i < nu; i++) {
        const q = uCluster[i], d = (Ulist[i * 3] - 1) ** 2 + Ulist[i * 3 + 1] ** 2 + Ulist[i * 3 + 2] ** 2
        if (tinted(q) && (white(klist[i]) || d < far(i, q))) uCluster[i] = K
      }
      splitK = ++K
    }
  }
  // entry = medoid (member nearest the cluster's centroid)
  const M = new Float64Array(K * 3), W = new Float64Array(K), bestD = new Float64Array(K).fill(Infinity), med = new Int32Array(K)
  if (splitK === null) {
    for (let q = 0; q < k; q++) if (alive[q]) M.set(C.subarray(q * 3, q * 3 + 3), slot[q] * 3)
  } else {
    for (let i = 0; i < nu; i++) { const s = uCluster[i]; W[s] += wt[i]; for (let a = 0; a < 3; a++) M[s * 3 + a] += wt[i] * U[i * 3 + a] }
    for (let s = 0; s < K; s++) for (let a = 0; a < 3; a++) M[s * 3 + a] /= W[s]
  }
  for (let i = 0; i < nu; i++) {
    const s = uCluster[i], dL = U[i * 3] - M[s * 3], da = U[i * 3 + 1] - M[s * 3 + 1], db = U[i * 3 + 2] - M[s * 3 + 2]
    const dd = dL * dL + da * da + db * db
    if (dd < bestD[s]) { bestD[s] = dd; med[s] = i }
  }
  const pal = new Float32Array(K * 3), keys = []
  for (let s = 0; s < K; s++) { keys.push(klist[med[s]]); for (let a = 0; a < 3; a++) pal[s * 3 + a] = Ulist[med[s] * 3 + a] }
  for (let c = 0; c < n; c++) if (cellU[c] >= 0) index[c] = uCluster[cellU[c]]
  return snap(pal, keys) // masked opaque cells (index still -1) snap to the nearest entry
}

/**
 * D48 gate state over the Lloyd clusters (indices < k): member unique colours per cluster, 4-neighbour
 * edge counts between clusters on the cell grid, and a verdict cache cleared for both clusters of a merge.
 * mergeable(i, j, dd) reads the live centroids C and weights N (cells per cluster) of buildPalette.
 */
function splitGate(cells: Cells, cellU: Int32Array, assign: Int32Array, U: Float64Array, wt: Float64Array, C: Float64Array, N: Float64Array, nu: number, k: number) {
  const { w, h } = cells, E = new Float64Array(k * k), verdict = new Int8Array(k * k).fill(-1)
  const mem = Array.from({ length: k }, (): number[] => [])
  for (let u = 0; u < nu; u++) mem[assign[u]].push(u)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = cellU[y * w + x]
    if (u < 0) continue
    const a = assign[u]
    for (const v of [x + 1 < w ? cellU[y * w + x + 1] : -1, y + 1 < h ? cellU[(y + 1) * w + x] : -1]) {
      if (v < 0 || assign[v] === a) continue
      E[a * k + assign[v]]++; E[assign[v] * k + a]++
    }
  }
  const midShare = (i: number, j: number) => {
    const ax = C[j * 3] - C[i * 3], ay = C[j * 3 + 1] - C[i * 3 + 1], az = C[j * 3 + 2] - C[i * 3 + 2], L2 = ax * ax + ay * ay + az * az
    let mid = 0, tot = 0
    for (const list of [mem[i], mem[j]]) for (const u of list) {
      const t = ((U[u * 3] - C[i * 3]) * ax + (U[u * 3 + 1] - C[i * 3 + 1]) * ay + (U[u * 3 + 2] - C[i * 3 + 2]) * az) / L2
      tot += wt[u]
      if (t > MID_BAND && t < 1 - MID_BAND) mid += wt[u]
    }
    return mid / tot
  }
  return {
    mergeable(i: number, j: number, dd: number) {
      if (dd < TAU_FLOOR * TAU_FLOOR) return true
      const key = i * k + j
      if (verdict[key] < 0) {
        const sliver = dd < TAU_DUP * TAU_DUP && E[key] > 0 && Math.min(N[i], N[j]) < SPLIT_MIN_CELLS
        verdict[key] = sliver || midShare(i, j) >= MID_SHARE ? 1 : 0
      }
      return verdict[key] === 1
    },
    fold(i: number, j: number) { // j merges into i
      for (const u of mem[j]) mem[i].push(u)
      mem[j] = []
      for (let x = 0; x < k; x++) {
        if (x !== i && x !== j) { E[i * k + x] += E[j * k + x]; E[x * k + i] = E[i * k + x] }
        verdict[i * k + x] = verdict[x * k + i] = verdict[j * k + x] = verdict[x * k + j] = -1
      }
    },
  }
}

/**
 * D116: splitAreas(...) returns the new palette size, or null when it makes no split.
 * Merging compares colours only, so a chain of close shades can join areas that
 * were drawn apart: dark rock, roof and night sky, or grey stone and tan skin. This puts them back, judged by
 * where the colours lie in the picture. `label` (unique colour -> cluster, changed in place) and K are the merged
 * clusters; distances are OKLab with the a and b differences times AREA_HUE. The toe used for merging squeezes
 * dark shades together, so a roof, a cliff and the night sky would never come apart: below AREA_DARK, where its
 * slope falls under 1, lightness stays plain. Under AREA_BLACK (about level 6 of 255) all is one black: OKLab puts
 * level 2 at 0.08, a step no one can see (D133).
 *  - Every cluster is cut in two at its mean along lightness, a and b, each refined by one 2-means step.
 *  - A cut counts when both sides hold AREA_MIN cells, their centres lie AREA_TAU apart, and neighbouring cells
 *    fall on the same side clearly more often than chance (Cohen's kappa >= AREA_KAPPA), which rejects scattered
 *    noise. Structured texture can still pass.
 *  - The border must also show a step: across it the colour changes by AREA_STEP of the distance between the
 *    centres on average. A gradient has no such border, and cutting it would only add bands and speckle.
 *  - Every cluster is also cut by local colour, the mean over its cells within AREA_NEAR (D123). Speckle cancels
 *    out there, so a smooth tan belly shows beside glittering gold of nearly the same colour. The tests stay the
 *    same and use the cells' own colours; the two centres then become palette entries.
 *  - The best cut goes first: squared centre distance x the square root of the Ward weight x kappa^2. The root
 *    lets a small, clearly different material win over one more step of a large texture.
 *  - After the last cut every colour settles on its nearest centre (at most AREA_SETTLE k-means rounds).
 * Auto may end above K_MAX, up to AREA_MAX, on large pictures with many drawn colours (D122, D125).
 * Such a picture is no limited-palette art, so when no drawn border is left its smooth skies, beams and glows are cut
 * into finer shades too (SHADE_*): the border step no longer counts, coherence must be higher (D125).
 * At or below SHADE_FROM colours only clusters darker than AREA_DARK get such shades, because the merge above squeezed
 * exactly those together: a warm cliff against a night sky (D130).
 * Grain is not averaged out in cells of few source pixels, so there a part needs three times AREA_MIN cells (D137).
 * With fewer than AREA_CELLS cells per colour, `max` <= K and nothing changes: small sprites keep their palette.
 */
function splitAreas(areaMin: number, { w, h }: Cells, cellU: Int32Array, label: Int32Array, plain: number[], wt: Float64Array, K: number, max: number) {
  if (K >= max) return null
  const nu = wt.length, before = K
  const U = Float64Array.from(plain, (v, i) => {
    const L = plain[i - (i % 3)]
    if (L < AREA_BLACK) return i % 3 ? 0 : AREA_BLACK
    if (i % 3) return v * AREA_HUE
    return L >= AREA_DARK ? toeL(L) - toeL(AREA_DARK) + AREA_DARK : L
  })
  const colors = Array.from({ length: K }, (): number[] => [])
  const cells = Array.from({ length: K }, (): number[] => [])
  for (let i = 0; i < nu; i++) colors[label[i]].push(i)
  for (let p = 0; p < cellU.length; p++) if (cellU[p] >= 0) cells[label[cellU[p]]].push(p)
  const pos = new Int32Array(cellU.length).fill(-1)
  const longest = cells.reduce((n, at) => Math.max(n, at.length), 0)
  const own = new Float64Array(longest * 3), local = new Float64Array(longest * 3)
  const rightOf = new Int32Array(longest), below = new Int32Array(longest)
  const s = new Int8Array(longest), C = new Float64Array(6), n = [0, 0]
  /** Best cut of cluster q, with side 0 | 1 in its unique-colour order. */
  let smooth = false, darkOnly = false
  const cut = (q: number) => {
    const least = smooth ? SHADE_MIN : areaMin, tau = smooth ? (darkOnly ? DARK_TAU : SHADE_TAU) : AREA_TAU
    const ids = colors[q], at = cells[q]
    const N = at.length
    if (N < 2 * least || ids.length < 2) return null
    if (smooth && darkOnly) { let L = 0; for (const p of at) L += U[cellU[p] * 3] / N; if (L >= AREA_DARK) return null }
    let best: { gain: number; side: Int8Array } | null = null
    for (let i = 0; i < N; i++) {
      const p = at[i], j = cellU[p] * 3
      pos[p] = i
      own[i * 3] = U[j]; own[i * 3 + 1] = U[j + 1]; own[i * 3 + 2] = U[j + 2]
    }
    for (let i = 0; i < N; i++) {
      const p = at[i]
      const x = p % w, y = (p - x) / w
      rightOf[i] = x + 1 < w ? pos[p + 1] : -1
      below[i] = p + w < cellU.length ? pos[p + w] : -1
      const left = Math.max(0, x - AREA_NEAR), right = Math.min(w - 1, x + AREA_NEAR)
      const bottom = Math.min(h - 1, y + AREA_NEAR)
      let n = 0, L = 0, a = 0, b = 0
      for (let j = Math.max(0, y - AREA_NEAR); j <= bottom; j++) for (let k = left; k <= right; k++) {
        const v = pos[j * w + k]
        if (v >= 0) { n++; L += own[v * 3]; a += own[v * 3 + 1]; b += own[v * 3 + 2] }
      }
      local[i * 3] = L / n; local[i * 3 + 1] = a / n; local[i * 3 + 2] = b / n
    }
    const centres = (V: Float64Array) => {
      C.fill(0); n[0] = n[1] = 0
      for (let i = 0, v = 0; i < N; i++, v += 3) {
        const side = s[i], c = side * 3
        n[side]++
        C[c] += V[v]; C[c + 1] += V[v + 1]; C[c + 2] += V[v + 2]
      }
      for (let a = 0; a < 6; a++) C[a] /= n[a < 3 ? 0 : 1]
      return n[0] >= least && n[1] >= least
    }
    for (const V of [own, local]) for (let axis = 0; axis < 3; axis++) {
      let mean = 0
      for (let i = 0; i < N; i++) mean += V[i * 3 + axis] / N
      for (let i = 0; i < N; i++) s[i] = V[i * 3 + axis] > mean ? 1 : 0
      if (!centres(V)) continue
      for (let i = 0; i < N; i++) s[i] = nearest(C, 2, V[i * 3], V[i * 3 + 1], V[i * 3 + 2])
      if (!centres(own)) continue
      const dd = dist2(C, 0, C, 3)
      if (dd < tau * tau) continue
      let same = 0, pairs = 0, ones = 0, step = 0
      const pair = (i: number, j: number) => {
        if (j < 0) return
        pairs++; ones += s[i] + s[j]
        if (s[i] === s[j]) { same++; return }
        if (smooth) return
        const sign = s[j] - s[i] // the colour step across the border, along the line between the centres
        for (let a = 0; a < 3; a++) step += sign * (own[j * 3 + a] - own[i * 3 + a]) * (C[3 + a] - C[a])
      }
      for (let i = 0; i < N; i++) {
        pair(i, rightOf[i])
        pair(i, below[i])
      }
      const share = ones / (2 * pairs), chance = share * share + (1 - share) * (1 - share)
      const kappa = pairs && chance < 1 ? (same / pairs - chance) / (1 - chance) : 0
      if (kappa < (smooth ? SHADE_KAPPA : AREA_KAPPA) || (!smooth && step < AREA_STEP * dd * (pairs - same))) continue
      const gain = Math.sqrt((n[0] * n[1]) / N) * dd * kappa * kappa
      if (best && gain <= best.gain) continue
      const side = new Int8Array(ids.length), k = [0, 0] // colours go to the nearer centre, wherever they lie
      for (let j = 0; j < ids.length; j++) {
        const i = ids[j]
        k[side[j] = nearest(C, 2, U[i * 3], U[i * 3 + 1], U[i * 3 + 2])] += wt[i]
      }
      if (k[0] >= least && k[1] >= least) best = { gain, side }
    }
    for (const p of at) pos[p] = -1
    return best
  }
  let cuts = Array.from({ length: K }, (_, q) => cut(q))
  while (K < max) {
    let b = -1
    for (let q = 0; q < K; q++) if (cuts[q] && (b < 0 || cuts[q]!.gain > cuts[b]!.gain)) b = q
    if (b < 0) { if (smooth && !(darkOnly && K > SHADE_FROM)) break; smooth = true; darkOnly = K <= SHADE_FROM; cuts = Array.from({ length: K }, (_, q) => cut(q)); continue }
    const { side } = cuts[b]!
    const ids = colors[b], at = cells[b]
    colors[b] = []; colors[K] = []; cells[b] = []; cells[K] = []
    for (let j = 0; j < ids.length; j++) {
      const i = ids[j], q = side[j] ? K : b
      label[i] = q
      colors[q].push(i)
    }
    for (const p of at) cells[label[cellU[p]]].push(p)
    if (K + 1 < max) { cuts[b] = cut(b); cuts[K] = cut(K) }
    K++
  }
  if (K === before) return null
  for (let it = 0; it < AREA_SETTLE; it++) {
    const C = new Float64Array(K * 3), W = new Float64Array(K)
    for (let i = 0; i < nu; i++) { const q = label[i]; W[q] += wt[i]; for (let a = 0; a < 3; a++) C[q * 3 + a] += wt[i] * U[i * 3 + a] }
    for (let q = 0; q < K; q++) for (let a = 0; a < 3; a++) C[q * 3 + a] = W[q] ? C[q * 3 + a] / W[q] : 9 // 9: out of reach
    let changed = 0
    for (let i = 0; i < nu; i++) { const q = nearest(C, K, U[i * 3], U[i * 3 + 1], U[i * 3 + 2]); if (q !== label[i]) { label[i] = q; changed++ } }
    if (!changed) break
  }
  const slot = new Int32Array(K).fill(-1)
  let used = 0
  for (let i = 0; i < nu; i++) { if (slot[label[i]] < 0) slot[label[i]] = used++; label[i] = slot[label[i]] }
  return used
}

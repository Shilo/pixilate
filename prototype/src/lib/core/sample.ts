import type { Image, Grid, Axis } from './types.ts'
import { warpCut } from './grid.ts'
// Step 5a: sample one color per grid cell from its inset interior (contract: algorithm-design.md).
import { srgbToOklab, toeL } from './color.ts'

const TAU2 = 0.04 * 0.04 // leader-clustering radius, squared ΔEOK (L toe-corrected)

/** Pixel range [lo, hi) of the cell [c0, c1) whose pixel centres fall inside its inset interior. */
function inset(c0: number, c1: number, len: number, out: Int32Array, i: number) {
  const s = c1 - c0, ins = Math.max(0, Math.min(0.25 * s, (s - 1) / 2))
  // centre j + 0.5 in [c0 + inset, c1 - inset)
  let a = Math.max(0, Math.ceil(c0 + ins - 0.5)), b = Math.min(len, Math.ceil(c1 - ins - 0.5))
  if (b <= a) { a = Math.min(len - 1, Math.max(0, Math.floor((c0 + c1) / 2))); b = a + 1 }
  out[2 * i] = a; out[2 * i + 1] = b
}

/** Per-axis inset ranges, [lo, hi) pairs per cell. */
function insetRanges(axis: Axis, len: number) {
  const r = new Int32Array(2 * axis.count)
  for (let i = 0; i < axis.count; i++) inset(axis.cuts[i], axis.cuts[i + 1], len, r, i)
  return r
}

/**
 * Inset ranges per cell, [x0, x1, y0, y1] in pixels. Separable lattices repeat the axis ranges; a warped
 * lattice (D98) takes cell (i, j)'s x cuts at its row centre and y cuts at its column centre (two
 * fixed-point rounds from the global cuts).
 */
export function cellRanges(grid: Grid, W: number, H: number) {
  const w = grid.x.count, h = grid.y.count, out = new Int32Array(4 * w * h), wp = grid.warp
  if (!wp) {
    const X = insetRanges(grid.x, W), Y = insetRanges(grid.y, H)
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const o = 4 * (j * w + i); out[o] = X[2 * i]; out[o + 1] = X[2 * i + 1]; out[o + 2] = Y[2 * j]; out[o + 3] = Y[2 * j + 1] }
    return out
  }
  const t = new Int32Array(2)
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    let x0 = grid.x.cuts[i], x1 = grid.x.cuts[i + 1], y0 = grid.y.cuts[j], y1 = grid.y.cuts[j + 1]
    for (let r = 0; r < 2; r++) {
      const xc = (x0 + x1) / 2, yc = (y0 + y1) / 2
      x0 = warpCut(wp.x, i, yc); x1 = warpCut(wp.x, i + 1, yc); y0 = warpCut(wp.y, j, xc); y1 = warpCut(wp.y, j + 1, xc)
    }
    const o = 4 * (j * w + i)
    inset(x0, x1, W, t, 0); out[o] = t[0]; out[o + 1] = t[1]
    inset(y0, y1, H, t, 0); out[o + 2] = t[0]; out[o + 3] = t[1]
  }
  return out
}

/** Visit order for a cw x ch interior: by squared distance to its centre, raster order on ties. */
function centreOut(cw: number, ch: number) {
  const ids = Array.from({ length: cw * ch }, (_, i) => i)
  const d = (i: number) => { const x = 2 * (i % cw) + 1 - cw, y = 2 * Math.floor(i / cw) + 1 - ch; return x * x + y * y }
  return Int32Array.from(ids.sort((i, j) => d(i) - d(j) || i - j))
}

/**
 * sampleCells(img, grid, { mask }) -> Cells (+ `masked`: 1 where most interior pixels are
 * masked, e.g. a watermark; `pure`: 1 where every inset pixel is the same RGB, or all transparent —
 * exact evidence that cleanup must not override; `rgb`: that exact 0xRRGGBB for opaque pure cells,
 * else -1, so exact palettes stay byte-exact).
 * Distances use toe-corrected L (color.js toeL); output colors keep true OKLab.
 * Per cell: opaque inset pixels, visited centre-out -> leader clusters (nearest leader, ties
 * lowest) -> heaviest cluster -> mean after dropping its top/bottom 20% by L (D18: averages
 * texture/noise out of the cell colour; the leader radius already excludes neighbour colours).
 */
export function sampleCells(img: Image, grid: Grid, { mask = null }: { mask?: Uint8Array | null } = {}) {
  const W = img.width, d = img.data
  const w = grid.x.count, h = grid.y.count, n = w * h, B = cellRanges(grid, W, img.height)
  const lab = new Float32Array(n * 3), alpha = new Uint8Array(n), dominance = new Float32Array(n), masked = new Uint8Array(n), pure = new Uint8Array(n)
  const rgbOf = new Int32Array(n).fill(-1)
  let maxPx = 1
  for (let c = 0; c < n; c++) maxPx = Math.max(maxPx, (B[4 * c + 1] - B[4 * c]) * (B[4 * c + 3] - B[4 * c + 2]))
  const px = new Float64Array(maxPx * 3), trueL = new Float64Array(maxPx), label = new Int32Array(maxPx), lead = new Int32Array(maxPx), count = new Int32Array(maxPx)
  const order = new Int32Array(maxPx), t = new Float64Array(3), orders = new Map()
  let tl = 0

  for (let cy = 0; cy < h; cy++) {
    for (let cx = 0; cx < w; cx++) {
      const c = cy * w + cx, x0 = B[4 * c], y0 = B[4 * c + 2], cw = B[4 * c + 1] - x0, ch = B[4 * c + 3] - y0
      const key = cw * 65536 + ch
      let visit = orders.get(key)
      if (!visit) orders.set(key, (visit = centreOut(cw, ch)))
      let m = 0, nMasked = 0, prev = -1, first = -1, same = 1
      for (const v of visit) {
        const q = (y0 + Math.floor(v / cw)) * W + x0 + (v % cw), p = q * 4
        if (mask && mask[q]) nMasked++
        if (d[p + 3] < 128) continue
        const rgb = (d[p] << 16) | (d[p + 1] << 8) | d[p + 2]
        if (first < 0) first = rgb
        else if (rgb !== first) same = 0
        if (rgb !== prev) { srgbToOklab(d[p], d[p + 1], d[p + 2], t, 0); tl = toeL(t[0]); prev = rgb }
        trueL[m] = t[0]; px[m * 3] = tl; px[m * 3 + 1] = t[1]; px[m * 3 + 2] = t[2]
        m++
      }
      const total = cw * ch
      if (nMasked * 2 > total) masked[c] = 1
      if (m === 0 || m * 2 < total) { dominance[c] = 1; pure[c] = m === 0 ? 1 : 0; continue } // transparent cell
      alpha[c] = 255
      pure[c] = same && m === total ? 1 : 0
      // Identical opaque input pixels form one cluster with full dominance.
      if (pure[c]) { dominance[c] = 1; rgbOf[c] = first; lab[c * 3] = trueL[0]; lab[c * 3 + 1] = px[1]; lab[c * 3 + 2] = px[2]; continue }
      // leader clustering in visit order
      let k = 0
      for (let i = 0; i < m; i++) {
        let best = -1, bd = TAU2
        for (let q = 0; q < k; q++) {
          const o = lead[q] * 3, dL = px[i * 3] - px[o], da = px[i * 3 + 1] - px[o + 1], db = px[i * 3 + 2] - px[o + 2]
          const dd = dL * dL + da * da + db * db
          if (dd < bd) { bd = dd; best = q }
        }
        if (best < 0) { best = k; lead[k] = i; count[k++] = 0 }
        label[i] = best; count[best]++
      }
      let win = 0
      for (let q = 1; q < k; q++) if (count[q] > count[win]) win = q
      dominance[c] = count[win] / m
      let mL = 0, ma = 0, mb = 0, cnt = 0
      for (let i = 0; i < m; i++) if (label[i] === win) order[cnt++] = i
      // by (toe L, index): a total order, so insertion sort (small cells) and the library sort agree
      let sorted = order
      if (cnt > 64) sorted = order.slice(0, cnt).sort((i, j) => px[i * 3] - px[j * 3] || i - j)
      else for (let a = 1; a < cnt; a++) { // stable, and order holds ascending indices
        const v = order[a], L = px[v * 3]
        let j = a
        for (; j > 0 && px[order[j - 1] * 3] > L; j--) order[j] = order[j - 1]
        order[j] = v
      }
      const drop = Math.floor(cnt * 0.2), end = cnt - drop, nk = end - drop
      for (let a = drop; a < end; a++) { const i = sorted[a]; mL += trueL[i]; ma += px[i * 3 + 1]; mb += px[i * 3 + 2] }
      lab[c * 3] = mL / nk; lab[c * 3 + 1] = ma / nk; lab[c * 3 + 2] = mb / nk
    }
  }
  return { w, h, lab, alpha, dominance, masked, pure, rgb: rgbOf }
}

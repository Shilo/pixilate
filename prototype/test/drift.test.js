import { it, expect } from 'vitest'
import { detectGrid } from '../src/lib/core/grid.ts'
import { sampleCells, cellRanges } from '../src/lib/core/sample.ts'
import { convert, convertCandidates } from '../src/lib/core/pipeline.ts'
import { srgbToOklab } from '../src/lib/core/color.ts'
import { degrade, NO_GRID, noGrid, PRESETS } from './synth.js'
import { normalizeGT, proceduralSprites } from './fixtures.js'

// D98: a drifting AI-style lattice. N x M logical cells of size c whose cut phase slides across the other
// axis (x cuts shift by +-slip c from top to bottom, y cuts from left to right: a shear no single set of
// global cuts follows), 3 x 3 box-blurred edges (or, with blur 'jitter', a random mix of blurred and sharp per
// pixel) and small deterministic noise per cell; rects [x0, y0, x1, y1, colour] are drawn first. Truth: the logical cells.
function prng(seed) {
  let a = seed | 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const PALETTE = [[24, 20, 37], [190, 38, 51], [235, 137, 49], [247, 226, 107], [68, 137, 26], [49, 162, 242], [178, 220, 239], [255, 255, 255]]
function drifting(seed, { N = 40, M = 40, c = 11.3, slip = 0.45, margin = 0, blur = 'box', twoCell = false, block = twoCell ? 2 : 1, dots = 0, rects = [] } = {}) {
  const r = prng(seed), logical = new Int32Array(N * M).fill(-1)
  for (let j = margin; j < M - margin; j++) for (let i = margin; i < N - margin; i++) logical[j * N + i] = 0
  for (const [x0, y0, x1, y1, col] of rects) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) logical[y * N + x] = col
  for (let k = 0; k < 60; k++) { // random palette rectangles of 1-6 cells
    // block b > 1 (twoCell: b = 2): b, 2b or 3b cells on multiples of b (art drawn in b x b blocks)
    const b = block, w = b > 1 ? b * (1 + Math.floor(r() * 3)) : 1 + Math.floor(r() * 6), h = b > 1 ? b * (1 + Math.floor(r() * 3)) : 1 + Math.floor(r() * 6)
    const x0 = b > 1 ? b * Math.floor(r() * ((N - w) / b)) : margin + Math.floor(r() * (N - 2 * margin - w)), y0 = b > 1 ? b * Math.floor(r() * ((M - h) / b)) : margin + Math.floor(r() * (M - 2 * margin - h)), col = 1 + Math.floor(r() * (PALETTE.length - 1))
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) logical[y * N + x] = col
  }
  for (let k = 0; k < dots; k++) logical[Math.floor(r() * M) * N + Math.floor(r() * N)] = 1 + Math.floor(r() * (PALETTE.length - 1)) // single-cell details
  const W = Math.round(N * c), H = Math.round(M * c), raw = new Float64Array(W * H * 4), cellOf = new Int32Array(W * H)
  const cellNoise = Int8Array.from({ length: N * M }, () => Math.floor(r() * 7) - 3)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const sx = slip * c * ((2 * (y + 0.5)) / H - 1), sy = slip * c * ((2 * (x + 0.5)) / W - 1)
    const i = Math.min(N - 1, Math.max(0, Math.floor((x + 0.5 - sx) / c))), j = Math.min(M - 1, Math.max(0, Math.floor((y + 0.5 - sy) / c)))
    const k = logical[j * N + i], o = (y * W + x) * 4
    cellOf[y * W + x] = j * N + i
    if (k >= 0) { raw[o] = PALETTE[k][0]; raw[o + 1] = PALETTE[k][1]; raw[o + 2] = PALETTE[k][2]; raw[o + 3] = 255 }
  }
  const data = new Uint8ClampedArray(W * H * 4)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 4, acc = [0, 0, 0, 0]
    let n = 0
    for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) {
      const yy = Math.min(H - 1, Math.max(0, y + v)), xx = Math.min(W - 1, Math.max(0, x + u)), q = (yy * W + xx) * 4, a = raw[q + 3]
      for (let ch = 0; ch < 3; ch++) acc[ch] += raw[q + ch] * a
      acc[3] += a; n++
    }
    const a = acc[3] / n, noise = cellNoise[cellOf[y * W + x]]
    // blur 'jitter': each pixel mixes the box-blurred and the sharp colour by a random weight (soft, uneven edges)
    const w = blur === 'jitter' ? r() : 1, sharp = raw[o + 3] > 0
    data[o + 3] = a < 128 ? 0 : 255
    for (let ch = 0; ch < 3; ch++) data[o + ch] = acc[3] > 0 ? w * (acc[ch] / acc[3]) + (1 - w) * (sharp ? raw[o + ch] : acc[ch] / acc[3]) + noise : 0
  }
  return { img: { width: W, height: H, data }, logical, N, M }
}

/** Share of logical cells whose sampled colour is within 0.08 OKLab of the truth colour (opaque cells only). */
function match(cells, logical) {
  const t = new Float64Array(3)
  let ok = 0, n = 0
  for (let p = 0; p < logical.length; p++) {
    if (logical[p] < 0) continue
    n++
    if (!cells.alpha[p]) continue
    srgbToOklab(...PALETTE[logical[p]], t, 0)
    const dl = cells.lab[3 * p] - t[0], da = cells.lab[3 * p + 1] - t[1], db = cells.lab[3 * p + 2] - t[2]
    if (dl * dl + da * da + db * db < 0.08 * 0.08) ok++
  }
  return ok / n
}

it('D98: recovers a sheared AI lattice the global spectral gates miss, with band-local cuts', () => {
  for (const seed of [1, 2, 3]) {
    const { img, logical, N, M } = drifting(seed)
    const g = detectGrid(img)
    expect(g.class).toBe('grid')
    expect(g.evidence.some((e) => e.startsWith('drift: accepted'))).toBe(true)
    // D101: real cells hold no crisp edges of their own (per-cell inner edges well under DRIFT_INNER = 0.2)
    expect(Number(g.evidence.find((e) => e.startsWith('drift: accepted')).match(/inner edges ([\d.]+) </)[1])).toBeLessThan(0.1)
    expect(Math.abs(g.x.count - N)).toBeLessThanOrEqual(1)
    expect(Math.abs(g.y.count - M)).toBeLessThanOrEqual(1)
    expect(g.warp).toBeTruthy()
    // on the true count, band-local cuts sample the logical cells better than the same lattice without them
    expect([g.x.count, g.y.count]).toEqual([N, M])
    const warped = match(sampleCells(img, g), logical), flat = match(sampleCells(img, { ...g, warp: null }), logical)
    expect(warped).toBeGreaterThanOrEqual(0.95) // measured 0.958, 1.000, 0.986 (flat 0.934, 0.981, 0.954)
    expect(warped).toBeGreaterThan(flat)
  }
})

it('D98: drift detection is deterministic (identical cuts and band cuts on a repeat run)', () => {
  const { img } = drifting(4)
  const pack = (g) => JSON.stringify({ x: Array.from(g.x.cuts), y: Array.from(g.y.cuts), wx: g.warp.x.cuts.map((c) => Array.from(c)), wy: g.warp.y.cuts.map((c) => Array.from(c)), at: Array.from(g.warp.x.at) })
  expect(pack(detectGrid(img))).toBe(pack(detectGrid(img)))
})

it('D98: a warp whose bands all equal the global cuts samples exactly like the separable lattice', () => {
  const { img } = drifting(5)
  const g = detectGrid(img)
  const flat = { ...g, warp: { x: { at: g.warp.x.at, cuts: g.warp.x.cuts.map(() => g.x.cuts) }, y: { at: g.warp.y.at, cuts: g.warp.y.cuts.map(() => g.y.cuts) } } }
  expect(Array.from(cellRanges(flat, img.width, img.height))).toEqual(Array.from(cellRanges({ ...g, warp: null }, img.width, img.height)))
})

it('D112: an off-multiple request keeps the spectral reading', () => {
  const { img, N, M } = drifting(1)
  const g = detectGrid(img, { targetW: N - 1, targetH: M })
  expect(g.evidence.some((e) => e.includes('the spectral reading stays'))).toBe(true)
  expect(g.warp ?? null).toBe(null)
  expect(detectGrid(img, { targetW: N, targetH: M }).warp).toBeTruthy()
})

it('D112: a supported finer lattice prevents doubling a false drift octave on soft alpha', () => {
  const width = 40, height = 24, data = new Uint8ClampedArray(width * height * 4)
  const put = (x, y, ink) => data.set([...ink, 255], (y * width + x) * 4)
  const rule = [216, 186, 151], post = [255, 255, 227]
  for (const [y, gap] of [[4, 32], [20, 22]]) for (let x = 2; x < 38; x++) if (x !== gap) put(x, y, rule)
  for (const [x, gap] of [[6, 18], [33, 10]]) for (let y = 2; y < 22; y++) if (y !== gap) put(x, y, post)
  for (let i = 0; i < 6; i++) if (i !== 4) put(3 + i, 18 - i, rule)
  for (const [x, y] of [[6, 9], [7, 9], [30, 12]]) put(x, y, post)
  const { img, truth } = degrade(normalizeGT({ width, height, data }), PRESETS['bilinear-x8'], 109)
  expect(detectGrid(img).warp).toBeTruthy()
  const requested = detectGrid(img, { targetW: truth.cellsX, targetH: truth.cellsY })
  expect(requested.warp).toBeFalsy()
  expect(requested.evidence).toContain('drift: a finer second-difference lattice supports the requested count; the spectral reading stays')
})

it('D112: Trim reports the drift basis even when rendering falls back to spectral cuts', () => {
  // jittered edges: the pipeline keeps the drift fallback off smooth-upscale ramps, and a plain 3 x 3 box blur on
  // 11 px cells reads as one (ramp share 0.18; the real AI images measured <= 0.07). A strong shear (1.6 cells
  // across) widens the trimmed drift basis (its global cuts) to 31 x 31 cells around the 28 x 28 subject
  const { img, N, M } = drifting(6, { margin: 6, slip: 0.8, blur: 'jitter' })
  const a = convert(img, { targetW: N - 12, targetH: M - 12, trim: true }), b = convert(img, { targetW: N - 12, targetH: M - 12, trim: true })
  expect(a.report.grid.evidence.some((e) => e.includes('requested trimmed 28x28 is not a whole multiple'))).toBe(true)
  expect(a.report.grid.warp ?? null).toBe(null)
  expect([a.image.width, a.image.height]).toEqual([N - 12, M - 12])
  expect(Buffer.from(a.image.data).equals(Buffer.from(b.image.data))).toBe(true)
  const c = convert(img, { targetW: 31, targetH: 31, trim: true })
  expect(a.report.trim.cells).toEqual([31, 31])
  expect(a.report.trim.box).toEqual(c.report.trim.box)
  expect(c.report.route).toBe('grid')
  expect(c.report.grid.warp).toBeTruthy()
  expect([c.image.width, c.image.height]).toEqual([31, 31])
})

it('D98: few edges on a flat field are no lattice evidence (rejected below 2 edges per line)', () => {
  const W = 400, H = 400, data = new Uint8ClampedArray(W * H * 4)
  for (let p = 0; p < W * H; p++) data.set([200, 190, 180, 255], p * 4)
  for (const [x0, y0] of [[60, 80], [260, 300], [150, 200]]) for (let y = y0; y < y0 + 11; y++) for (let x = x0; x < x0 + 11; x++) data.set([30, 30, 60, 255], (y * W + x) * 4)
  const g = detectGrid({ width: W, height: H, data })
  expect(g.class).not.toBe('grid')
  expect(g.warp ?? null).toBe(null)
})

it('D98: art in 2 x 2 blocks keeps its 2-cell lattice; single-cell details halve it (anti-octave)', () => {
  const blocks = drifting(1, { N: 64, M: 40, blur: 'jitter', twoCell: true })
  const g0 = detectGrid(blocks.img)
  expect([g0.x.count, g0.y.count]).toEqual([32, 20])
  const dotted = drifting(1, { N: 64, M: 40, blur: 'jitter', twoCell: true, dots: 80 })
  const g = detectGrid(dotted.img)
  expect(g.evidence.some((e) => e.includes('(cell divided by 2)'))).toBe(true)
  expect([g.x.count, g.y.count]).toEqual([64, 40])
})

it('D101: art in 3 x 3 blocks with single-cell details divides the 3-cell lattice by 3 (sub-cell excess at 1/3)', () => {
  const g = detectGrid(drifting(1, { N: 63, M: 39, blur: 'jitter', block: 3, dots: 160 }).img)
  expect(g.evidence.some((e) => e.includes('(cell divided by 3)'))).toBe(true)
  expect([g.x.count, g.y.count]).toEqual([63, 39])
  expect(g.evidence.some((e) => /drift: accepted .*inner edges 0(\.0\d)? < 0\.2/.test(e))).toBe(true)
})

it('D98: a weak spectral lattice drift only confirms keeps its class and cuts (D107: Faithful at its own size)', () => {
  // slip 0.39: the spectral gates read the 40 x 40 lattice as weak; drift agrees on the count
  const { img } = drifting(1, { slip: 0.39, blur: 'jitter' })
  const g = detectGrid(img)
  expect(g.class).toBe('weak')
  expect([g.x.count, g.y.count]).toEqual([40, 40])
  expect(g.evidence.some((e) => e.startsWith('drift: agrees with the weak 40x40 lattice'))).toBe(true)
  expect(g.warp ?? null).toBe(null)
  expect(detectGrid(img, { noDrift: true }).x.cuts).toEqual(g.x.cuts)
  // D107: a weak lattice at exactly its own size recommends Faithful; Trim, or any other size (even in the lock window),
  // keeps Smooth
  const own = convertCandidates(img, { targetW: 40, targetH: 40 })
  expect([own.recommended, own.recommendation.rule]).toEqual(['grid', 'weak-grid'])
  expect(own.recommendation.evidence).toMatch(/^recommended grid: the weak 40x40 lattice at its own size \(cells \d/)
  expect(convertCandidates(img, { targetW: 41, targetH: 41 }).recommendation.rule).toBe('no-grid')
  expect(convertCandidates(img, { targetW: 80, targetH: 80 }).recommendation.evidence).toBe('recommended smooth: grid class weak and the 80x80 target is not the 40x40 lattice')
  // D104: more than 16x below an opaque picture that also shrinks the weak lattice, Clean picks source colours
  expect(convertCandidates(img, { targetW: 20, targetH: 20 }).recommendation.rule).toBe('heavy-clean')
})

it('D98: cells textured along every line (more than two edge steps per cell) are no drift lattice', () => {
  // +-8 per channel per pixel: share, purity, step and strength all pass (0.64, 0.06, 0.15, 0.096); 2.9 steps per cell
  const { img } = drifting(1, { blur: 'jitter' }), r = prng(100)
  for (let i = 0; i < img.data.length; i += 4) { const n = Math.floor((r() * 2 - 1) * 8); for (let c = 0; c < 3; c++) img.data[i + c] = Math.max(0, Math.min(255, img.data[i + c] + n)) }
  const g = detectGrid(img)
  expect(g.class).not.toBe('grid')
  expect(g.evidence.some((e) => e.startsWith('drift: rejected') && /, [\d.]+ <= 2 edges per line per cell\)$/.test(e))).toBe(true)
  expect(g.warp ?? null).toBe(null)
})

it('D98: under Trim a drift lattice at its own count keeps the full canvas background decision', () => {
  // a rectangular panel and a one-cell spark beyond its corner on an opaque near-white ground: the trimmed box's
  // border is mostly panel, so removal judged again on the crop refused it (58 % border coverage) and kept the ground
  const { img } = drifting(7, { margin: 6, slip: 0.8, blur: 'jitter', rects: [[6, 6, 34, 34, 6], [37, 2, 38, 3, 1]] })
  for (let o = 0; o < img.data.length; o += 4) if (!img.data[o + 3]) img.data.set([251, 251, 251, 255], o)
  const r = convert(img, { targetW: 32, targetH: 32, trim: true, background: 'auto' })
  expect(r.report.route).toBe('grid')
  expect(r.report.grid.warp).toBeTruthy()
  expect(r.report.background.applied).toBe(true)
  expect(r.image.data[3]).toBe(0) // the ground between the panel and the spark is removed
})

it('D134: a drift lattice that narrowly misses the D98 gates is offered as a weak grid of the right size', () => {
  const sprite = proceduralSprites(0).find((s) => s.id === 'proc-ui').img
  const { img, truth } = degrade(sprite, PRESETS['soft-alpha-matte'], 7000), g = detectGrid(img)
  expect(g.evidence.some((e) => e.startsWith('drift: faint'))).toBe(true)
  expect(g.class).toBe('weak')
  expect([g.x.count, g.y.count]).toEqual([truth.sprite.width, truth.sprite.height])
  for (const kind of Object.keys(NO_GRID)) for (let seed = 1; seed <= 4; seed++) expect(detectGrid(noGrid(kind, seed)).evidence.some((e) => e.startsWith('drift: faint')), kind + seed).toBe(false)
})

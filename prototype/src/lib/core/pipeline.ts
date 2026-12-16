import { repair } from './stroke.ts'
import type { Image, Options, Grid, Axis, Cells, Indexed, Kernel, Pair, Box, Numbers, WarpAxis } from './types.ts'
import type { EdgeState } from './grid.ts'
interface NormalizedBackground { mode: 'auto' | 'key'; key?: [number, number, number]; tolerance?: number; connectivity: 4 | 8 }
interface NormalizedOptions extends Omit<Options, 'trim' | 'palette' | 'background' | 'targetW' | 'targetH'> {
 targetW: number | null; targetH: number | null; trim: boolean; trimBasis: 'pixels' | 'cells'; fit: NonNullable<Options['fit']>; route: NonNullable<Options['route']>; cleanup: boolean; halo: boolean; colors: 'auto' | number; palette: Uint8Array | null; background: false | NormalizedBackground
}
type Analysis = ReturnType<typeof analysis> & { kernel?: Kernel }
type Candidate = ReturnType<typeof convert> & { id: string }
type UV = [(i: number) => number, (j: number) => number]
type NativeTrim = { box: Box | null; cells: Pair }
// Conversion pipeline (contract Steps 1-10): input validation and alpha-0 canonicalization, shared
// analysis (generator report, background estimate, grid), route (grid | raster), explicit background
// stage, Trim, Stretch/Contain/Cover, palette, optional Clean profile, placement, final validator, report.
// Pure and synchronous; the worker calls convert() or convertCandidates().
import { alignRequestedGrid, cellScale, detectGrid, finerDriftReading, gcd, lockGrid, secondOpinion, verifyInterior } from './grid.ts'
import { quarterDetail, quarterTones, sampleCells } from './sample.ts'
import { buildPalette, nearest as nearestEntry } from './palette.ts'
import { analyzeBackground, calmStrays, cleanup, peelBlends, removeBackground, surfaceAt } from './cleanup.ts'
import { areaCells, ridges, sampleHeavyOpaque, smoothCells, workingImage, reduceToTarget, upscaleInteger } from './resample.ts'
import { detectGenerator } from './detect.ts'
import { adaptiveToTarget } from './adaptive.ts'
import { deconvolveCells, fitKernel } from './fitcells.ts'
import { createImage, dist2, oklabToSrgb, srgbToOklab, toe, toeL } from './color.ts'
import { PixilateError, canonicalize, roundHalfEven } from './canonical.ts'
import { indexImage, q4 } from './orphans.ts'
import { resizeImage } from './resize.ts'

export { PixilateError, canonicalHash } from './canonical.ts'

// Bump `version` when behaviour changes and `constants` whenever a pixel-changing constant does.
export const ENGINE = { id: 'pixilate-prototype-js', version: '0.18.2', constants: 82 }
export const CLEAN_PROFILE = 'ai-sprite-crisp/17' // the named cleanup bundle `cleanup: true` selects
export const MAX_TARGET = 1024
const ALPHA_POLICY = 'Binary(128)' // pixel alpha >= 128 counts as opaque; a cell is opaque by majority coverage

/** Indexed -> RGBA image: exact palette bytes (`rgb`, else OKLab rounded), alpha 255, index -1 transparent. */
export function indexedToImage({ w, h, index, palette, rgb }: Omit<Indexed, "rgb"> & { rgb?: Uint8Array }) {
  const img = createImage(w, h)
  if (!rgb) {
    rgb = new Uint8Array(palette.length)
    for (let i = 0; i < palette.length; i += 3) oklabToSrgb(palette[i], palette[i + 1], palette[i + 2], rgb, i)
  }
  for (let p = 0; p < w * h; p++) {
    const k = index[p]
    if (k < 0) continue
    img.data[p * 4] = rgb[k * 3]; img.data[p * 4 + 1] = rgb[k * 3 + 1]; img.data[p * 4 + 2] = rgb[k * 3 + 2]; img.data[p * 4 + 3] = 255
  }
  return img
}

/** Validate and default the options; every violation is PixilateError('invalid-input'). */
function normalize(opts: Options, requireTarget = true): NormalizedOptions {
  const o: Options & { trimBasis?: "pixels" | "cells" } = { targetW: null, targetH: null, trim: false, fit: 'contain', route: 'auto', cleanup: false, background: false, halo: false, colors: 'auto', palette: null, manualPeriod: null, ...opts }
  const bad = (m: string) => { throw new PixilateError('invalid-input', m) }
  const int = (v: number | null | undefined, lo: number, hi: number) => Number.isInteger(v) && v! >= lo && v! <= hi
  for (const k of ['targetW', 'targetH'] as const) if ((requireTarget || o[k] != null) && !int(o[k], 1, MAX_TARGET)) bad(`${k} must be an integer in 1..${MAX_TARGET} (got ${o[k]})`)
  if (o.trim && typeof o.trim === 'object') { // D50: { basis: 'pixels' (alpha > 0, the default) | 'cells' }
    // D56: the recipe's own form { tau: 0, comparison: '>' } (basis pixels) replays too
    const { basis = 'pixels', tau = 0, comparison = '>', ...rest } = o.trim
    if (!['pixels', 'cells'].includes(basis) || (basis === 'cells' && 'tau' in o.trim) || tau !== 0 || comparison !== '>' || Object.keys(rest).length) bad(`trim must be a boolean or { basis: 'pixels' | 'cells' }`)
    o.trimBasis = basis; o.trim = true
  } else o.trimBasis = 'pixels'
  for (const k of ['trim', 'cleanup', 'halo'] as const) if (typeof o[k] !== 'boolean') bad(`${k} must be a boolean or (trim) { basis }`)
  if (!['stretch', 'contain', 'cover'].includes(o.fit!)) bad(`fit must be 'stretch', 'contain' or 'cover' (got ${o.fit})`)
  if (!['auto', 'grid', 'raster', 'adaptive'].includes(o.route!)) bad(`route must be 'auto', 'grid', 'raster' or 'adaptive' (got ${o.route})`)
  const B = o.background
  if (B === 'auto') o.background = { mode: 'auto', connectivity: 4 }
  else if (B && typeof B === 'object') {
    const { mode = 'key', key, tolerance = 0.03, connectivity = 4 } = B
    if (connectivity !== 4 && connectivity !== 8) bad('background.connectivity must be 4 or 8')
    if (mode === 'auto') o.background = { mode, connectivity } // D56: the recipe's own form replays
    else {
      if (mode !== 'key') bad(`background.mode must be 'auto' or 'key' (got ${mode})`)
      if (!Array.isArray(key) || key.length !== 3 || !key.every((v) => int(v, 0, 255))) bad('background.key must be [r, g, b] bytes')
      if (typeof tolerance !== 'number' || !(tolerance >= 0 && tolerance <= 1)) bad('background.tolerance must be a number in 0..1')
      o.background = { mode, key: [...key!], tolerance, connectivity }
    }
  } else if (B !== false) bad(`background must be false, 'auto' or { key, tolerance, connectivity }`)
  if (o.colors !== 'auto' && !int(o.colors, 1, 256)) bad(`colors must be 'auto' or an integer in 1..256 (got ${o.colors})`)
  if (o.palette != null) {
    const flat = Array.isArray(o.palette) && Array.isArray(o.palette[0]) ? o.palette.flat() : Array.from(o.palette as Numbers)
    if (!flat.length || flat.length % 3 || flat.length > 768 || !flat.every((v) => int(v, 0, 255))) bad('palette must be 1..256 [r, g, b] byte entries')
    o.palette = Uint8Array.from(flat)
  }
  if (o.warnings != null && !(Array.isArray(o.warnings) && o.warnings.every((w) => typeof w === 'string'))) bad('warnings must be an array of strings')
  if (o.manualPeriod != null && !(o.manualPeriod.length === 2 && o.manualPeriod.every((v) => Number.isFinite(v) && v > 0))) bad('manualPeriod must be [px, py] positive numbers')
  return o as NormalizedOptions
}

function checkImage(img: Image) {
  const ok = img && Number.isInteger(img.width) && Number.isInteger(img.height) && img.width > 0 && img.height > 0 && img.data?.length === img.width * img.height * 4
  if (!ok) throw new PixilateError('invalid-input', 'image must be { width, height, data: RGBA8 of width x height x 4 }')
}

/** Normalized, input-affecting options (no timings, filenames or passthrough fields). */
function recipeOf(o: NormalizedOptions) {
  return {
    engine: ENGINE, profile: o.cleanup ? CLEAN_PROFILE : null, alphaPolicy: ALPHA_POLICY,
    options: {
      targetW: o.targetW, targetH: o.targetH, trim: !o.trim ? false : o.trimBasis === 'cells' ? { basis: 'cells' } : { tau: 0, comparison: '>' }, fit: o.fit, anchor: 'center',
      route: o.route, cleanup: o.cleanup, background: o.background, halo: o.halo, colors: o.colors,
      palette: o.palette ? Array.from(o.palette) : null, manualPeriod: o.manualPeriod,
    },
  }
}

/**
 * Shared analysis (once per image + options): canonical pixels, generator, background estimate, grid.
 * edges: grid.js edge profiles of (img, mask) per profile; memo: run()'s per-analysis results shared
 * by the candidates (lattices, samples, palettes, raster cells).
 */
function analysis(img0: Image, o: NormalizedOptions, bytes: Uint8Array | null) {
  checkImage(img0)
  const timingsMs: Record<string, number> = {}
  let t0 = performance.now()
  const lap = (k: string) => { const t = performance.now(); timingsMs[k] = (timingsMs[k] || 0) + t - t0; t0 = t }
  const img = canonicalize(img0), W = img.width, H = img.height, edges = new Map<string, EdgeState>()
  const gen = detectGenerator(bytes ?? null, img)
  const wm = gen.watermarkMask ?? null
  lap('detect')
  const bg = analyzeBackground(img)
  let mask = wm
  if (bg.checkerboard && bg.mask) {
    mask = Uint8Array.from(bg.mask)
    if (wm) for (let i = 0; i < mask.length; i++) mask[i] |= wm[i]
  }
  lap('background')
  // Ramp evidence of a smooth (bilinear/bicubic) upscale, kept for recommend(). It drives the second-difference
  // fallback below and keeps detection's drift fallback off (D98): ramp share >= 0.15 or noisy ramp share >=
  // DRIFT_NOISY. OBSERVED: tuning AI images <= 0.07 and <= 0.18; smooth-upscale bench cases the drift lattice
  // mis-sampled >= 0.33 or >= 0.23 (local-only, not rights-cleared, plus procedural).
  const ramp = rampShare(img), noisy = ramp >= 0.15 ? null : rampShareNoisy(img) // noisy: D57, only when the exact share fails
  const grids = new Map<string, Grid>()
  const readGrid = (targetW?: number, targetH?: number) => {
    const key = `${targetW}x${targetH}`
    const cached = grids.get(key)
    if (cached) return cached
    let grid
    let solveD2 // the second-difference lattice for the smooth-upscale fallback, detected or (manual period) locked
    if (o.manualPeriod) {
      // D65: only the period is imposed; the profile choice (d1 vs d2), phase and cell deconvolution stay the engine's
      const [px, py] = o.manualPeriod, nx = Math.max(1, Math.round(W / px)), ny = Math.max(1, Math.round(H / py))
      grid = lockGrid(img, nx, ny, { mask, preset: gen.preset, edges })
      solveD2 = () => lockGrid(img, nx, ny, { mask, preset: gen.preset, profile: 'd2', edges })
    } else {
      // with Trim the target sizes the trimmed basis, so it is no prior for the full canvas, and the canvas
      // count is not refined over its margins (D52)
      const dopts = { targetW: targetW, targetH: targetH, mask, preset: gen.preset, noRefine: o.trim, edges, noDrift: ramp >= 0.15 || noisy! >= DRIFT_NOISY }
      grid = detectGrid(img, dopts)
      solveD2 = () => detectGrid(img, { ...dopts, profile: 'd2' })
    }
    // Smooth-upscale fallback: no pure grid, but many pixels sit on straight ramps (a bilinear/bicubic
    // upscale of pixel art) -> re-detect on second differences; adopt only a coherent pure grid. A
    // first-difference lattice (weak or grid) is replaced only by a more coherent one, or by one with
    // >= 4x the cells at >= 0.9x its coherence (a smooth upscale's d1 profile often locks onto a multiple).
    // Ramp share (OBSERVED, procedural + local-only samples): natives 0-0.03, gridded AI 0.03-0.06,
    // smooth upscales 0.25-0.89; noisy smooth upscales fall to ~0.06 and pass on rampShareNoisy (D57).
    if (grid.class === 'none' || grid.class === 'weak' || grid.class === 'grid' || (grid.class === 'exact' && grid.confidence < 1)) {
      if (ramp >= 0.15 || noisy! >= RAMP_NOISY) {
        const g2 = solveD2(), c2 = minCoherence(g2), lattice = grid.class === 'weak' || grid.class === 'grid'
        const c1 = lattice ? minCoherence(grid) : 0
        const finer = lattice && g2.x.count * g2.y.count >= 4 * grid.x.count * grid.y.count && c2 >= 0.9 * c1
        // a manual period vouches for the lattice, so its d2 lock need not classify as 'grid' (D65)
        if ((g2.class === 'grid' || o.manualPeriod) && c2 >= 0.3 && (!lattice || c2 >= c1 + 0.05 || finer)) {
          g2.evidence.unshift(`smooth-upscale fallback: second-difference lattice ${g2.x.count}x${g2.y.count} (${noisy === null ? `ramp share ${r3(ramp)} >= 0.15` : `noisy ramp share ${r3(noisy)} >= ${RAMP_NOISY}`}, min coherence ${r3(c2)} >= 0.3) replaces ${grid.class}${lattice ? ` ${grid.x.count}x${grid.y.count} (min coherence ${r3(c1)}${finer && c2 < c1 + 0.05 ? ', >= 4x the cells at >= 0.9x its coherence' : ''})` : ''}`)
          grid = g2
        }
      }
    }
    if (o.manualPeriod) {
      grid.evidence.unshift(`manual period ${o.manualPeriod[0]} x ${o.manualPeriod[1]}`)
      if (grid.class === 'none') grid.class = 'weak' // the user vouches for the grid
    }
    grids.set(key, grid)
    return grid
  }
  const gridOpts = { mask, edges, preset: gen.preset }
  const checkInterior = !o.trim && !o.background && !mask && !gen.preset.jpegStrict && ramp < 0.15 && noisy! < DRIFT_NOISY
  const suggestGrid = (prior: Grid) => {
    const result = secondOpinion(img, prior, gridOpts)
    return checkInterior ? verifyInterior(img, result, gridOpts) : result
  }
  let grid = readGrid(o.trim ? undefined : o.targetW ?? undefined, o.trim ? undefined : o.targetH ?? undefined)
  // The direct and raster resizes use the same picture fit when a whole multiple enables drift recovery.
  let fitGrid = grid.base && o.targetW && o.targetH && !o.trim &&
    cellScale(grid.x.count, grid.y.count, o.targetW, o.targetH) > 1 ? grid.base : grid
  if (!o.manualPeriod && o.targetW && o.targetH && !o.trim) {
    if (!o.background && !mask) {
      const shared = fitGrid === grid
      fitGrid = alignRequestedGrid(img, fitGrid, o.targetW, o.targetH) ?? fitGrid
      if (shared) grid = fitGrid
    }
    // D120, D121: at the size the second opinion suggests (analyze() offers it), or a whole multiple of it, sample its
    // lattice instead of reducing without one. A lattice aligned at a multiple is evidence for that finer count.
    const own = secondOpinion(img, grid, { mask, edges, targetW: o.targetW, targetH: o.targetH })
    const scale = own.x !== grid.x ? cellScale(own.x.count, own.y.count, o.targetW, o.targetH) : 0
    if (scale === 1 || (scale > 1 && grid.profile !== 'aligned')) grid = fitGrid = own
    // D124: evaluate the unhinted reading used by analyze(), and use the
    // verified cuts at their detected size and at whole multiples of it.
    if (checkInterior && grid.class !== 'exact' && grid.profile !== 'd2' &&
        grid.confidence < 0.8 && Math.min(o.targetW, o.targetH) >= 24 &&
        W / o.targetW >= 2 && H / o.targetH >= 2) {
      const verified = suggestGrid(readGrid())
      if (verified.interiorVerified && cellScale(verified.x.count, verified.y.count, o.targetW, o.targetH)) grid = fitGrid = verified
    }
  }
  lap('grid')
  return { img, gen, wm, bg, mask, grid, fitGrid, ramp, timingsMs, edges, readGrid, suggestGrid, memo: new Map<unknown, unknown>() }
}

const r3 = (v: number) => Math.round(v * 1000) / 1000
const minCoherence = (g: Grid) => Math.min(g.x.coherence, g.y.coherence)

/**
 * Share of opaque pixels whose left and right neighbours differ that lie strictly inside a straight
 * ramp between them (every channel: between L and R, |L + R - 2v| <= 2, and not equal to an
 * end when L != R). High for smooth (bilinear/bicubic) upscales, ~0 for flat-cell art.
 */
export function rampShare(img: Image) {
  const { width: W, height: H, data: d } = img
  let n = 0, r = 0
  for (let y = 0; y < H; y++) for (let x = 1; x < W - 1; x++) {
    const o = (y * W + x) * 4
    if (d[o + 3] < 255 || d[o - 1] < 255 || d[o + 7] < 255) continue
    let diff = false, ramp = true
    for (let c = 0; c < 3; c++) {
      const L = d[o - 4 + c], v = d[o + c], R = d[o + 4 + c]
      if (L === R) {
        if (v !== L) ramp = false
      } else {
        diff = true
        if ((v - L) * (v - R) >= 0 || Math.abs(L + R - 2 * v) > 2) ramp = false
      }
      if (diff && !ramp) break
    }
    if (!diff) continue
    n++
    if (ramp) r++
  }
  return n ? r / n : 0
}

// D57: noisy smooth upscales (generator texture and noise on a bilinear/bicubic upscale) break rampShare's
// exact-line test (0.66 -> 0.06). A pixel then counts only where its neighbours really change (some channel
// |L - R| > RAMP_CHANGE) and lies on the ramp when every channel has |L + R - 2v| <= RAMP_TOL. OBSERVED
// (synthetic): noisy smooth upscales >= 0.39, gridded AI-like presets <= 0.36, real AI samples <= 0.25.
const RAMP_TOL = 6, RAMP_CHANGE = 12, RAMP_NOISY = 0.45, DRIFT_NOISY = 0.2
export function rampShareNoisy(img: Image) {
  const { width: W, height: H, data: d } = img
  let n = 0, r = 0
  for (let y = 0; y < H; y++) for (let x = 1; x < W - 1; x++) {
    const o = (y * W + x) * 4
    if (d[o + 3] < 255 || d[o - 1] < 255 || d[o + 7] < 255) continue
    let big = false, ramp = true
    for (let c = 0; c < 3; c++) {
      const L = d[o - 4 + c], v = d[o + c], R = d[o + 4 + c]
      if (Math.abs(L - R) > RAMP_CHANGE) big = true
      if (Math.abs(L + R - 2 * v) > RAMP_TOL) ramp = false
      if (big && !ramp) break
    }
    if (!big) continue
    n++
    if (ramp) r++
  }
  return n ? r / n : 0
}

/** Decode passthrough (decodeImage's format, decode, strict, orientation); not part of the recipe. */
const inputReport = (width: number, height: number, o: NormalizedOptions) => ({ width, height, format: o.format ?? null, decode: o.decode ?? 'js', strict: o.strict ?? null, orientation: o.orientation ?? null })

// D56: null = no size supported (an underdetermined or empty exact grid); undefined = a lockGrid lattice
const suggestedSizeOf = (grid: Grid) => grid.suggestedSize !== undefined ? grid.suggestedSize : (grid.class !== 'none' ? [grid.x.count, grid.y.count] : null)
const generatorReport = (gen: ReturnType<typeof detectGenerator>) => ({ family: gen.family, model: gen.model ?? null, confidence: gen.confidence, evidence: gen.evidence })

/**
 * analyze(img, opts?, bytes?) -> { grid, generator, suggestedSize }: the shared analysis alone, e.g.
 * to offer the detected native size before the user fixes W x H (targets optional here).
 */
export function analyze(img: Image, opts: Options = {}, bytes: Uint8Array | null = null) {
  const o = normalize(opts, false)
  const A = analysis(img, o, bytes)
  const grid = o.manualPeriod || o.targetW || o.targetH ? A.grid : A.suggestGrid(A.grid)
  return { grid: gridReport(grid, grid, [0, 0]), generator: generatorReport(A.gen), suggestedSize: suggestedSizeOf(grid) }
}

/** Per-pixel cell index (cell holding the pixel centre) along one axis. */
function cellIndex(axis: Axis, len: number) {
  const out = new Int32Array(len)
  for (let x = 0, i = 0; x < len; x++) {
    while (i < axis.count - 1 && axis.cuts[i + 1] <= x + 0.5) i++
    out[x] = i
  }
  return out
}

/**
 * Fit a bw x bh basis into Tx x Ty (anchor center; round-half-to-even; each contained axis clamped to
 * 1..T). Cover crops the basis to the target aspect (odd remainder right/bottom) and maps the crop
 * onto the whole box. Returns { fw, fh, crop: [x0, y0, x1, y1] in basis units | null, warning }.
 */
function fitBox(bw: number, bh: number, Tx: number, Ty: number, mode: Options["fit"]) {
  const clamp = (v: number, hi: number) => Math.max(1, Math.min(hi, v))
  const contain = Tx * bh <= Ty * bw ? [Tx, clamp(roundHalfEven(bh * Tx, bw), Ty)] : [clamp(roundHalfEven(bw * Ty, bh), Tx), Ty]
  if (mode === 'contain') return { fw: contain[0], fh: contain[1], crop: null, warning: null }
  if (mode === 'stretch') return { fw: Tx, fh: Ty, crop: null, warning: contain[0] !== Tx || contain[1] !== Ty ? `aspect distortion: stretched ${bw}x${bh} to ${Tx}x${Ty}` : null }
  const [cw, ch] = Tx * bh >= Ty * bw ? [bw, clamp(roundHalfEven(bw * Ty, Tx), bh)] : [clamp(roundHalfEven(bh * Tx, Ty), bw), bh]
  if (cw === bw && ch === bh) return { fw: Tx, fh: Ty, crop: null, warning: null }
  const x0 = (bw - cw) >> 1, y0 = (bh - ch) >> 1
  return { fw: Tx, fh: Ty, crop: [x0, y0, x0 + cw, y0 + ch], warning: `cover crop: kept ${cw}x${ch} of ${bw}x${bh}` }
}

/** Round the cell box outward to source pixels. */
function cellPixelBox(grid: Grid, [x0, y0, x1, y1]: Box): Box {
  return [Math.floor(grid.x.cuts[x0]), Math.floor(grid.y.cuts[y0]), Math.ceil(grid.x.cuts[x1]), Math.ceil(grid.y.cuts[y1])]
}

/** Crop image, grid, cells and masks to a cell box. */
function cropTo(img: Image, grid: Grid, cells: Cells, wm: Uint8Array | null, gmask: Uint8Array | null, box: Box) {
  const [x0, y0, x1, y1] = box
  const W = img.width
  const [px0, py0, px1, py1] = cellPixelBox(grid, box)
  const cw = px1 - px0, ch = py1 - py0, src = cropImage(img, px0, py0, px1, py1)
  const cropMask = (m: Uint8Array | null) => {
    if (!m) return null
    const o = new Uint8Array(cw * ch)
    for (let y = 0; y < ch; y++) o.set(m.subarray((y + py0) * W + px0, (y + py0) * W + px1), y * cw)
    return o
  }
  const sub = (a: Axis, i0: number, i1: number, off: number, len: number) => {
    const cuts = Float64Array.from(a.cuts.subarray(i0, i1 + 1), (c) => c - off)
    cuts[0] = 0; cuts[cuts.length - 1] = len
    return { ...a, cuts, count: i1 - i0 }
  }
  // D98: band-local cuts follow the crop (cut indices sliced, both coordinates shifted)
  const subWarp = (w: WarpAxis, i0: number, i1: number, off: number, len: number, offAt: number) => ({
    at: Float64Array.from(w.at, (t) => t - offAt),
    cuts: w.cuts.map((c) => { const s = Float64Array.from(c.subarray(i0, i1 + 1), (v) => Math.min(len, Math.max(0, v - off))); s[0] = 0; s[s.length - 1] = len; return s }),
  })
  const warp = grid.warp ? { x: subWarp(grid.warp.x, x0, x1, px0, cw, py0), y: subWarp(grid.warp.y, y0, y1, py0, ch, px0) } : null
  const bw = x1 - x0, bh = y1 - y0, n = bw * bh
  const c: Cells = { w: bw, h: bh, lab: new Float32Array(n * 3), alpha: new Uint8Array(n), dominance: new Float32Array(n) }
  for (const k of ['masked', 'pure'] as const) if (cells[k]) c[k] = new Uint8Array(n)
  if (cells.rgb) c.rgb = new Int32Array(n)
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
    const s = (y + y0) * cells.w + x + x0, d = y * bw + x
    c.lab.set(cells.lab.subarray(s * 3, s * 3 + 3), d * 3)
    c.alpha[d] = cells.alpha[s]; c.dominance[d] = cells.dominance[s]
    for (const k of ['masked', 'pure', 'rgb'] as const) if (c[k]) c[k]![d] = cells[k]![s]
  }
  return {
    src, cells: c, wm: cropMask(wm), gmask: cropMask(gmask), off: [px0, py0],
    g: { ...grid, x: sub(grid.x, x0, x1, px0, cw), y: sub(grid.y, y0, y1, py0, ch), warp },
  }
}

function cropImage(img: Image, x0: number, y0: number, x1: number, y1: number) {
  const W = img.width, cw = x1 - x0, out = createImage(cw, y1 - y0)
  for (let y = y0; y < y1; y++) out.data.set(img.data.subarray((y * W + x0) * 4, (y * W + x1) * 4), (y - y0) * cw * 4)
  return out
}

/** Place an Indexed into a transparent Tw x Th canvas at (ox, oy). */
function place(ix: Indexed, Tw: number, Th: number, ox: number, oy: number) {
  const index = new Int16Array(Tw * Th).fill(-1)
  for (let y = 0; y < ix.h; y++) index.set(ix.index.subarray(y * ix.w, (y + 1) * ix.w), (y + oy) * Tw + ox)
  return { w: Tw, h: Th, index, palette: ix.palette, rgb: ix.rgb }
}

/** Grid report: class/confidence/candidates of the detected grid; native/period/cuts of the grid used. */
function gridReport(grid: Grid, g: Grid, off: number[]) {
  const r2 = (v: number) => Math.round(v! * 100) / 100
  return {
    class: grid.class, confidence: grid.confidence, native: [g.x.count, g.y.count], nativeFull: [grid.x.count, grid.y.count],
    period: [r2(g.x.period), r2(g.y.period)], phase: [r2(g.x.phase), r2(g.y.phase)], elastic: [g.x.elastic, g.y.elastic], countDP: [!!g.x.countDP, !!g.y.countDP],
    cuts: { x: Array.from(g.x.cuts, (c) => r2(c + off[0])), y: Array.from(g.y.cuts, (c) => r2(c + off[1])) }, // original source px
    // D98: band-local cuts of a drifting lattice (x cuts per row band centred at `at`, and y per column band), source px
    warp: g.warp ? { x: { at: Array.from(g.warp.x.at, (t) => r2(t + off[1])), cuts: g.warp.x.cuts.map((c) => Array.from(c, (v) => r2(v + off[0]))) },
      y: { at: Array.from(g.warp.y.at, (t) => r2(t + off[0])), cuts: g.warp.y.cuts.map((c) => Array.from(c, (v) => r2(v + off[1]))) } } : null,
    evidence: g.evidence === grid.evidence ? grid.evidence : [...grid.evidence, ...g.evidence],
    candidates: grid.candidates ?? null, ambiguous: grid.ambiguous ?? null, alternatives: grid.alternatives ?? null, suggestedSize: suggestedSizeOf(grid),
  }
}

/** Append the smooth-upscale kernel fit (fitcells.js) to a grid report's evidence. */
function withNotes(rep: ReturnType<typeof gridReport>, notes: string[]) {
  if (notes.length) rep.evidence = [...rep.evidence, ...notes]
  return rep
}

function kernelEvidence(rep: ReturnType<typeof gridReport>, k: Kernel | undefined | false) {
  if (!k) return rep
  const r2 = (v: number) => Math.round(v! * 100) / 100
  rep.evidence = [...rep.evidence, k.rms == null ? 'cell deconvolution: off (fewer than 8 fit cells)'
    : `cell deconvolution: ${k.keys != null ? `Keys cubic A ${k.keys}` : `kernel a ${k.a ?? '-'} b ${k.b ?? '-'}`} (residual RMS ${r2(k.rms)}${k.a == null ? ' > 12: off' : ''})`]
  return rep
}

/** Mandatory final validator: binary alpha, every visible RGB a palette entry, the color cap held. */
function validate(image: Image, out: Indexed, allowed: number | null) {
  const keys = new Set(), d = image.data, rgb = out.rgb
  for (let k = 0; k < rgb.length; k += 3) keys.add((rgb[k] << 16) | (rgb[k + 1] << 8) | rgb[k + 2])
  const used = new Set()
  for (let p = 0; p < d.length; p += 4) {
    if (d[p + 3] === 0) continue
    const key = (d[p] << 16) | (d[p + 1] << 8) | d[p + 2]
    if (d[p + 3] !== 255 || !keys.has(key)) throw new PixilateError('internal-invariant', `output pixel ${p / 4} violates the palette/alpha contract`)
    used.add(key)
  }
  if (allowed != null && used.size > allowed) throw new PixilateError('internal-invariant', `${used.size} visible colors exceed the requested ${allowed}`)
  return used.size
}

const LOCK_WINDOW = 0.05 // try a lock to T when |N - T| <= this x T

/**
 * fitBox for the styles that resize the picture itself. At the detected lattice's own count (within the lock window) that
 * count is the picture's size in cells, so it fills the frame, as Faithful and Clean do (D100); the picture's pixel shape
 * differs by partial or slightly non-square cells and left empty rows or columns (D103). Not for exact art or Trim.
 */
function fitPicture(grid: Grid, bw: number, bh: number, o: NormalizedOptions) {
  const Tx = o.targetW!, Ty = o.targetH!, geo = fitBox(bw, bh, Tx, Ty, o.fit)
  return o.fit === 'contain' && !o.trim && grid.class !== 'none' && grid.class !== 'exact' && (geo.fw < Tx || geo.fh < Ty) &&
    rowOf(grid.x.count, Tx).kind === 'lock' && rowOf(grid.y.count, Ty).kind === 'lock' ? { ...geo, fw: Tx, fh: Ty } : geo
}

/** Per-axis Step 4 row for native count N and target T. */
function rowOf(N: number, T: number) {
  if (Math.abs(N - T) <= Math.max(1, 0.02 * T)) return { kind: 'lock', k: 1 }
  const r = N / T, k = Math.round(r), ki = Math.round(T / N)
  if (k >= 2 && Math.abs(r - k) <= 0.02 * k) return { kind: 'reduce', k }
  if (ki >= 2 && Math.abs(T / N - ki) <= 0.02 * ki && T % ki === 0) return { kind: 'up', k: ki }
  return { kind: 'nonint', k: 0 }
}

/** D79: does an indexed output show a subject at all? `many` stops at the second visible colour. */
function visibleSummary(index: ArrayLike<number>) {
  let pixels = 0, first = -1, many = false
  for (let i = 0; i < index.length; i++) {
    const k = index[i]
    if (k < 0) continue
    pixels++
    if (first < 0) first = k
    else if (k !== first) { many = true; break }
  }
  return { pixels, many }
}

/** D79: the source's visible pixels under Binary(128) and whether they use more than one colour. */
function sourceSummary(d: Uint8Array | Uint8ClampedArray) {
  let pixels = 0, first = -1, many = false
  for (let p = 0; p < d.length; p += 4) {
    if (d[p + 3] < 128) continue
    pixels++
    const key = (d[p] << 16) | (d[p + 1] << 8) | d[p + 2]
    if (first < 0) first = key
    else if (key !== first) { many = true; break }
  }
  return { pixels, many }
}

/** One route on a shared analysis. */
function run(A: Analysis, o: NormalizedOptions, subject?: NativeTrim, observeGrid?: (grid: Grid) => void) {
  const { img, gen, wm, mask } = A, W = img.width, H = img.height, Tx = o.targetW!, Ty = o.targetH!, d = img.data
  const warnings = [...(o.warnings ?? [])], timingsMs = { ...A.timingsMs } // decode warnings first
  const gridNotes = [] // extra grid evidence lines from path selection
  let t0 = performance.now()
  const lap = (k: string) => { const t = performance.now(); timingsMs[k] = (timingsMs[k] || 0) + t - t0; t0 = t }
  const grid = A.grid // detectGrid already prefers the exact factorization matching the target (instructed lattice)
  const exact = grid.class === 'exact', hasGrid = grid.class !== 'none'
  // D105, D106: a lattice that itself needs reduction discards detail twice, however clear it is.
  // Respect a requested grid and keep exact art, native-size recovery and cutouts unchanged.
  const heavy = o.cleanup && o.route !== 'grid' && heavyOpaque(img, grid, o)
  let route = o.route === 'auto' ? (hasGrid && !heavy ? 'grid' : 'raster') : o.route
  if (!hasGrid) warnings.push('no reliable source grid detected')
  if (route === 'grid' && !hasGrid) { warnings.push('grid route refused: used raster'); route = 'raster' }
  if (route === 'grid' && grid.class === 'weak') warnings.push('weak grid evidence')
  if (route === 'grid' && grid.ambiguous) warnings.push('ambiguous exact grid: several valid factorizations')

  // explicit background stage (on cells); halo repair is its own flag
  const B = o.background
  let bgColors = !B ? null : A.bg.bg
  if ((B as NormalizedBackground)?.mode === 'key') { bgColors = new Float32Array(3); srgbToOklab(...((B as NormalizedBackground).key!), bgColors, 0) }
  const estimate = bgColors ? Array.from({ length: bgColors.length / 3 }, (_, i) => { const t = new Uint8Array(3); oklabToSrgb(bgColors[i * 3], bgColors[i * 3 + 1], bgColors[i * 3 + 2], t, 0); return [...t] }) : null
  const bgReport: { mode: string | boolean; estimate: number[][] | null; applied: boolean; reason: string | null; removed: number; specks: number; connectivity: number | null; metric: string | null; tolerance: number | null | undefined; comparison: string | null; halo: { enabled: boolean; changed: number }; model?: string } = {
    mode: B ? B.mode : false, estimate, applied: false, reason: !B ? 'off' : bgColors ? null : A.bg.reason ?? 'no background estimate', removed: 0, specks: 0,
    connectivity: B ? (B as NormalizedBackground).connectivity : null, metric: B ? 'toe-OKLab dE' : null,
    tolerance: !B ? null : B.mode === 'key' ? (B as NormalizedBackground).tolerance : bgColors?.length === 6 ? 0.035 : 0.03, comparison: !B ? null : B.mode === 'key' ? '<=' : '<',
    halo: { enabled: o.halo, changed: 0 },
  }
  let bgMode: string | boolean | null = B && bgColors ? (B.mode === 'key' ? 'key' : 'auto') : null
  // D49: a gradient surface compares each cell with the surface at its source centre; ux(i) / vy(j) give the
  // normalized source centre of cell column i / row j
  const surface = B && B.mode !== 'key' ? A.bg.surface : null
  if (surface) bgReport.model = 'surface'
  const fieldOf = (cells: Cells, [ux, vy]: UV) => {
    if (!surface) return null
    const f = new Float32Array(cells.w * cells.h * 3)
    for (let j = 0; j < cells.h; j++) for (let i = 0; i < cells.w; i++) surfaceAt(surface, ux(i), vy(j), f, (j * cells.w + i) * 3)
    return f
  }
  const gridUV = (g: Grid): UV => [(i: number) => ((g.x.cuts[i] + g.x.cuts[i + 1]) / 2 + off[0]) / W, (j: number) => ((g.y.cuts[j] + g.y.cuts[j + 1]) / 2 + off[1]) / H]
  const boxUV = (bx: number[], cw: number, ch: number): UV => [(i: number) => (bx[0] + ((i + 0.5) * (bx[2] - bx[0])) / cw) / W, (j: number) => (bx[1] + ((j + 0.5) * (bx[3] - bx[1])) / ch) / H]
  // candidates share one analysis: a key names the same inputs within it (o differs only in route and cleanup)
  const memo = <T>(key: unknown, f: () => T): T => { let v = A.memo.get(key) as T | undefined; if (v === undefined) A.memo.set(key, (v = f())); return v }
  const dropBg = (cells: Cells, uv: UV) => !bgMode ? cells : removeBackground(cells, bgColors, { mode: bgMode, tolerance: (B as NormalizedBackground).tolerance, connectivity: (B as NormalizedBackground).connectivity, halo: o.halo, field: fieldOf(cells, uv) })
  const noteBg = (c: Cells) => { // report the background stage of cells that went through dropBg
    if (!c.background) return c
    Object.assign(bgReport, { applied: c.background!.applied, reason: c.background.reason, removed: c.background.removed, specks: c.background.specks })
    bgReport.halo.changed = c.background.haloChanged
    return c
  }
  const sample = (src: Image, g: Grid, m: Uint8Array | null, key: string, report = true) => {
    const c = memo(key, () => {
      let c: Cells = sampleCells(src, g, { mask: m })
      if (grid.profile === 'd2') { // smooth upscale: deconvolve the cell colours with the image's own kernel
        // the first sample is always the native one (img, grid); later re-samples reuse its kernel
        A.kernel ??= fitKernel(src, g, c)
        c = deconvolveCells(src, g, c, A.kernel)
      }
      return dropBg(c, gridUV(g))
    })
    lap('sample')
    return report ? noteBg(c) : c
  }
  const changed: Record<string, number> = {}
  let reduce = null // D62: core reduction steps (reduceToTarget `steps`), never cleanup counts
  const add = (ch: Record<string, number>, prefix = "") => { for (const k in ch) { const key = prefix ? prefix + k[0].toUpperCase() + k.slice(1) : k; changed[key] = (changed[key] || 0) + ch[k] } }
  // D137: a cell of few source pixels does not average grain out, and grain then looks like drawn shades
  const areasAt = (period: number): 'none' | 'large' | 'all' => period < 2 ? 'none' : period < AREA_PERIOD ? 'large' : 'all'
  let areas = areasAt(Math.min(grid.x.period, grid.y.period)) // without a grid: the drawn size, set with the fit below
  const clean = (cells: Cells, continuous?: 'cutout' | 'heavy', kept = true) => {
    // D48: deconvolved smooth-upscale cells pass the kernel residual (the palette may keep close colours apart)
    const kernelRms = grid.profile === 'd2' && route === 'grid' && A.kernel?.a != null ? A.kernel.rms : null
    // On cutouts a smaller Auto palette joins nearby shades before Clean removes isolated pixels (D125: opaque pictures
    // no longer do, 48 colours banded their skies).
    // Keep it out of the shared cache so Smooth always sees its full palette.
    let ix: Indexed = continuous === 'cutout' && o.colors === 'auto' && !o.palette
      ? buildPalette(cells, { colors: 28 })
      : memo(cells, () => buildPalette(cells, { colors: o.colors, palette: o.palette, exact, kernelRms, areas }))
    for (const w of ix.warnings!) if (!warnings.includes(w)) warnings.push(w)
    lap('palette')
    if (o.cleanup && !exact) {
      // D117: on grid cells, strays first take a near shade from beside them.
      // D97: only when the output keeps these cells (`kept`). Before a reduction this would hide small highlights
      // from the reducer, which keeps a distinct colour and drops one merged into its surroundings.
      if (kept && route === 'grid' && !o.palette) { const t = calmStrays(ix, cells); ix = t; add({ calm: t.recoloured }) }
      ix = cleanup(ix, cells, { continuous: continuous && (continuous === 'heavy' ? 'shading' : 'sprite'), lattice: route === 'grid' })
      add(ix.changed!)
      lap('cleanup')
    }
    return ix
  }
  // D50: basis 'cells' (explicit option) = opaque cells on the grid route, alpha > 127 on the raster route
  const cellBasis = o.trim && o.trimBasis === 'cells'
  const trim: { enabled: boolean; tau: number; comparison: string; box: Box | null; cells?: Pair; basis?: string; fallback?: { basis: string; tau: number; reason: string } } = { enabled: o.trim, tau: cellBasis && route !== 'grid' ? 127 : 0, comparison: '>', box: null }
  if (cellBasis) trim.basis = 'cells'
  // smallest half-open box of alpha > tau source pixels; `pixels` = the default basis's visibility
  const scan = (tau: number, vis: (x: number, y: number) => boolean) => {
    let x0 = W, y0 = H, x1 = -1, y1 = -1
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > tau && vis(x, y)) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
    return x1 < 0 ? null : [x0, y0, x1 + 1, y1 + 1] as Box
  }
  const visibleBox = (visible: (x: number, y: number) => boolean, pixels = visible) => {
    trim.box = scan(trim.tau, visible)
    if (!trim.box && cellBasis) { // D55: a faint subject leaves no opaque cell; fall back to the default alpha > 0 basis
      trim.box = scan(0, pixels)
      if (trim.box) {
        const none = route === 'grid' ? 'opaque cell (Binary(128) majority)' : `pixel with alpha > ${trim.tau}`
        trim.fallback = { basis: 'pixels', tau: 0, reason: `no ${none}` }
        trim.tau = 0
        warnings.push(`trim basis 'cells' found no ${none}: used the default alpha > 0 basis`)
      }
    }
    if (!trim.box) throw new PixilateError('empty-visible-region', `Trim found no ${cellBasis ? 'opaque cell or ' : ''}pixel with alpha > ${cellBasis ? 0 : trim.tau}`)
    return trim.box
  }
  const nativeTrim = (nc: Cells) => {
    const col = cellIndex(grid.x, W), row = cellIndex(grid.y, H), gone = nc.removed
    const index = (x: number, y: number) => row[y] * nc.w + col[x]
    const pixels = gone ? (x: number, y: number) => !gone[index(x, y)] : () => true
    const visible = cellBasis ? (x: number, y: number) => nc.alpha[index(x, y)] > 0 : pixels
    const toCells = ([x0, y0, x1, y1]: Box): Box => [col[x0], row[y0], col[x1 - 1] + 1, row[y1 - 1] + 1]
    return { pixels, visible, toCells }
  }

  const describeTrim = (box: Box): NativeTrim => ({ box: cellPixelBox(grid, box), cells: [box[2] - box[0], box[3] - box[1]] })
  if (o.trim && hasGrid && route !== 'grid' && !subject) {
    subject = memo('trim native', () => {
      const nc = sample(img, grid, wm, 'cells native', false)
      const { pixels, visible, toCells } = nativeTrim(nc)
      const found = scan(0, visible) ?? (cellBasis ? scan(0, pixels) : null)
      return found ? describeTrim(toCells(found)) : { box: null, cells: [0, 0] }
    })
  }

  let path, out, g = grid, off = [0, 0], geo, basis, fw: number, fh: number
  if (route === 'grid') {
    const N0 = grid.x.count, M0 = grid.y.count
    // native cells, sampled on first use (the lock path re-samples on its own lattice), always before any re-sample
    let nat: Cells | null = null
    const native = () => (nat ??= sample(img, grid, wm, 'cells native'))
    if (grid.profile === 'd2') native() // the deconvolution kernel is fitted on the native sample
    let box: Box = [0, 0, N0, M0]
    if (o.trim) { // pixels in background-removed cells are not visible
      const { pixels, visible, toCells } = nativeTrim(native())
      box = toCells(visibleBox(visible, pixels))
      subject ??= memo('trim native', () => describeTrim(box))
    }
    basis = [box[2] - box[0], box[3] - box[1]]
    geo = fitBox(basis[0], basis[1], Tx, Ty, o.fit)
    // D100: a non-integer resample of the cells (a reduction, or a non-integer enlargement) keeps no cell 1:1, so contain
    // fits the picture's shape (the lattice's pixel extent), as Smooth and Nearest do. The cell count's shape differs
    // from it by partial edge cells or slightly non-square cells, which left empty rows or columns. A real difference
    // between the target and the picture still pads, and the integer paths keep the count. Exact art keeps its cells 1:1,
    // and under Trim the box is the subject's own frame, so padding is legitimate there.
    // A target within the lock window of the count on both axes re-solves the lattice at the target instead.
    if (!exact && !o.trim && o.fit === 'contain' && (geo.fw < Tx || geo.fh < Ty)) {
      const pic = fitBox(grid.x.cuts[box[2]] - grid.x.cuts[box[0]], grid.y.cuts[box[3]] - grid.y.cuts[box[1]], Tx, Ty, 'contain')
      const resamples = (n: number, ...ts: number[]) => ts.every((t) => ['reduce', 'nonint'].includes(rowOf(n, t).kind))
      if (rowOf(basis[0], Tx).kind === 'lock' && rowOf(basis[1], Ty).kind === 'lock') { // re-solve the lattice at the target
        gridNotes.push(`fit: ${Tx}x${Ty} is within the lock window of the ${basis[0]}x${basis[1]} cell count; contain gave ${geo.fw}x${geo.fh}`)
        geo = { fw: Tx, fh: Ty, crop: null, warning: null }
      } else if ((pic.fw > geo.fw || pic.fh > geo.fh) && resamples(basis[0], pic.fw, geo.fw) && resamples(basis[1], pic.fh, geo.fh)) {
        gridNotes.push(`fit: the picture's shape gives ${pic.fw}x${pic.fh}; the ${basis[0]}x${basis[1]} cell count's shape gave ${geo.fw}x${geo.fh}`)
        geo = pic
      }
    }
    // D112: keep the native drift cells at uniform whole multiples of the fitted basis.
    const driftScale = grid.base ? cellScale(basis[0], basis[1], Tx, Ty) : 0
    const ownDriftSize = geo.fw === basis[0] && geo.fh === basis[1]
    const finer = o.trim && driftScale >= 2 && memo('trim drift octave', () =>
      finerDriftReading(img, grid.x, grid.y, driftScale, { mask, preset: gen.preset, edges: A.edges }))
    if (grid.base && !ownDriftSize && (driftScale < 2 || finer)) {
      const reason = finer ? 'a finer second-difference lattice supports the requested count'
        : `the requested trimmed ${geo.fw}x${geo.fh} is not a whole multiple of the drift lattice's ${basis[0]}x${basis[1]}`
      const ev = [...grid.base.evidence, `drift: ${reason}; the spectral reading stays`]
      return run({ ...A, grid: { ...grid.base, evidence: ev }, memo: new Map() }, o, subject, observeGrid)
    }
    if (geo.crop) box = [box[0] + geo.crop[0], box[1] + geo.crop[1], box[0] + geo.crop[2], box[1] + geo.crop[3]]
    let src = img, cells: Cells | null = null, m = wm, gmask = mask // cells: the crop's or a relock's; else native()
    if (box[0] || box[1] || box[2] < N0 || box[3] < M0) {
      ({ src, g, cells, wm: m, gmask, off } = cropTo(img, grid, native(), wm, mask, box))
      // the full canvas decided the background; a crop's border is mostly sprite, so re-samples
      // of it (lock/relock) must not re-run the floating-subject guard
      if (bgMode === 'auto' && bgReport.applied) bgMode = true
    }
    fw = geo.fw; fh = geo.fh
    const N = g.x.count, M = g.y.count, base = () => cells ?? native()
    // nx x ny lattice on src (keyed by the cell box src was cropped to) and its sample
    const at = (nx: number, ny: number) => `${box} ${nx}x${ny}`
    const lock = (nx: number, ny: number) => {
      // D98: a drifting lattice (or its crop) at its own count is not solved again
      const L = memo('lock ' + at(nx, ny), () => src === img && (grid.profile === 'aligned' || grid.interiorVerified) && nx === N0 && ny === M0 ? grid
        : g.warp && nx === g.x.count && ny === g.y.count ? g : lockGrid(src, nx, ny, { mask: gmask, preset: gen.preset, profile: grid.profile, edges: src === img ? A.edges : null }))
      lap('grid')
      return L
    }
    // D98: a drifting lattice kept at its own count is the crop of the native cells, which carry the full canvas's
    // background decision; re-sampling the crop would re-gate removal on a border that is mostly subject
    const resample = (nx: number, ny: number) => cells && g.warp && nx === g.x.count && ny === g.y.count ? cells : sample(src, lock(nx, ny), m, 'cells ' + at(nx, ny))
    if (exact && N === fw && M === fh) {
      path = 'exact'
      out = clean(base())
    } else {
      const scale = driftScale >= 2 ? { kind: 'up', k: driftScale } : null
      const rx = scale ?? rowOf(N, fw), ry = scale ?? rowOf(M, fh)
      let kind = rx.kind === ry.kind ? rx.kind : 'nonint', locked = null
      // exact cells are the art itself: a fractional period (lock, or upscale relock) would drop or double rows
      if (exact && (kind === 'lock' || (kind === 'up' && (fw / rx.k !== N || fh / ry.k !== M)))) kind = 'nonint'
      // Also try T when the free count is about half of it (octave error: 2-px art read at 2x cell size).
      else if (!exact && driftScale < 2 && kind !== 'lock' && ((Math.abs(N - fw) <= LOCK_WINDOW * fw && Math.abs(M - fh) <= LOCK_WINDOW * fh) ||
        (Math.abs(2 * N - fw) <= LOCK_WINDOW * fw && Math.abs(2 * M - fh) <= LOCK_WINDOW * fh))) {
        // Judge the lock on edge capture of its elastic cuts vs the free count's elastic lattice on the
        // same image: a drifting source makes a regular T lattice look bad even when T is right.
        const L = lock(fw, fh), F = lock(N, M)
        const ratio = Math.min(L.x.coherence / Math.max(1e-12, F.x.coherence), L.y.coherence / Math.max(1e-12, F.y.coherence))
        const octave = Math.abs(N - fw) > LOCK_WINDOW * fw || Math.abs(M - fh) > LOCK_WINDOW * fh
        // D139: a grid read at twice its cell size has its lines among the finer ones; noise can place those anywhere.
        // Only lines that separate the colours can refuse the finer ones: the coarse grid may be the misplaced one.
        if (ratio >= 0.97 && (!octave || (holdsCuts(L.x, F.x) && holdsCuts(L.y, F.y)) || tonesOf(A, src, F)?.shifted)) {
          if (octave) gridNotes.push(`octave lock: ${N}x${M} -> ${fw}x${fh} (ratio ${Math.round(ratio * 100) / 100})`)
          kind = 'lock'; locked = L
        }
      }
      const shrink = (nat: Indexed) => { // native -> target (Step 8), then the Clean profile's cleanup on the result
        const r = reduceToTarget(nat, fw, fh, { clean: o.cleanup })
        // A merged shade or a native cleanup edit can hide a deliberate cut.
        // Trust only exact, unquantized art before target cleanup.
        const intactPalette = exact && !o.palette && o.colors === 'auto' && !nat.warnings?.length
        if (o.cleanup && intactPalette && nat.w >= fw && nat.h >= fh && (nat.w > fw || nat.h > fh)) {
          const restored = repair(nat, r)
          for (let i = 0; i < restored.length; i++) if (restored[i] !== r.index[i]) {
            r.index[i] = restored[i]
            r.dominance[i] = 1
            changed.restored = (changed.restored ?? 0) + 1
          }
        }
        add(r.changed, 'reduce')
        reduce = { changed: r.steps }
        lap('reduce')
        if (!o.cleanup) return r
        const c = cleanup(r, r, { native: intactPalette && !o.background ? nat : undefined })
        add(c.changed)
        lap('cleanup')
        return c
      }
      if (kind === 'lock') {
        path = 'grid-locked'
        g = locked ?? lock(fw, fh)
        out = clean(resample(fw, fh))
        if (2 * Math.max(Tx, Ty) <= MAX_TARGET && halfDetail(A, out, src, g, 2, o)) warnings.push('finer detail at twice the size')
      } else if (kind === 'reduce') {
        path = 'grid-reduce-k'
        warnings.push('detail reduced')
        out = shrink(clean(base(), undefined, false))
      } else if (kind === 'up') {
        path = 'grid-upscale-k'
        warnings.push('target exceeds native resolution')
        if (g.x.count !== fw / rx.k || g.y.count !== fh / ry.k) {
          g = lock(fw / rx.k, fh / ry.k)
          cells = resample(fw / rx.k, fh / ry.k)
        }
        out = enlarge(A, clean(base()), src, g, rx.k, ry.k, o)
        lap('reduce')
      } else if (o.trim && o.fit === 'contain' && fw >= N && fh >= M) {
        // a trimmed sprite with T > N: never stretch by a non-integer factor (mixels); integer-upscale and pad
        const k = Math.max(1, Math.floor(Math.min(fw / N, fh / M)))
        path = 'grid-upscale-k'
        warnings.push(`target exceeds native resolution: integer upscale x${k}, padded to ${Tx}x${Ty}`)
        out = upscaleInteger(clean(base()), k, k)
        fw = N * k; fh = M * k
        lap('reduce')
      } else {
        path = 'grid-then-resample'
        if (fw < N || fh < M) warnings.push('detail reduced')
        warnings.push('non-integer ratio, approximate')
        if (fw > N || fh > M) warnings.push('target exceeds native resolution')
        out = shrink(clean(base(), undefined, false))
      }
    }
  } else {
    path = route === 'adaptive' ? 'adaptive' : 'illustration' // adaptive: the raster route with content-adaptive labeling (D113)
    warnings.push('approximate')
    let box = [0, 0, W, H] // pixel box
    if (o.trim) {
      let visible: (x: number, y: number) => boolean = () => true
      if (bgMode) { // background before Trim: removal on the 4 x target working lattice of the full canvas
        const sw = Math.min(W, 4 * Tx), sh = Math.min(H, 4 * Ty)
        const ac = areaCells(img, sw, sh)
        const c = removeBackground(ac, bgColors, { mode: bgMode, tolerance: (B as NormalizedBackground).tolerance, connectivity: (B as NormalizedBackground).connectivity, field: fieldOf(ac, boxUV([0, 0, W, H], sw, sh)) })
        if (c.background!.applied) {
          const gone = c.removed!
          visible = (x: number, y: number) => !gone[Math.floor(((2 * y + 1) * sh) / (2 * H)) * sw + Math.floor(((2 * x + 1) * sw) / (2 * W))]
        }
      }
      box = visibleBox(visible)
      // the full canvas decided the background; the crop's border is mostly subject
      if (bgMode === 'auto' && (box[0] || box[1] || box[2] < W || box[3] < H)) bgMode = true
    }
    basis = [box[2] - box[0], box[3] - box[1]]
    geo = fitPicture(A.fitGrid, basis[0], basis[1], o)
    if (geo.crop) box = [box[0] + geo.crop[0], box[1] + geo.crop[1], box[0] + geo.crop[2], box[1] + geo.crop[3]]
    const src = box[0] || box[1] || box[2] < W || box[3] < H ? cropImage(img, ...box as Box) : img
    fw = geo.fw; fh = geo.fh
    areas = areasAt(Math.min(src.width / fw, src.height / fh))
    // Keying and trim need unmixed colors. Require a larger footprint for cutouts
    // so near-native sprite reductions retain their original selector.
    const large = src.width >= 12 * fw && src.height >= 12 * fh
    // D109: Clean only. D110: cutouts only; opaque pictures take the source-colour path (heavyOpaque).
    const cutout = o.cleanup && !hasGrid && !B && !o.trim && large &&
      memo('cutout', () => !limitedPalette(src) && rasterKind(src) === 'cutout')
    // Smooth and Adaptive share the working image, ridge map and selection.
    // Past 256 x 256 the working image is too large to keep between styles.
    const area = () => workingImage(src, fw, fh)
    const working = () => fw * fh <= 65536 ? memo(`working ${box} ${fw}x${fh}`, area) : area()
    const ridgeOf = ({ lab, A }: ReturnType<typeof workingImage>) => memo(`ridges ${box} ${fw}x${fh}`, () => ridges(lab, A, fw, fh))
    const smooth = (work?: ReturnType<typeof workingImage>) => memo(`raster ${box} ${fw}x${fh} ${cutout}`, () => {
      const input = work ?? working()
      return dropBg(smoothCells(input, src, fw, fh, cutout, ridgeOf(input)), boxUV(box, fw, fh))
    })
    const adaptive = () => {
      const work = working(), selected = smooth(work)
      const palette = () => buildPalette(selected, { colors: o.colors, palette: o.palette, areas })
      // Adaptive always builds a regular palette. An exact Auto palette used for Smooth can differ.
      const shared = !exact || !!o.palette || o.colors !== 'auto'
      return adaptiveToTarget(src, work, selected, fw, fh, ridgeOf(work), () => shared ? memo(selected, palette) : palette())
    }
    const cells = heavy ? sampleHeavyOpaque(src, fw, fh)
      : noteBg(route === 'adaptive' ? memo(`adaptive ${box} ${fw}x${fh}`, adaptive) : smooth())
    const fallback = (cells as Cells & { fallback?: string }).fallback
    if (fallback) warnings.push(`adaptive labeling skipped (${fallback}): used the Smooth selection`)
    lap('sample')
    out = clean(cells, heavy ? 'heavy' : cutout ? 'cutout' : undefined)
  }
  if (geo.warning) warnings.push(geo.warning)

  // 9: place into the target canvas; 10: render, validate, report.
  const ox = (Tx - fw) >> 1, oy = (Ty - fh) >> 1
  if (fw !== Tx || fh !== Ty) out = place(out, Tx, Ty, ox, oy)
  const image = indexedToImage(out)
  const allowed = o.palette ? o.palette.length / 3 : o.colors === 'auto' ? null : o.colors
  const colors = validate(image, out, allowed)
  if (subject) {
    trim.box = subject.box ?? trim.box
    trim.cells = subject.cells
  }
  lap('render')
  const report = {
    input: inputReport(W, H, o),
    generator: generatorReport(gen),
    grid: withNotes(kernelEvidence(gridReport(grid, g, off), route === 'grid' && A.kernel), gridNotes),
    route, path, trim,
    fit: { mode: o.fit, anchor: 'center', basis, basisUnit: route === 'grid' ? 'cells' : 'px', crop: geo.crop, resized: [fw, fh], offset: [ox, oy] },
    background: bgReport,
    cleanup: { profile: o.cleanup ? CLEAN_PROFILE : null, changed },
    reduce,
    alphaPolicy: ALPHA_POLICY,
    output: { width: Tx, height: Ty, colors, colorsAllowed: allowed, transparent: out.index.some((k: number) => k < 0) },
    recipe: recipeOf(o),
    warnings, timingsMs,
  }
  if (route === 'grid') observeGrid?.(g)
  return { image, indexed: out, report }
}

/** PRO-NOOP: target equals the source and no stage is requested. */
const isNoop = (img: Image, o: NormalizedOptions, perCandidate = false) => o.targetW === img.width && o.targetH === img.height && !o.trim && !o.background &&
  o.colors === 'auto' && !o.palette && !o.manualPeriod && (perCandidate || (!o.cleanup && o.route === 'auto'))

/** Original: the unchanged decoded source without a target (independent of the 1024 px target limit), else the
 * source resized to targetW x targetH with fit (D78). The colour limit applies (D76/D77); grid and tools do not. */
export function originalStyle(img: Image, meta: Options = {}): Candidate {
  checkImage(img)
  const { format, decode, strict, orientation, warnings, colors, targetW = null, targetH = null, fit = 'contain' } = meta
  const o = normalize({ format, decode, strict, orientation, warnings, colors: colors ?? 'auto', targetW, targetH, fit }, false)
  return { id: 'original', ...(targetW == null && targetH == null ? identity(img, { ...o, targetW: img.width, targetH: img.height }) : resized(img, o)) }
}

/** D78: a plain resize (resize.ts: area when reducing, bilinear when enlarging), placed like Nearest. */
function resized(img: Image, o: NormalizedOptions, lattice?: Grid) {
  const width = o.targetW ?? img.width, height = o.targetH ?? img.height
  o = { ...o, targetW: width, targetH: height }
  const geo = lattice ? fitPicture(lattice, img.width, img.height, o) : fitBox(img.width, img.height, width, height, o.fit)
  if (width === img.width && height === img.height && !geo.crop) return identity(img, o)
  const part = resizeImage(img, geo.fw, geo.fh, geo.crop as Box | null)
  const ox = (width - geo.fw) >> 1, oy = (height - geo.fh) >> 1, data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < geo.fh; y++) data.set(part.data.subarray(y * geo.fw * 4, (y + 1) * geo.fw * 4), ((y + oy) * width + ox) * 4)
  return directResult(img, o, { width, height, data }, geo, undefined, 'resize')
}

function identity(img: Image, o: NormalizedOptions) {
  return directResult(img, o, { width: img.width, height: img.height, data: new Uint8ClampedArray(canonicalize(img).data) })
}

// Aseprite convention: map from the origin, multiplying by the source step
// before flooring. Do not add a half-pixel offset or blend neighbouring samples.
function nearest(img: Image, o: NormalizedOptions, lattice?: Grid, grid?: Grid) {
  const width = o.targetW!, height = o.targetH!, data = new Uint8ClampedArray(width * height * 4)
  const geo = lattice ? fitPicture(lattice, img.width, img.height, o) : fitBox(img.width, img.height, width, height, o.fit)
  const { fw, fh } = geo, [x0, y0, x1, y1] = geo.crop ?? [0, 0, img.width, img.height]
  const ox = (width - fw) >> 1, oy = (height - fh) >> 1
  const dx = (x1 - x0) / fw, dy = (y1 - y0) / fh
  for (let y = 0; y < fh; y++) {
    const sy = y0 + Math.floor(y * dy)
    for (let x = 0; x < fw; x++) {
      const sx = x0 + Math.floor(x * dx)
      const src = 4 * (sy * img.width + sx), dst = 4 * ((y + oy) * width + x + ox)
      for (let k = 0; k < 4; k++) data[dst + k] = img.data[src + k]
    }
  }
  return directResult(img, o, { width, height, data }, geo, grid)
}

/** D114: longest side of the lattice that finds the background for the direct resizes, unless the output is larger. */
const CUTOUT_SIDE = 512

/**
 * D114: the source with its background made transparent, for the direct resizes. Removing before resizing keeps
 * Bilinear's soft edges free of background colour (the resize is alpha-weighted) and gives Nearest the same cutout.
 * The caller has already seen a processed style accept the removal, so only the looser gate of mode true applies.
 */
function cutBackground(A: Analysis, o: NormalizedOptions) {
  const { img } = A, W = img.width, H = img.height, B = o.background as NormalizedBackground, key = B.mode === 'key'
  const k = Math.min(1, Math.max(CUTOUT_SIDE, o.targetW!, o.targetH!) / Math.max(W, H))
  const w = Math.max(1, Math.round(W * k)), h = Math.max(1, Math.round(H * k))
  let colors = A.bg.bg, field: Float32Array | null = null
  if (key) { colors = new Float32Array(3); srgbToOklab(...B.key!, colors, 0) }
  else if (A.bg.surface) {
    field = new Float32Array(w * h * 3)
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) surfaceAt(A.bg.surface, (i + 0.5) / w, (j + 0.5) / h, field, (j * w + i) * 3)
  }
  const cells = removeBackground(areaCells(img, w, h), colors, { mode: key ? 'key' : true, tolerance: B.tolerance, connectivity: B.connectivity, field })
  const { haloChanged: _, ...found } = cells.background
  if (!found.applied) return { image: img, found }
  const gone = (cells as { removed?: Uint8Array }).removed!, data = new Uint8ClampedArray(img.data)
  // Nearest would copy blended edge pixels whole. Peel them, but never as much as half an output pixel, and never from exactly enlarged art.
  if (A.grid.class !== 'exact' || A.grid.x.period === 1) peelBlends(cells, gone, colors!, field, Math.min(3, Math.ceil(Math.min(w / o.targetW!, h / o.targetH!) / 2) - 1))
  for (let y = 0; y < H; y++) {
    const row = Math.floor(((2 * y + 1) * h) / (2 * H)) * w
    for (let x = 0; x < W; x++) if (gone[row + Math.floor(((2 * x + 1) * w) / (2 * W))]) data.fill(0, (y * W + x) * 4, (y * W + x) * 4 + 4)
  }
  return { image: { width: W, height: H, data }, found }
}

const LIMIT_SHAPE = 1 << 18

/** D76/D77: identity and nearest both own their output buffer. Apply Binary(128) in place.
 * Sample visible pixels in scan order, varying the offset within each equal-population
 * interval so periodic textures cannot lock the sampler onto one row or column. */
function limitColors(image: Image, limit: number) {
  const d = image.data, seen = new Set<number>()
  let visible = 0
  for (let q = 0; q < d.length; q += 4) {
    if (d[q + 3] < 128) { d[q] = d[q + 1] = d[q + 2] = d[q + 3] = 0; continue }
    d[q + 3] = 255
    visible++
    if (seen.size <= limit) seen.add((d[q] << 16) | (d[q + 1] << 8) | d[q + 2])
  }
  if (seen.size <= limit) return { image, colors: seen.size, warnings: [] }

  const n = Math.min(visible, LIMIT_SHAPE)
  const lab = new Float32Array(n * 3), rgb = new Int32Array(n)
  // The high bits of a multiplicative hash give a deterministic fraction in [0,1).
  const pick = (i: number) => {
    const start = Math.floor(i * visible / n), end = Math.floor((i + 1) * visible / n)
    return start + Math.floor((Math.imul(i, 0x9e3779b1) >>> 0) / 2 ** 32 * (end - start))
  }
  let next = pick(0), rank = 0
  for (let q = 0, i = 0; q < d.length && i < n; q += 4) {
    if (!d[q + 3] || rank++ !== next) continue
    srgbToOklab(d[q], d[q + 1], d[q + 2], lab, i * 3)
    rgb[i] = (d[q] << 16) | (d[q + 1] << 8) | d[q + 2]
    next = pick(++i)
  }
  const cells: Cells = { w: n, h: 1, lab, alpha: new Uint8Array(n).fill(1), rgb, dominance: new Float32Array(0) }
  const ix = buildPalette(cells, { colors: limit })
  // Keep the shared palette's cluster assignments on unsampled (small) images.
  // For larger images snap all pixels alike, including repeats of the sampled colours.
  const P = toe(ix.palette), t = new Float32Array(3)
  for (let q = 0, i = 0; q < d.length; q += 4) {
    if (!d[q + 3]) continue
    let k: number
    if (visible === n) k = ix.index[i++]
    else {
      srgbToOklab(d[q], d[q + 1], d[q + 2], t)
      k = nearestEntry(P, P.length / 3, toeL(t[0]), t[1], t[2])
    }
    d[q] = ix.rgb[3 * k]; d[q + 1] = ix.rgb[3 * k + 1]; d[q + 2] = ix.rgb[3 * k + 2]
  }
  return { image, colors: validate(image, ix, limit), warnings: ix.warnings ?? [] }
}

function directResult(img: Image, o: NormalizedOptions, image: Image, geo?: ReturnType<typeof fitBox>, grid?: Grid, path = geo ? 'nearest' : 'noop') {
  const fw = geo?.fw ?? img.width, fh = geo?.fh ?? img.height
  const limited = o.colors === 'auto' ? null : limitColors(image, o.colors)
  if (limited) image = limited.image
  let transparent = false
  for (let p = 3; p < image.data.length && !transparent; p += 4) transparent = image.data[p] < 255
  return {
    image, indexed: null,
    report: {
      input: inputReport(img.width, img.height, o),
      generator: null,
      // Keep the source grid overlay when Faithful deduplicates into Nearest.
      ...(grid ? { grid: gridReport(grid, grid, [0, 0]), route: 'grid' as const } : { grid: null, route: null }),
      path, trim: { enabled: false, tau: 0, comparison: '>', box: null } as ReturnType<typeof run>['report']['trim'],
      fit: { mode: o.fit, anchor: 'center', basis: grid ? [fw, fh] : [img.width, img.height], basisUnit: grid ? 'cells' : 'px', crop: geo?.crop ?? null, resized: [fw, fh], offset: [(image.width - fw) >> 1, (image.height - fh) >> 1] },
      background: { mode: false, estimate: null, applied: false, reason: 'off', removed: 0, specks: 0, connectivity: null, metric: null, tolerance: null, comparison: null, halo: { enabled: false, changed: 0 } } as ReturnType<typeof run>['report']['background'],
      cleanup: { profile: null, changed: {} as Record<string, number> }, alphaPolicy: limited ? ALPHA_POLICY : null,
      output: { width: image.width, height: image.height, colors: limited?.colors ?? null, colorsAllowed: limited ? o.colors as number : null, transparent },
      recipe: { ...recipeOf({ ...o, cleanup: false }), alphaPolicy: limited ? ALPHA_POLICY : 'Preserve' },
      warnings: [...(o.warnings ?? []), ...(geo?.warning ? [geo.warning] : []), ...(limited?.warnings ?? [])], timingsMs: {},
    },
  }
}

/** D79: below this mean cell dominance an opaque lattice is coarser than the art (its cells mix colours). */
const FALLBACK_DOM = 0.8

/**
 * D79: an opaque source read on an opaque lattice whose cells mix several colours is a genuine coarse
 * reduction: every output at this target is an approximation. Measured: proc-ui/bicubic-x8 (0.54) and
 * onebit-td/native (0.73) both lose exact-colour fidelity under the raster route (0.535 -> 0.352 and
 * 0.887 -> 0.702 emSnap), while uniform cells (>= 0.85) gain (0.518 -> 1.000 on gen-lines/nonint56).
 */
function coarseMixedLattice(A: Analysis, g: { native: number[]; cuts: { x: number[]; y: number[] } }) {
  const d = A.img.data
  for (let p = 3; p < d.length; p += 4) if (d[p] < 128) return false
  const grid = { x: { count: g.native[0], cuts: Float64Array.from(g.cuts.x) }, y: { count: g.native[1], cuts: Float64Array.from(g.cuts.y) } } as unknown as Grid
  const c = sampleCells(A.img, grid)
  const n = c.w * c.h
  if (!n) return false
  let sum = 0
  for (let i = 0; i < n; i++) {
    if (!c.alpha[i]) return false
    sum += c.dominance[i]
  }
  return sum / n < FALLBACK_DOM
}

/**
 * D79: a style must never come out blank for a visible subject. A grid-route reduction can lose every
 * pixel or every colour when the lattice is coarse or wrong (its cell insets then hold no opaque pixel
 * and its means collapse to the backdrop), and Clean can erase the last rare colour. Render the raster
 * route for that style instead (Clean retries without the profile), which keeps the subject.
 */
function keepSubject(A: Analysis, o: NormalizedOptions, r: ReturnType<typeof run>): ReturnType<typeof run> {
  const route = r.report.route
  if (o.manualPeriod || (route !== 'grid' && !o.cleanup) || !r.indexed) return r // a user grid is explicit
  const shown = visibleSummary(r.indexed.index)
  if (shown.pixels && shown.many) return r
  const src = sourceSummary(A.img.data)
  if (!src.pixels || (shown.pixels && !src.many)) return r
  if (route === 'grid' && r.report.grid && coarseMixedLattice(A, r.report.grid)) return r
  const tried = new Set<string>()
  for (const cleanupAlt of o.cleanup ? [true, false] : [false]) {
    const key = `raster ${cleanupAlt}`
    if (key === `${route} ${o.cleanup}` || tried.has(key)) continue
    tried.add(key)
    const alt = run(A, { ...o, route: 'raster', cleanup: cleanupAlt })
    const kept = alt.indexed ? visibleSummary(alt.indexed.index) : { pixels: 0, many: false }
    if (!kept.pixels || (src.many && !kept.many)) continue
    return { ...alt, report: {
      ...alt.report,
      path: 'fallback-raster',
      warnings: [...alt.report.warnings, 'grid route refused: the reduction had no visible subject, used raster'],
    } }
  }
  return r
}

/** D139: at least three quarters of the coarse lines lie within a quarter of a fine cell of a fine line. */
function holdsCuts(fine: Grid['x'], coarse: Grid['x']) {
  let held = 0
  for (let i = 1, j = 0; i < coarse.cuts.length - 1; i++) {
    const at = coarse.cuts[i]
    while (j + 1 < fine.cuts.length && Math.abs(fine.cuts[j + 1] - at) <= Math.abs(fine.cuts[j] - at)) j++
    if (Math.abs(fine.cuts[j] - at) <= fine.period / 4) held++
  }
  return held >= 0.75 * (coarse.cuts.length - 2)
}

/** Every style reads the same quarters. */
function tonesOf(A: Analysis, src: Image, grid: Grid) {
  let tones = A.memo.get(grid) as ReturnType<typeof quarterTones> | undefined
  if (tones === undefined) A.memo.set(grid, (tones = quarterTones(src, grid)))
  return tones
}

function halfDetail(A: Analysis, cells: Indexed, src: Image, grid: Grid, k: number, o: NormalizedOptions) {
  if (k % 2 || o.trim || o.background || grid.profile === 'd2') return null
  const tones = tonesOf(A, src, grid)
  return tones && quarterDetail(cells, tones, o.cleanup)
}

/** Enlarge cells by whole factors, with the half-size detail of the source where it has any (D131). */
function enlarge(A: Analysis, cells: Indexed, src: Image, grid: Grid, kx: number, ky: number, o: NormalizedOptions) {
  const fine = kx === ky ? halfDetail(A, cells, src, grid, kx, o) : null
  return fine ? upscaleInteger(fine, kx / 2, ky / 2) : upscaleInteger(cells, kx, ky)
}

/** Use the same locks, palette and cleanup as the 1× request before duplicating its output. */
function renderStyle(A: Analysis, o: NormalizedOptions): ReturnType<typeof run> {
  let enlargedGrid: Grid | undefined
  const render = () => keepSubject(A, o, run(A, o, undefined, g => { enlargedGrid = g }))
  const { grid } = A
  if (o.route === 'raster' || o.manualPeriod || grid.class === 'exact' || grid.class === 'none' || grid.warp || grid.interiorVerified) return render()
  const targetW = o.targetW!, targetH = o.targetH!
  if (gcd(targetW, targetH) < 2 || (!o.trim && targetW === A.img.width && targetH === A.img.height)) return render()
  let rendered: ReturnType<typeof run> | undefined, ownGrid = grid, nativeW: number, nativeH: number
  if (o.trim) {
    rendered = render()
    const cells = rendered.report.trim.cells
    if (!cells) return rendered
    nativeW = cells[0]; nativeH = cells[1]
  } else {
    // A clear lattice at the requested (finer) count must keep its own cells.
    if (grid.class === 'grid' && grid.profile !== 'aligned' && grid.x.count === targetW && grid.y.count === targetH) return render()
    const free = A.readGrid()
    if (free.class === 'exact' || free.class === 'none' || free.warp) return render()
    nativeW = free.x.count; nativeH = free.y.count
    ownGrid = free
  }
  const scale = cellScale(nativeW, nativeH, targetW, targetH)
  if (scale < 2) return rendered ?? render()
  rendered ??= render()
  // The existing octave lock can recover real detail at the requested count.
  if (rendered.report.path === 'grid-locked') return rendered
  const { img, mask, gen, edges } = A
  // A soft matte can shift the lock on the subject's crop and erase source details at its border.
  if (o.trim && grid.class === 'grid' && img.data.some((v, p) => (p & 3) === 3 && v > 0 && v < 255)) return rendered
  const read = o.trim ? A.readGrid(grid.x.count * scale, grid.y.count * scale) : grid
  if ((read.class === 'grid' && read.profile !== 'aligned' && read.x.count === ownGrid.x.count * scale && read.y.count === ownGrid.y.count * scale) ||
      finerDriftReading(img, ownGrid.x, ownGrid.y, scale, { mask, preset: gen.preset, edges })) return rendered
  const nativeOpts = { ...o, targetW: nativeW, targetH: nativeH }
  if (!o.trim) {
    ownGrid = A.readGrid(nativeW, nativeH)
    if (!o.background && !mask) ownGrid = alignRequestedGrid(img, ownGrid, nativeW, nativeH) ?? ownGrid
  }
  const native = { ...A, grid: ownGrid, fitGrid: ownGrid, kernel: undefined, memo: new Map() }
  let lockedGrid: Grid | undefined
  const r = keepSubject(native, nativeOpts, run(native, nativeOpts, undefined, g => { lockedGrid = g }))
  if (r.report.route !== 'grid' || !r.report.output.colors) return rendered
  // A full-canvas lock can lose edge capture when it replaces partial border cells.
  if (!o.trim && enlargedGrid && lockedGrid &&
      (lockedGrid.x.coherence < 0.9 * enlargedGrid.x.coherence || lockedGrid.y.coherence < 0.9 * enlargedGrid.y.coherence)) return rendered
  const indexed = lockedGrid ? enlarge(A, r.indexed, img, lockedGrid, scale, scale, o) : upscaleInteger(r.indexed, scale, scale)
  return {
    indexed, image: indexedToImage(indexed),
    report: {
      ...r.report,
      path: 'grid-upscale-k',
      fit: { ...r.report.fit, resized: r.report.fit.resized.map(v => v * scale), offset: r.report.fit.offset.map(v => v * scale) },
      output: { ...r.report.output, width: targetW, height: targetH },
      recipe: recipeOf(o), warnings: [...r.report.warnings, 'target exceeds native resolution'],
    },
  }
}

/**
 * convert(img, opts, bytes?) -> { image, indexed, report }.
 * opts: targetW, targetH (required integers 1..1024), trim = false, fit = 'contain' | 'stretch' |
 *       'cover' (anchor center; on the grid route contain fits a resampled lattice to the picture's shape and
 *       re-solves a lattice within its lock window at the target, D100), route = 'auto' | 'grid' | 'raster',
 *       cleanup = false (true = the Clean profile `ai-sprite-crisp/17`), background = false | 'auto' | { key: [r,g,b], tolerance
 *       = 0.03, connectivity = 4 | 8 }, halo = false, colors = 'auto' | 1..256, palette? ([r,g,b]
 *       entries), manualPeriod? [px, py], format?/decode?/strict?/orientation?/warnings? (decodeImage
 *       passthrough: report.input, decode warnings lead report.warnings).
 * Throws PixilateError: 'invalid-input', 'empty-visible-region', 'algorithm-budget-exceeded',
 * 'internal-invariant'. `indexed` is null on the identity (noop) path.
 */
export function convert(img: Image, opts: Options = {}, bytes: Uint8Array | null = null) {
  checkImage(img)
  const o = normalize(opts)
  if (isNoop(img, o)) return identity(img, o)
  const A = analysis(img, o, bytes)
  return renderStyle(A, o)
}

const sameImage = (a: Image, b: Image) => a.width === b.width && a.height === b.height && a.data.every((v, i) => v === b.data[i])

// ---- Recommendation: evidence-based rule table on the analysis and the candidate outputs ----
// Constants measured on the procedural bench and extra procedural sets (OBSERVED).
const REC_RAMP = 0.15 // smooth-upscale evidence: rampShare threshold (same as the d2 fallback)
const REC_OFF = 2 // lattice vs fitted target cells >= 2x off on an axis: the lattice disagrees with the target
const REC_REDUCE = 1.25 // min(basis / resized) >= this is a reduction; Clean is never recommended there
const REC_WEAK_CELL = 5 // D107: a weak lattice's cells must be at least this many px for Faithful
const REC_WEAK_EDGE = 0.2, REC_WEAK_COUNT = 96 // D132: ...and, below this many cells on an axis, an accepted drift reading or at least this edge support on both axes
const AREA_PERIOD = 3.75 // D137: source pixels a cell must span for small separately drawn areas to count
const REC_TIE = 0.01 // D107: ...and not exactly half a cell (rounding aside) left over at both borders of an axis
const REC_AGREE = 97 // percent of union-opaque output pixels on which grid and clean agree (light touch)
const REC_SAME2 = 0.05 * 0.05 // squared raw OKLab distance for "same colour" in the agreement count
const REC_COV = 0.03 // Clean may lower outline coverage by at most this
// D55: a grid output whose noise orphans (orphans.js Q4 NOISE, as scripts/score.mjs) are >= this share of its
// opaque pixels is AI mixel noise; Clean may then change more, down to REC_AGREE_NOISY % agreement
const REC_NOISE = 0.04
const REC_NOISE_MIN = 12 // D63: and at least this many noise-orphan pixels (on tiny sprites one pixel decides)
const REC_AGREE_NOISY = 90

/** Union-opaque pixels (alpha >= 128 in either) n, and those opaque in both with OKLab distance < 0.05. */
function outputAgreement(A: Image, B: Image) {
  const a = new Float64Array(3), b = new Float64Array(3), d = A.data, e = B.data
  let n = 0, same = 0
  for (let p = 0; p < d.length; p += 4) {
    const oa = d[p + 3] >= 128, ob = e[p + 3] >= 128
    if (!oa && !ob) continue
    n++
    if (!oa || !ob) continue
    srgbToOklab(d[p], d[p + 1], d[p + 2], a, 0); srgbToOklab(e[p], e[p + 1], e[p + 2], b, 0)
    const dl = a[0] - b[0], da = a[1] - b[1], db = a[2] - b[2]
    if (dl * dl + da * da + db * db < REC_SAME2) same++
  }
  return { n, same }
}

/**
 * Outline coverage (quality metrics Q11, simplified): boundary = opaque pixels with a transparent or
 * out-of-image N4 neighbour; one counts 1 when its OKLab L <= the mean L of its opaque non-boundary N4
 * neighbours - 0.05, and 0.5 when it has none. null when the output is fully opaque or fully transparent.
 */
function outlineCoverage(img: Image) {
  const { width: w, height: h, data: d } = img
  const op = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3] >= 128
  let opaque = 0
  for (let p = 3; p < d.length; p += 4) if (d[p] >= 128) opaque++
  if (opaque === w * h || opaque === 0) return null
  const B = new Uint8Array(w * h), L = new Float64Array(w * h), t = new Float64Array(3)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!op(x, y)) continue
    const q = (y * w + x) * 4
    srgbToOklab(d[q], d[q + 1], d[q + 2], t, 0); L[y * w + x] = t[0]
    if (!op(x - 1, y) || !op(x + 1, y) || !op(x, y - 1) || !op(x, y + 1)) B[y * w + x] = 1
  }
  let nb = 0, ol = 0
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!B[y * w + x]) continue
    let s = 0, n = 0
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (op(x + dx, y + dy) && !B[(y + dy) * w + x + dx]) { s += L[(y + dy) * w + x + dx]; n++ }
    nb++
    if (n && L[y * w + x] <= s / n - 0.05) ol++
    else if (!n) ol += 0.5
  }
  return nb ? ol / nb : null
}

function rasterKind({ data }: Image) {
  const bins = new Uint8Array(4096)
  let count = 0, clear = 0, opaque = true
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] !== 255) opaque = false
    if (data[i + 3] < 128) { clear++; continue }
    const key = (data[i] >> 4) * 256 + (data[i + 1] >> 4) * 16 + (data[i + 2] >> 4)
    if (!bins[key]) { bins[key] = 1; count++ }
  }
  if (count <= 64) return false
  return opaque ? 'opaque' : clear * 4 >= data.length * 0.05 && 'cutout'
}

/** D105, D106, D110: the sizes, options and pictures on which Clean picks source colours: from 6x without a grid, above 16x with one. */
function heavyOpaque(img: Image, grid: Grid, o: NormalizedOptions) {
  if (o.background || o.trim || o.manualPeriod || grid.class === 'exact') return false
  const { fw, fh, crop } = fitBox(img.width, img.height, o.targetW!, o.targetH!, o.fit)
  const w = crop ? crop[2] - crop[0] : img.width, h = crop ? crop[3] - crop[1] : img.height
  // Near its own size, or at half of it, a clear lattice still maps cells to pixels: keep that route (D106).
  const rows = [rowOf(grid.x.count, fw), rowOf(grid.y.count, fh)]
  const aligned = rows.every(r => r.kind === 'lock') || (grid.class === 'grid' && rows.every(r => r.kind === 'reduce' && r.k === 2))
  return (grid.class === 'none' ? w >= 6 * fw && h >= 6 * fh : w > 16 * fw && h > 16 * fh && grid.x.count > fw && grid.y.count > fh && !aligned) &&
    !limitedPalette(img) && rasterKind(img) === 'opaque'
}

function limitedPalette(img: Image) {
  const colors = new Set<number>()
  for (let i = 0; i < img.data.length; i += 4) {
    const alpha = img.data[i + 3]
    if (!alpha) continue
    if (alpha !== 255) return false
    colors.add((img.data[i] << 16) | (img.data[i + 1] << 8) | img.data[i + 2])
    if (colors.size > 256) return false
  }
  return colors.size > 0
}

/** Rule table -> { id, rule, evidence }; the first matching rule wins. */
function recommend(A: Analysis, cls: Grid["class"], candidates: Candidate[], alias: Record<string, string>, original: boolean, o: NormalizedOptions) {
  const r1 = (v: number) => Math.round(v * 10) / 10, r2 = (v: number|null) => Math.round(v! * 100) / 100
  if (original) return { id: 'original', rule: 'identity', evidence: 'recommended original: the target equals the source and no stage is requested' }
  // D66: a user-set grid (manualPeriod) on a none/weak lattice skips the no-grid and off-target smooth rules; the
  // grid/Clean choice below still runs, and convertCandidates reports it as rule 'manual-grid'
  const trim = !!o.trim, vouched = !!o.manualPeriod && (cls === 'none' || cls === 'weak'), weak = !vouched && cls === 'weak'
  // D104, D110: there Clean picks real source colours (D105), and blind raters preferred it to Smooth. Not on
  // a clear grid (D106), where the blind raters agreed on no style
  if (alias.clean && (cls === 'none' || cls === 'weak') && heavyOpaque(A.img, A.grid, o))
    return { id: 'clean', rule: 'heavy-clean', evidence: `recommended clean: an opaque picture much larger than the target (grid class ${cls})` }
  if (!vouched && cls === 'none') return { id: 'smooth', rule: 'no-grid', evidence: `recommended smooth: grid class ${cls}` }
  if (cls === 'exact' && A.grid.confidence === 1) return { id: 'grid', rule: 'exact', evidence: 'recommended grid: exact grid' }
  const gc = candidates.find((c) => c.id === alias.grid)
  if (!gc && weak) return { id: 'smooth', rule: 'no-grid', evidence: `recommended smooth: grid class ${cls}` }
  if (!gc) return { id: alias.clean ? 'clean' : 'smooth', rule: 'grid-failed', evidence: 'recommended fallback: the grid candidate failed' }
  const [bw, bh] = gc.report.fit.basis, [fw, fh] = gc.report.fit.resized, own = gc.report.path === 'grid-locked' && !trim // one cell per pixel: the lattice's own size or its lock window
  // D107: a weak lattice gets Faithful only at exactly its own size (the suggested size; a weak count is not trusted
  // within the lock window), on the untrimmed frame, with cells of at least REC_WEAK_CELL px and both axes confirmed
  if (weak) {
    const cell = Math.min(A.grid.x.period, A.grid.y.period), edge = Math.min(A.grid.x.support ?? 0, A.grid.y.support ?? 0)
    const drift = A.grid.evidence.some((e) => e.startsWith('drift: accepted')) // D98 checked flat, even cells on both axes
    // equal halves left over at both borders: mergeSlivers drops the smaller one, so a tie is decided by order alone, and
    // the wrong pick shifts the picture by one cell
    const { period, phase } = gc.report.grid!, half = (v: number, p: number) => Math.abs((v % p) / p - 0.5) <= REC_TIE
    const tie = [A.img.width, A.img.height].some((len, a) => half(phase[a], period[a]) && half(len - phase[a], period[a]))
    const why = trim ? 'Trim is on' : !own || bw !== fw || bh !== fh ? `the ${fw}x${fh} target is not the ${bw}x${bh} lattice`
      : cell < REC_WEAK_CELL ? `cells of ${r2(cell)} px < ${REC_WEAK_CELL}`
      : !drift && edge < REC_WEAK_EDGE && Math.min(bw, bh) < REC_WEAK_COUNT ? `edge support ${r2(edge)} < ${REC_WEAK_EDGE} on fewer than ${REC_WEAK_COUNT} cells without an accepted drift reading`
      : tie ? 'half a cell is left over at both borders, so its position is a tie' : null
    if (why) return { id: 'smooth', rule: 'no-grid', evidence: `recommended smooth: grid class weak and ${why}` }
    return { id: 'grid', rule: 'weak-grid', evidence: `recommended grid: the weak ${bw}x${bh} lattice at its own size (cells ${r2(cell)} px)` }
  }
  const off = Math.max(bw / fw, fw / bw, bh / fh, fh / bh), red = Math.min(bw / fw, bh / fh)
  const ramp = A.ramp ?? rampShare(A.img), d2 = A.grid.profile === 'd2'
  if (!vouched && ramp >= REC_RAMP && !d2 && off >= REC_OFF)
    return { id: 'smooth', rule: 'smooth-upscale-off-target', evidence: `recommended smooth: smooth-upscale evidence (ramp share ${r2(ramp)} >= ${REC_RAMP}) and the ${bw}x${bh} lattice is ${r1(off)}x off the ${fw}x${fh} target` }
  const cc = alias.clean !== alias.grid ? candidates.find((c) => c.id === alias.clean) : null
  if (cc && !d2 && red < REC_REDUCE) {
    const { n, same } = outputAgreement(gc.image, cc.image), agreeOk = same * 100 >= REC_AGREE * n
    const cg = outlineCoverage(gc.image), ccv = outlineCoverage(cc.image), covOk = cg === null || ccv === null || ccv >= cg - REC_COV
    const pct = n ? (100 * same) / n : 100, outline = cg === null ? 'n/a' : `kept ${r2(ccv)} vs ${r2(cg)}`
    if (agreeOk && covOk)
      return { id: 'clean', rule: 'light-touch-clean', evidence: `recommended clean: light touch (agreement ${r1(pct)} % >= ${REC_AGREE} %, outline ${outline})` }
    let noise = null, noisePx = 0 // the grid output's noise-orphan share and count, only where it can decide
    if (covOk && same * 100 >= REC_AGREE_NOISY * n) { const ix = indexImage(gc.image); noisePx = ix.opaque ? q4(ix).noise : 0; noise = ix.opaque ? noisePx / ix.opaque : 0 }
    if (noise! >= REC_NOISE && noisePx >= REC_NOISE_MIN) // null (not measured) never passes
      return { id: 'clean', rule: 'noisy-grid-clean', evidence: `recommended clean: noisy grid (noise orphans ${r1(100 * noise!)} % of opaque >= ${100 * REC_NOISE} %, ${noisePx} px >= ${REC_NOISE_MIN}, agreement ${r1(pct)} % >= ${REC_AGREE_NOISY} %, outline ${outline})` }
    // D108: at a confident lattice's own size Clean, within the noisy-grid gates (outline coverage kept, agreement >=
    // REC_AGREE_NOISY %, at least REC_NOISE_MIN noise-orphan pixels to tidy), so it does not delete content
    if (own && cls === 'grid' && noise !== null && noisePx >= REC_NOISE_MIN)
      return { id: 'clean', rule: 'own-size-clean', evidence: `recommended clean: the ${bw}x${bh} lattice at its own size (noise orphans ${noisePx} px >= ${REC_NOISE_MIN}, agreement ${r1(pct)} % >= ${REC_AGREE_NOISY} %, outline ${outline})` }
    const why = noise === null ? '' : noise >= REC_NOISE ? `; noise orphans ${r1(100 * noise)} % but ${noisePx} px < ${REC_NOISE_MIN}` : `; noise orphans ${r1(100 * noise)} % < ${100 * REC_NOISE} %`
    return { id: 'grid', rule: 'grid', evidence: `recommended grid: Clean declined (${!agreeOk ? `agreement ${r1(pct)} % < ${REC_AGREE} %` : `outline coverage ${r2(ccv)} < ${r2(cg)} - ${REC_COV}`}${why})` }
  }
  return { id: 'grid', rule: 'grid', evidence: `recommended grid: ${d2 ? 'smooth-upscale lattice (d2)' : red >= REC_REDUCE ? `reduction ${r2(red)}x >= ${REC_REDUCE}` : 'Clean identical to grid'}` }
}

/**
 * convertCandidates(img, opts, bytes?) -> { candidates: [{ id, image, indexed, report }], recommended,
 * recommendation: { id, rule, evidence }, alias: { [specId]: surviving id }, analysis: { grid, generator, suggestedSize },
 * failed: [{ id, code, message }] }. recommendation.id is the surviving id (= recommended).
 * Shared analysis once; opts as convert (route and cleanup are set per candidate):
 * original (identity, only when the noop rule holds), grid (grid route, cleanup off; grid found),
 * clean (automatic route, including D105 on weak grids), smooth (raster route, cleanup off).
 * Nearest is preferred for integer pixel-art enlargements and exact block recovery.
 * Identical outputs are deduped (the earlier id survives). Recommendation (recommend(), first match):
 * original when present; an opaque picture with no or a weak grid on Clean's D105 path (from 6x without a grid, above 16x with a weak one) ->
 * clean (D104); class none -> smooth, unless the user set the grid (manualPeriod: rule manual-grid,
 * the grid/Clean choice below without the off-target rule; D66); exact at confidence 1 -> grid; grid failed -> clean
 * else smooth (smooth when weak); a weak lattice -> grid at exactly its own size, untrimmed, cells >= 5 px, at least
 * 96 cells on both axes (D132) or drift accepted or edge support >= 0.2, and no exact border tie, else smooth (D107); smooth-upscale evidence
 * with a d1 lattice >= 2x off the target -> smooth; Clean when it is a light touch (>= 97 % pixel agreement with grid, outline kept;
 * d1, no reduction), or when the grid output is noisy (noise orphans >= 4 % of opaque pixels) and agreement >= 90 %
 * (D55), or at a grid-class lattice's own size (grid-locked), untrimmed, with outline coverage kept, agreement >= 90 %
 * and >= 12 noise-orphan pixels (D108); else grid.
 */
export function convertCandidates(img: Image, opts: Options = {}, bytes: Uint8Array | null = null) {
  return buildCandidates(img, opts, bytes)
}

/** Keep the editor's style identities and reports, sharing identical pixel buffers.
 * Original is cached separately at open time. Only normal candidates vote on the recommendation. */
export function editorCandidates(img: Image, opts: Options, bytes: Uint8Array | null = null) {
  const styles: Candidate[] = []
  const result = buildCandidates(img, opts, bytes, styles)
  return { ...result, candidates: styles }
}

function buildCandidates(img: Image, opts: Options, bytes: Uint8Array | null, styles?: Candidate[]) {
  checkImage(img)
  const o = normalize(opts), A = analysis(img, o, bytes), cls = A.grid.class
  const specs: [string, Pick<NormalizedOptions, "route" | "cleanup"> | null][] = []
  if (isNoop(img, o, true)) specs.push(['original', null])
  if (cls !== 'none') specs.push(['grid', { route: 'grid', cleanup: false }])
  specs.push(['clean', { route: cls === 'none' ? 'raster' : cls === 'exact' ? 'grid' : 'auto', cleanup: true }])
  specs.push(['smooth', { route: 'raster', cleanup: false }])
  const resize = (o.targetW !== img.width || o.targetH !== img.height) &&
    !o.trim && !o.background && !o.manualPeriod && !o.palette && o.colors === 'auto'
  const scale = o.targetW! / img.width
  const integerArt = resize && cls === 'exact' && !A.grid.ambiguous && scale > 1 &&
    Number.isInteger(scale) && o.targetH === img.height * scale && limitedPalette(A.img)
  // Exact factorization checks every transition. Several factors can be valid
  // (e.g. 2 and 4), but the requested dimensions must match one in full.
  const { x, y } = A.grid
  const recover = resize && cls === 'exact' && A.grid.confidence === 1 &&
    x.period > 1 && x.period === y.period && x.phase === 0 && y.phase === 0 &&
    x.count === o.targetW && y.count === o.targetH &&
    x.count * x.period === img.width && y.count * y.period === img.height
  // Put the preferred direct resize first so identical processed results alias it.
  if (integerArt || recover) specs.unshift(['nearest', null])
  else if (resize) specs.push(['nearest', null])
  const candidates: Candidate[] = [], alias: Record<string, string> = {}, failed: { id: string; code: string; message: string }[] = []
  let firstError = null
  for (const [id, over] of specs) {
    let r
    try {
      r = id === 'nearest' ? nearest(A.img, o, A.fitGrid, recover ? A.grid : undefined)
        : over ? renderStyle(A, { ...o, ...over }) : identity(img, o)
    } catch (e) {
      if (!(e instanceof PixilateError)) throw e
      failed.push({ id, code: e.code, message: e.message }); firstError ??= e
      continue
    }
    const dup = r.report.path === 'fallback-raster' ? undefined
      : candidates.find((c) => c.report.path !== 'fallback-raster' && sameImage(c.image, r.image))
    if (styles) {
      const style: Candidate = { id, ...r }
      if (dup) style.image = dup.image
      styles.push(style)
    }
    if (dup) { alias[id] = dup.id; continue }
    alias[id] = id
    candidates.push({ id, ...r })
  }
  if (!candidates.length) throw firstError
  let rule = recover ? { id: 'nearest', rule: 'exact-blocks', evidence: `recommended nearest: one pixel per uniform ${x.period}x${y.period} block` }
    : integerArt ? { id: 'nearest', rule: 'integer-scale', evidence: 'recommended nearest: integer enlargement of exact pixel art' }
    : recommend(A, cls, candidates, alias, specs[0][0] === 'original', o)
  if (o.manualPeriod && (cls === 'none' || cls === 'weak') && rule.rule !== 'identity' && rule.rule !== 'grid-failed') // D66
    rule = { id: rule.id, rule: 'manual-grid', evidence: `recommended ${rule.id}: your pixel grid (${A.grid.x.count}×${A.grid.y.count})` }
  if (styles) {
    const smooth = styles.find(c => c.id === 'smooth')
    const faithful = styles.find(c => c.id === 'grid') ?? smooth
    const trim = o.trim ? faithful?.report.trim : undefined
    const box = trim?.box
    // D114: the direct resizes follow Remove background whenever Faithful accepted it.
    const cutout = o.background && faithful?.report.background.applied ? cutBackground(A, o) : null
    const whole = cutout?.image ?? A.img
    const source = box ? cropImage(whole, ...box) : whole
    const lattice = box ? undefined : A.fitGrid
    const directOptions = { ...o, trim: false, background: false, palette: null, manualPeriod: null, cleanup: false, halo: false, route: 'auto' } as const
    const addDirect = (id: string, direct: ReturnType<typeof directResult>) => {
      const dup = candidates.find(c => sameImage(c.image, direct.image))
      const report = trim ? { ...direct.report, trim, input: inputReport(img.width, img.height, o) } : direct.report
      if (o.background && faithful) report.background = { ...faithful.report.background, ...cutout?.found, halo: { enabled: false, changed: 0 } }
      // The grid decides how the picture fills the frame, where Trim cuts it and whether the background goes, so the
      // recipe keeps all three: without them a replay can give other pixels.
      const { trim: cut, background, manualPeriod } = recipeOf(o).options
      report.recipe = { ...report.recipe, options: { ...report.recipe.options, trim: cut, background, manualPeriod } }
      styles.push({ id, ...direct, report, image: dup?.image ?? direct.image })
    }
    if (!alias.nearest) {
      addDirect('nearest', nearest(source, directOptions, lattice))
    }
    // D78: Original follows the size, fit and colour limit (D76/D77) unless the identity spec above already holds it.
    if (!alias.original) {
      addDirect('original', resized(box || cutout ? source : img, directOptions, lattice))
    }
    // With no detected grid, Faithful uses the engine's uncleaned raster fallback.
    if (cls === 'none' && smooth) styles.push({ ...smooth, id: 'grid' })
    // Adaptive (editor only, D113): content-adaptive labeling on the raster route. It never votes on the recommendation.
    try {
      const r = run(A, { ...o, route: 'adaptive', cleanup: false })
      const dup = styles.find(c => sameImage(c.image, r.image))
      const style: Candidate = { id: 'adaptive', ...r }
      if (dup) style.image = dup.image as typeof style.image
      styles.push(style)
    } catch (e) {
      if (!(e instanceof PixilateError)) throw e
      failed.push({ id: 'adaptive', code: e.code, message: e.message })
    }
    // Editor only, plain reductions. A single ink on transparency can still be a complete silhouette.
    if (resize && o.targetW! < img.width && o.targetH! < img.height && (rule.id === 'grid' || rule.id === 'clean')) {
      const chosen = styles.find(c => c.id === rule.id)
      const flat = chosen?.report.output, raster = smooth?.report.output
      if (chosen && flat?.colors === 1 && !flat.transparent && smooth && raster && !raster.transparent && (raster.colors ?? 0) > 1) {
        // Ignore near-uniform compression noise and isolated one-pixel outliers.
        const { n, same } = outputAgreement(chosen.image, smooth.image)
        if (n - same >= 2)
          rule = { id: 'smooth', rule: 'lost-foreground', evidence: `recommended smooth: ${rule.id} reduced to one solid color while smooth retained ${raster.colors} colors` }
      }
    }
  }
  const id = styles && alias[rule.id] ? rule.id : alias[rule.id] ?? candidates[0].id
  const rec = id === rule.id ? rule : { ...rule, id, evidence: `${rule.evidence} (identical output: ${id})` }
  const { cuts, ...grid } = gridReport(A.grid, A.grid, [0, 0])
  return { candidates, recommended: id, recommendation: rec, alias, analysis: { grid, generator: generatorReport(A.gen), suggestedSize: suggestedSizeOf(A.grid) }, failed }
}

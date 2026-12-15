import type { Options } from '$engine/core/types.ts'
import type { Size, Tools, Info, GridOverride, Report, Result } from './types.ts'
// Size logic (GEO-002), engine options and the recipe (spec §8.1, §8.7). Pure; tested in test/opts.test.js.
import { roundHalfEven } from '$engine/core/canonical.ts'
import { MAX, derivedTooBig, gridError } from './copy.ts'
import { t } from './i18n.ts'
import { exportScales } from './geometry.ts'
import { gridTimes } from './crop.ts'
import { version } from '../../package.json'

export const PRESETS = [16, 32, 48, 64, 128, 256]
export const COLOURS: Tools["colors"][] = ['auto', 4, 8, 16, 32, 64]
export const DEFAULT_TOOLS: Readonly<Tools> = Object.freeze({ background: false, trim: false, colors: 'auto' })

// Derived sides are never clamped above, so validation can name a derived value over 1024.
export const deriveH = (w: number, W: number, H: number) => Math.max(1, roundHalfEven(w * H, W))
export const deriveW = (h: number, W: number, H: number) => Math.max(1, roundHalfEven(h * W, H))

const fits = (s: number[] | null | undefined) => s && s[0] <= MAX && s[1] <= MAX

// Long side without a grid: a quarter of the picture between these two. AI art whose grid is not found mostly has fine
// blocks, so 128 loses faces and lettering and 256 keeps them (docs/reviews/blind-panels-2026-12-15.md)
const START = [128, 256]

/** Square-block grids that also fit a picture with several exact ones, A 16 x 32 "fit" of a square
 * picture would distort it (beyond the spec's wording). */
function alternatives(info: Info) {
  const g = info.grid, out: GridOverride[] = []
  if (g.ambiguous) for (const c of g.candidates ?? []) {
    if (c.sx !== c.sy || c.sx === 1 || !fits([c.countX, c.countY]) || out.some((o) => o.cols === c.countX && o.rows === c.countY)) continue
    out.push({ cols: c.countX, rows: c.countY })
  }
  return out
}

/** The grid the picture starts with: the detected or estimated one, the first of several, or null. Never over 1024. */
export function detectedGrid(info: Info | null): GridOverride | null {
  if (!info?.grid || info.grid.class === 'none') return null
  const s = info.grid.suggestedSize
  if (s) return fits(s) ? { cols: s[0], rows: s[1] } : null
  return alternatives(info)[0] ?? null
}

/** The size a picture opens with: its grid, else a plain starting size that keeps the shape and is never above the picture. */
export function startSize(info: Info): Size & { w: number; h: number } {
  const g = detectedGrid(info), base: Size = { w: null, h: null, lock: true, fit: 'contain', source: 'detected', chip: 'grid', derived: null }
  if (g) return { ...base, w: g.cols, h: g.rows }
  // a grid over the limit starts at the largest whole fraction of it that fits
  const s = info.grid.suggestedSize, k = s ? Math.ceil(Math.max(...s) / MAX) : 0
  if (s) return { ...base, w: Math.max(1, roundHalfEven(s[0], k)), h: Math.max(1, roundHalfEven(s[1], k)), source: 'start', chip: null }
  const side = Math.max(info.width, info.height), n = Math.min(side, START[1], Math.max(START[0], roundHalfEven(side, 4))), p = applyPreset(base, n, info.width, info.height)
  return { ...p, w: p.w!, h: p.h!, source: 'start' }
}

/** Other exact grids that also fit the whole picture. */
export function otherGrids(info: Info) {
  const g = detectedGrid(info)
  return alternatives(info).slice(0, 4).filter((a) => a.cols !== g?.cols || a.rows !== g?.rows)
}

/** Preset N: the long side, the other derived (lock on), or N x N (lock off). */
export function applyPreset(size: Size, n: number, W: number, H: number) {
  const base: Size = { ...size, source: 'preset', chip: `preset-${n}`, derived: null }
  if (!size.lock) return { ...base, w: n, h: n }
  return W >= H ? { ...base, w: n, h: deriveH(n, W, H) } : { ...base, w: deriveW(n, W, H), h: n }
}

/** A typed value for one field; with the lock on the other side is derived (and noted). */
export function typed(size: Size, field: "w" | "h", value: number, W: number, H: number) {
  const s: Size = { ...size, [field]: value, source: 'typed', chip: null, derived: null }
  if (!size.lock || !Number.isInteger(value) || value < 1) return s
  const other = field === 'w' ? 'h' : 'w'
  s[other] = field === 'w' ? deriveH(value, W, H) : deriveW(value, W, H)
  s.source = 'derived'
  s.derived = other
  return s
}

/** How the size relates to the pixel grid of what it covers (the cropped part with Crop empty space on): the one line
 * under Size. `used`: the grid behind the result, which can be the chosen size itself. */
export function gridState(size: Size, info: Info, grid: GridOverride | null, own = false, used: GridOverride | null = null) {
  const { w, h } = size
  if (!w || !h) return null
  const follows = used?.cols === w && used.rows === h
  if (!grid) {
    if (info.grid.class !== 'none' && info.grid.suggestedSize && !fits(info.grid.suggestedSize)) return 'gridOver'
    if (follows) return 'gridSame'
    if (Math.max(w, h) <= 64 && Math.max(info.width, info.height) > START[0]) return 'gridSmall'
    return size.source === 'start' ? 'gridStart' : 'gridNone'
  }
  const k = w / grid.cols
  if (k === 1 && h === grid.rows) return info.grid.class === 'weak' && !own ? 'gridGuess' : 'gridSame'
  if (Number.isInteger(k) && h === k * grid.rows) return 'gridTimes'
  if (otherGrids(info).some((a) => a.cols === w && a.rows === h)) return 'gridSame'
  if (follows) return 'gridNear'
  return w < grid.cols || h < grid.rows ? 'gridBelow' : 'gridOff'
}

/** For a drawing too faint to cut (crop.ts): its share of a whole-picture size. On the pixel grid, or a whole multiple
 * of it, that is its own squares, so its pixels stay the same. */
export function cropSize(whole: number[], picture: number[], grid: GridOverride | null, trim: Report['trim']) {
  const { box, cells } = trim
  if (!box) return whole
  const k = gridTimes(whole, grid)
  if (cells && k) return [cells[0] * k, cells[1] * k]
  const bw = box[2] - box[0], bh = box[3] - box[1], scale = Math.min(whole[0] / picture[0], whole[1] / picture[1])
  const long = Math.max(1, Math.round(Math.max(bw, bh) * scale))
  return bw >= bh ? [long, deriveH(long, bw, bh)] : [deriveW(long, bw, bh), long]
}

/** Crop off after the size was edited: the whole picture at the same scale. */
export function uncropSize(size: Size, info: Info, grid: GridOverride | null, trim: Report['trim'] | null): Size {
  if (!size.lock || !trim?.box || !isValid(size)) return size
  const { box, cells } = trim, k = cells ? size.w / cells[0] : 0
  if (grid && Number.isInteger(k) && size.h === k * cells![1] && fits([grid.cols * k, grid.rows * k])) return { ...size, w: grid.cols * k, h: grid.rows * k }
  const scale = Math.max(size.w / (box[2] - box[0]), size.h / (box[3] - box[1])), { width: W, height: H } = info
  return { ...applyPreset(size, Math.max(1, Math.min(MAX, Math.round(Math.max(W, H) * scale))), W, H), source: size.source, chip: null }
}

/** Field errors { w?, h? }; an empty object means valid. */
export function validate(size: Size) {
  const errors: Partial<Record<"w" | "h" | "cols" | "rows", string>> = {}
  for (const k of ['w', 'h'] as const) {
    const v = size[k]
    if (!Number.isInteger(v) || v! < 1) errors[k] = t('errWhole')
    else if (v! > MAX) errors[k] = size.derived === k ? derivedTooBig(k, v) : t('errOver')
  }
  // a derived error belongs under the field the user typed
  if (size.derived && errors[size.derived]) {
    const typedField = size.derived === 'w' ? 'h' : 'w'
    errors[typedField] ??= errors[size.derived]
    delete errors[size.derived]
  }
  return errors
}
export const isValid = (size: Size | null | undefined): size is Size & { w: number; h: number } => !!size && Object.keys(validate(size)).length === 0

/** Fit/Fill/Stretch matter only when the size's shape differs from the basis shape. */
export const showsFit = (size: Size, bw: number, bh: number) => deriveH(size.w!, bw, bh) !== size.h && deriveW(size.h!, bw, bh) !== size.w

/** The exact options the app passes to the engine (stages off unless chosen). With the Fit control
 * hidden (the shape matches), fit is always 'contain', so a hidden choice never changes pixels. */
export function toEngineOpts(size: Size, tools: Tools = DEFAULT_TOOLS, fitShown = false, manualPeriod: number[] | null = null) {
  const o: Options = {
    targetW: size.w, targetH: size.h, fit: fitShown ? size.fit ?? 'contain' : 'contain',
    trim: tools.trim ? { basis: 'cells' } : false,
    background: tools.background ? 'auto' : false,
    colors: tools.colors ?? 'auto',
  }
  if (manualPeriod) o.manualPeriod = manualPeriod // only with a grid override (AUTO-008)
  return o
}

// ---- Pixel grid override (AUTO-008): columns x rows of the source's pixel blocks ----

/** Field errors { cols?, rows? }: whole numbers 1..1024 and never more blocks than the image has pixels. */
export function validateGrid(grid: GridOverride | null, W: number, H: number) {
  const errors: Partial<Record<"cols" | "rows", string>> = {}
  for (const [k, max] of [['cols', Math.min(MAX, W)], ['rows', Math.min(MAX, H)]] as const) {
    const v = grid?.[k]
    if (!Number.isInteger(v) || v! < 1 || v! > max) errors[k] = gridError(max)
  }
  return errors
}

/** The squares of one size that cover the picture: how people describe a grid without counting it. */
export const gridOfSquare = (px: number, W: number, H: number): GridOverride => ({ cols: Math.round(W / px), rows: Math.round(H / px) })
/** The square size behind two counts, as short as it can be while still meaning exactly them. Null: not square. */
export function squareSize({ cols, rows }: GridOverride, W: number, H: number) {
  for (let digits = 0; digits <= 3; digits++) for (const exact of [W / cols, H / rows]) {
    const px = Math.round(exact * 10 ** digits) / 10 ** digits, g = gridOfSquare(px, W, H)
    if (g.cols === cols && g.rows === rows) return px
  }
  return null
}
/** The square sizes whose counts are allowed, to two decimals inwards. */
export const squareRange = (W: number, H: number) => [Math.ceil(Math.max(1, W / MAX, H / MAX) * 100) / 100, Math.min(W, H)]

/** cols x rows -> the engine's manualPeriod [px, py] (source px per block); it locks round(W / px) = cols. */
export const manualPeriodOf = (grid: GridOverride | null, W: number, H: number) => (grid ? [W / grid.cols, H / grid.rows] : null)
/** What a conversion needs to follow the grid. Other exact grids (Also fits) are the engine's own readings: at such a
 * grid's size it copies their squares without loss, and naming the grid would only make it estimate the lines again. */
export function periodFor(grid: GridOverride | null, size: Size, info: Info, tools: Tools) {
  const exact = grid && !(tools.trim && !size.whole) && alternatives(info).some((a) => a.cols === grid.cols && a.rows === grid.rows)
  const { w, h } = (tools.trim && size.whole) || size
  return exact && w === grid.cols && h === grid.rows ? null : manualPeriodOf(grid, info.width, info.height)
}
/** The inverse, for reading a recipe back. */
export const gridOfPeriod = (period: number[] | null, W: number, H: number) => (period ? { cols: Math.max(1, Math.round(W / period[0])), rows: Math.max(1, Math.round(H / period[1])) } : null)

/** An automatic, detected or grid-derived size follows the grid. A size the user chose stays. */
export function sizeForGrid(size: Size, grid: GridOverride) {
  const follows = ['detected', 'start', 'grid'].includes(size.source!)
  if (!follows || grid.cols > MAX || grid.rows > MAX) return size
  return { ...size, w: grid.cols, h: grid.rows, source: 'grid', chip: 'grid', derived: null }
}

/** Dropping the grid override returns a size that followed it to the one the picture opened with. */
export const sizeAfterReset = (size: Size, start: Size) => (size.source === 'grid' ? { ...start, lock: size.lock, fit: size.fit } : size)

/** One grid count typed with Keep shape on: the other follows the picture's shape, so blocks stay square. */
export const squareGrid = (field: 'cols' | 'rows', value: number, W: number, H: number): GridOverride =>
  field === 'cols' ? { cols: value, rows: deriveH(value, W, H) } : { cols: deriveW(value, W, H), rows: value }

/** File-name base: lower-case [a-z0-9-], at most 40 characters. */
export function baseName(name: string | null) {
  if (!name) return 'pasted'
  const b = name.replace(/\.[^.]*$/, '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)
  return b || 'image'
}
export const fileName = (base: string, style: string, w: number, h: number, scale = 1) => `${base}-${style}-${w}x${h}${scale > 1 ? `@${scale}x` : ''}.png`

/** Recipe JSON (no pixels, no file name: NFR-PRIV-005). */
export function recipe({ result, shown, size, derivation, info, grid = null }: { result: Result; shown: string; size: Size; derivation: string; info: Info; grid?: GridOverride | null }) {
  const c = result.candidates.find((x) => x.id === shown)!, r = c.report
  return {
    schema: 'pixilate-app-recipe/1',
    app: { name: 'pixilate-app', version },
    engine: r.recipe.engine, profile: r.recipe.profile, alphaPolicy: r.recipe.alphaPolicy,
    options: r.recipe.options,
    size: c.report.path === 'noop' && (c.width !== size.w || c.height !== size.h) ? { w: c.width, h: c.height, source: 'original', derivation: null } : { w: size.w, h: size.h, source: size.source, derivation },
    crop: c.cut && size.whole ? { whole: [size.whole.w, size.whole.h], box: c.cut } : null, // the options describe the whole picture
    grid: grid ? { cols: grid.cols, rows: grid.rows, source: 'override' } : null, // options.manualPeriod holds the engine form, where it is needed
    style: { chosen: shown, recommended: result.recommended, rule: result.recommendation.rule, evidence: result.recommendation.evidence },
    input: { width: info.width, height: info.height, format: info.format, decode: info.decode },
    output: { width: c.width, height: c.height, colors: r.output.colors, hash: c.hash },
    warnings: r.warnings,
  }
}

/** The export scale actually used: the chosen one, or the largest that keeps each side within 4096. */
export function clampScale(scale: number, w?: number, h?: number) {
  if (!w) return 1
  const ok = exportScales(w, h!)
  return ok.includes(scale) ? scale : ok.filter((k) => k <= scale).pop() ?? 1
}

/** After a failed open restores the previous image: which job must be posted again so nothing hangs. */
export const recoverJob = (status: string) => (status === 'analysing' ? 'analyse' : status === 'converting' ? 'convert' : null)

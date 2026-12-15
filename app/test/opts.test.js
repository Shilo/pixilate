import { describe, expect, test } from 'vitest'
import {
  DEFAULT_TOOLS, detectedGrid, gridOfPeriod, manualPeriodOf, sizeAfterReset, sizeForGrid, sizeNote, squareGrid, startSize, validateGrid, applyPreset, baseName, chips, clampScale, deriveH, deriveW, fileName, recipe, recoverJob, showsFit, toEngineOpts, typed, validate,
} from '../src/lib/opts.ts'
import pkg from '../package.json'
import { dims } from '../src/lib/copy.ts'
import en from '../src/locales/en.json'

const info = (cls, suggestedSize, extra = {}) => ({ width: 1024, height: 1024, grid: { class: cls, suggestedSize, ...extra } })
const S = { w: 32, h: 32, lock: true, fit: 'contain', source: 'detected', chip: 'grid', derived: null }

describe('engine options', () => {
  test('stages are off unless chosen', () => {
    expect(toEngineOpts(S, DEFAULT_TOOLS)).toEqual({ targetW: 32, targetH: 32, fit: 'contain', trim: false, background: false, colors: 'auto' })
  })
  test('tools map to explicit engine options', () => {
    expect(toEngineOpts({ ...S, fit: 'cover' }, { background: true, trim: true, colors: 8 }, true))
      .toEqual({ targetW: 32, targetH: 32, fit: 'cover', trim: { basis: 'cells' }, background: 'auto', colors: 8 })
  })
  test('a hidden Fit control always sends contain', () => {
    expect(toEngineOpts({ ...S, fit: 'stretch' }, DEFAULT_TOOLS, false).fit).toBe('contain')
  })
})

describe('lock derivation (half-even)', () => {
  test('derives the other side', () => {
    expect(deriveH(48, 1024, 1536)).toBe(72)
    expect(deriveW(72, 1024, 1536)).toBe(48)
    // 33 * 3 / 2 = 49.5 -> 50 (even); 35 * 3 / 2 = 52.5 -> 52 (even)
    expect(deriveH(33, 2, 3)).toBe(50)
    expect(deriveH(35, 2, 3)).toBe(52)
    expect(deriveH(1, 1000, 1)).toBe(1) // never below 1
  })
  test('typing with the lock on derives the other side', () => {
    const s = typed(S, 'w', 48, 1024, 1536)
    expect([s.w, s.h, s.source, s.derived]).toEqual([48, 72, 'derived', 'h'])
    const u = typed({ ...S, lock: false }, 'w', 48, 1024, 1536)
    expect([u.w, u.h, u.source, u.derived]).toEqual([48, 32, 'typed', null])
  })
  test('presets set the long side', () => {
    expect(applyPreset(S, 64, 1024, 512)).toMatchObject({ w: 64, h: 32, source: 'preset', chip: 'preset-64' })
    expect(applyPreset(S, 64, 512, 1024)).toMatchObject({ w: 32, h: 64 })
    expect(applyPreset({ ...S, lock: false }, 64, 1024, 512)).toMatchObject({ w: 64, h: 64 })
  })
})

describe('limits', () => {
  test('whole numbers 1..1024', () => {
    for (const v of [NaN, 0, -3, 2.5]) expect(validate({ ...S, w: v })).toEqual({ w: en.errWhole })
    expect(validate({ ...S, h: 1025 })).toEqual({ h: en.errOver })
    expect(validate(S)).toEqual({})
  })
  test('a derived side over 1024 is named under the typed field', () => {
    const s = typed(S, 'w', 1024, 1024, 1536)
    expect(s.h).toBe(1536)
    expect(validate(s)).toEqual({ w: 'That makes the height 1536. The largest is 1024, so use a smaller width.' })
  })
})

const several = info('exact', null, { ambiguous: true, candidates: [{ sx: 32, sy: 64, countX: 32, countY: 16 }, { sx: 32, sy: 32, countX: 32, countY: 32 }, { sx: 64, sy: 64, countX: 16, countY: 16 }, { sx: 1, sy: 1, countX: 1024, countY: 1024 }] })

describe('the size a picture opens with', () => {
  test('follows a found or a faint grid', () => {
    for (const cls of ['exact', 'grid', 'weak']) expect(startSize(info(cls, [64, 48]))).toMatchObject({ w: 64, h: 48, source: 'detected', chip: 'grid' })
  })
  test('several exact grids: the first one with square blocks', () => {
    expect(startSize(several)).toMatchObject({ w: 32, h: 32, source: 'detected' })
  })
  test('no grid: 128 on the long side, in shape and never above the picture', () => {
    expect(startSize({ ...info('none', null), width: 1200, height: 800 })).toMatchObject({ w: 128, h: 85, source: 'start', chip: 'preset-128' })
    expect(startSize({ ...info('none', null), width: 40, height: 20 })).toMatchObject({ w: 40, h: 20, source: 'start' })
    expect(startSize({ ...info('none', null), width: 1, height: 4000 })).toMatchObject({ w: 1, h: 128 })
  })
  test('a grid over 1024: the largest whole fraction that fits', () => {
    expect(startSize(info('exact', [2048, 1024]))).toMatchObject({ w: 1024, h: 512, source: 'start', chip: null })
    expect(startSize(info('exact', [2100, 2100]))).toMatchObject({ w: 700, h: 700 })
  })
  test('chips: the grid, half of it and other grids that fit', () => {
    const keys = (i, g = null) => chips(i, g).map((c) => [c.key, c.w, c.h])
    expect(keys(several)).toEqual([['grid', 32, 32], ['also', 16, 16]]) // never the same size twice
    expect(keys(info('weak', [47, 47]))).toEqual([['grid', 47, 47], ['half', 24, 24]])
    expect(keys(info('grid', [12, 40]))).toEqual([['grid', 12, 40]]) // half would be 6 wide
    expect(keys(info('none', null))).toEqual([])
    expect(keys(info('none', null), { cols: 20, rows: 30 })).toEqual([['grid', 20, 30], ['half', 10, 15]])
  })
  test('one line says how the size relates to the grid', () => {
    const at = (w, h, more) => ({ ...S, w, h, ...more }), i = info('grid', [32, 32]), none = info('none', null)
    expect(sizeNote(at(32, 32), i, null)).toBe(en.sizeSame)
    expect(sizeNote(at(16, 16), i, null)).toBe(en.sizeSmaller)
    expect(sizeNote(at(64, 64), i, null)).toBe(en.sizeLarger)
    expect(sizeNote(at(32, 32), i, { cols: 40, rows: 40 })).toBe(en.sizeSmaller)
    expect(sizeNote(at(32, 32), i, null, true)).toBeNull() // Crop to subject counts other blocks
    expect(sizeNote(startSize(none), none, null)).toBe(en.sizeStart)
    expect(sizeNote(at(64, 64, { source: 'preset' }), none, null)).toBeNull()
    const over = info('exact', [2048, 2048])
    expect(sizeNote(startSize(over), over, null)).toContain(dims(2048, 2048))
  })
})

describe('fit mode visibility', () => {
  test('only when the shape differs from the basis', () => {
    expect(showsFit({ w: 64, h: 64 }, 1024, 1024)).toBe(false)
    expect(showsFit({ w: 64, h: 32 }, 1024, 1024)).toBe(true)
    expect(showsFit({ w: 48, h: 72 }, 1024, 1536)).toBe(false)
  })
})

describe('files and recipe', () => {
  test('file names', () => {
    expect(baseName('My Cat (final).PNG')).toBe('my-cat-final')
    expect(baseName(null)).toBe('pasted')
    expect(baseName('x'.repeat(60) + '.png')).toHaveLength(40)
    expect(fileName('cat', 'faithful', 32, 32)).toBe('cat-faithful-32x32.png')
    expect(fileName('cat', 'faithful', 32, 32, 8)).toBe('cat-faithful-32x32@8x.png')
  })
  test('the recipe holds size source, derivation, chosen and recommended, and no file name', () => {
    const report = { recipe: { engine: { id: 'e', version: '1' }, profile: null, alphaPolicy: 'Binary(128)', options: { targetW: 32 } }, output: { colors: 5 }, warnings: ['w'] }
    const result = { recommended: 'grid', recommendation: { rule: 'exact', evidence: 'ev' }, candidates: [{ id: 'grid', width: 32, height: 32, hash: 'abc', report }, { id: 'smooth', width: 32, height: 32, hash: 'def', report }] }
    const r = recipe({ result, shown: 'smooth', size: S, derivation: 'Found…', info: { width: 1024, height: 1024, format: 'png', decode: 'js' } })
    expect(r.schema).toBe('pixilate-app-recipe/1')
    expect(r.size).toEqual({ w: 32, h: 32, source: 'detected', derivation: 'Found…', note: null })
    expect(r.style).toEqual({ chosen: 'smooth', recommended: 'grid', rule: 'exact', evidence: 'ev' })
    expect(r.output).toEqual({ width: 32, height: 32, colors: 5, hash: 'def' })
    expect(JSON.stringify(r)).not.toMatch(/\.png/)
  })
})

describe('export scale, recovery and labels', () => {
  test('one clamped scale: never over 4096 a side', () => {
    expect(clampScale(16, 300, 300)).toBe(8)
    expect(clampScale(16, 1024, 1024)).toBe(4)
    expect(clampScale(2, 32, 32)).toBe(2)
    expect(clampScale(8, 0, 0)).toBe(1)
  })
  test('a restored mid-job state posts its job again', () => {
    expect(recoverJob('analysing')).toBe('analyse')
    expect(recoverJob('converting')).toBe('convert')
    expect(recoverJob('result')).toBeNull()
  })
  test('the recipe carries the package version', () => {
    const report = { recipe: { engine: {}, profile: null, alphaPolicy: 'Binary(128)', options: {} }, output: { colors: 1 }, warnings: [] }
    const result = { recommended: 'grid', recommendation: { rule: 'exact', evidence: '' }, candidates: [{ id: 'grid', width: 1, height: 1, hash: null, report }] }
    expect(recipe({ result, shown: 'grid', size: S, derivation: '', info: {} }).app.version).toBe(pkg.version)
  })
})

describe('pixel grid override (AUTO-008)', () => {
  test('cols x rows map to the engine manualPeriod and back (recipe round-trip)', () => {
    for (const [W, H, cols, rows] of [[1024, 1024, 32, 32], [1254, 1154, 126, 116], [337, 373, 32, 36], [100, 7, 3, 7]]) {
      const p = manualPeriodOf({ cols, rows }, W, H)
      expect([Math.round(W / p[0]), Math.round(H / p[1])]).toEqual([cols, rows]) // the engine's own rounding
      expect(gridOfPeriod(p, W, H)).toEqual({ cols, rows })
    }
    expect(manualPeriodOf(null, 10, 10)).toBeNull()
  })
  test('engine options carry manualPeriod only with an override', () => {
    expect(toEngineOpts(S, DEFAULT_TOOLS)).not.toHaveProperty('manualPeriod')
    expect(toEngineOpts(S, DEFAULT_TOOLS, false, [8, 8]).manualPeriod).toEqual([8, 8])
  })
  test('validation: whole numbers 1..1024, never more blocks than pixels', () => {
    expect(validateGrid({ cols: 32, rows: 36 }, 337, 373)).toEqual({})
    expect(validateGrid({ cols: 0, rows: 2.5 }, 337, 373)).toEqual({ cols: 'Use a whole number from 1 to 337.', rows: 'Use a whole number from 1 to 373.' })
    expect(validateGrid({ cols: 400, rows: 30 }, 337, 2000)).toEqual({ cols: 'Use a whole number from 1 to 337.' })
    expect(validateGrid({ cols: 30, rows: 1025 }, 4096, 4096)).toEqual({ rows: 'Use a whole number from 1 to 1024.' })
  })
  test('the detected lattice; none or over 1024 has no usable grid', () => {
    expect(detectedGrid({ grid: { class: 'grid', suggestedSize: [31, 36] } })).toEqual({ cols: 31, rows: 36 })
    expect(detectedGrid({ grid: { class: 'none', suggestedSize: null } })).toBeNull()
    expect(detectedGrid(info('exact', [2048, 2048]))).toBeNull()
  })
  test('Keep blocks square derives the other count from the shape of the picture', () => {
    expect(squareGrid('cols', 48, 1024, 1536)).toEqual({ cols: 48, rows: 72 })
    expect(squareGrid('rows', 72, 1024, 1536)).toEqual({ cols: 48, rows: 72 })
  })
  test('a detected or starting size follows the grid; a chosen size stays', () => {
    const g = { cols: 40, rows: 30 }
    expect(sizeForGrid(S, g)).toMatchObject({ w: 40, h: 30, source: 'grid' })
    expect(sizeForGrid({ ...S, w: 128, h: 96, source: 'start' }, g)).toMatchObject({ w: 40, h: 30, source: 'grid' })
    const typedSize = { ...S, w: 64, h: 48, source: 'typed' }
    expect(sizeForGrid(typedSize, g)).toBe(typedSize)
  })
  test('a new grid replaces an automatic crop size but preserves an explicit Match subject choice', () => {
    const crop = { ...S, w: 12, h: 18, source: 'sprite', chip: 'sprite', auto: true }
    const grid = { cols: 40, rows: 30 }
    const overridden = sizeForGrid(crop, grid)
    expect(overridden).toMatchObject({ w: 40, h: 30, source: 'grid', auto: false })
    expect(sizeAfterReset(overridden, S)).toMatchObject(S)
    const chosen = { ...crop, auto: false }
    expect(sizeForGrid(chosen, grid)).toBe(chosen)
  })
  test('reset to detected: a size that followed the grid returns to the opening one', () => {
    const fromGrid = sizeForGrid(S, { cols: 40, rows: 30 })
    expect(sizeAfterReset(fromGrid, S)).toEqual({ ...S })
    expect(sizeAfterReset({ ...fromGrid, lock: false }, S).lock).toBe(false)
    const preset = { ...S, w: 64, h: 64, source: 'preset' }
    expect(sizeAfterReset(preset, S)).toBe(preset)
  })
  test('the recipe records the override', () => {
    const report = { recipe: { engine: {}, profile: null, alphaPolicy: 'Binary(128)', options: { manualPeriod: [8, 8] } }, output: { colors: 1 }, warnings: [] }
    const result = { recommended: 'grid', recommendation: { rule: 'exact', evidence: '' }, candidates: [{ id: 'grid', width: 1, height: 1, hash: null, report }] }
    const r = recipe({ result, shown: 'grid', size: S, derivation: '', info: { width: 256, height: 256 }, grid: { cols: 32, rows: 32 } })
    expect(r.grid).toEqual({ cols: 32, rows: 32, source: 'override' })
    expect(gridOfPeriod(r.options.manualPeriod, 256, 256)).toEqual({ cols: 32, rows: 32 })
    expect(recipe({ result, shown: 'grid', size: S, derivation: '', info: {} }).grid).toBeNull()
  })
})

// Copy coverage: every engine rule, background refusal and warning (read from the engine source) maps to
// plain copy, and no UI string uses the engine's jargon.
import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import en from '../src/locales/en.json'
import * as C from '../src/lib/copy.ts'

const src = (rel) => readFileSync(new URL(`../../prototype/src/lib/${rel}`, import.meta.url), 'utf8')
const literals = (text, re) => [...text.matchAll(re)].map((m) => m[1].split('${')[0])
const pipeline = src('core/pipeline.ts'), cleanup = src('core/cleanup.ts'), palette = src('core/palette.ts'), decode = src('decode.ts')

const RULES = [...new Set(literals(pipeline, /rule: '([^']+)'/g))]
const REFUSALS = [...new Set([...literals(cleanup, /refuse\(['`]([^'`]+)['`]\)/g), ...literals(cleanup, /reason: '([^']+)'/g), ...literals(pipeline, /\?\? '(no background[^']*)'/g)])]
const WARNINGS = [...new Set([pipeline, palette, decode].flatMap((t) => [
  ...literals(t, /warnings\.(?:push|unshift)\('([^']+)'/g), ...literals(t, /warnings\.(?:push|unshift)\(`([^`]+)`/g),
  ...literals(t, /warning: [^?]*\? `([^`]+)`/g), ...literals(t, /warning: `([^`]+)`/g),
]))]

test('the engine source yields the expected sets', () => {
  expect(RULES).toEqual(expect.arrayContaining(['identity', 'no-grid', 'exact', 'grid-failed', 'smooth-upscale-off-target', 'light-touch-clean', 'noisy-grid-clean', 'own-size-clean', 'weak-grid', 'heavy-clean', 'grid']))
  expect(REFUSALS.length).toBeGreaterThanOrEqual(6)
  expect(WARNINGS).toEqual(expect.arrayContaining(['aspect distortion: stretched ', 'cover crop: kept ', 'approximate', 'detail reduced']))
})

describe('every engine string maps to copy', () => {
  test.each(RULES)('rule %s', (rule) => {
    for (const cls of ['exact', 'grid', 'weak', 'none']) expect(C.reason({ rule, evidence: '' }, cls)).not.toBe(en.reasonFallback)
  })
  test.each(REFUSALS)('background reason %s', (reason) => {
    expect(C.bgLine({ mode: 'auto', applied: false, reason: reason + ' x' })).not.toContain(en.bgOther)
  })
  test.each(WARNINGS)('warning %s', (w) => {
    const s = C.warningSentence(w)
    // hidden (the reason line says it) or a mapped sentence, never the raw engine text
    if (s !== null) expect(s).not.toBe(w)
  })
  test('grid rule sentences follow the evidence', () => {
    const r = (evidence) => C.reason({ rule: 'grid', evidence }, 'grid')
    expect(new Set([r('reduction 2x'), r('Clean identical to grid'), r('smooth-upscale lattice (d2)'), r('Clean declined')]).size).toBe(4)
  })
  test('only Double on a result with finer detail shows that detail', () => {
    const c = { width: 24, height: 20, report: { warnings: ['finer detail at twice the size'] } }
    expect(C.showsDetail(c, 48, 40)).toBe(true)
    expect(C.showsDetail(c, 48, 41)).toBe(false)
    expect(C.showsDetail(c, 12, 10)).toBe(false)
    expect(C.showsDetail({ ...c, report: { warnings: [] } }, 48, 40)).toBe(false)
    expect(C.showsDetail(null, 48, 40)).toBe(false)
  })
  test('the Warnings line leaves facts about the file to Details', () => {
    const file = ['non-strict browser decode: x', 'colour metadata ignored: x', 'EXIF orientation 9 is invalid']
    expect(C.styleWarnings([...file, 'cover crop: kept x'])).toEqual([en.warnCrop])
    expect(C.warningSentences(file)).toEqual([en.warnCompat, en.warnMetadata, en.warnRotation])
  })
  test('only the bare "approximate" warning is hidden; non-integer ratio shows', () => {
    expect(C.warningSentence('approximate')).toBeNull()
    expect(C.warningSentences(['approximate', 'non-integer ratio, approximate', 'non-strict browser decode', 'non-strict browser decode'])).toEqual([en.warnRatio, en.warnCompat])
    expect(C.warningSentences(['approximate'])).toEqual([])
  })
})

// Every string the UI can show, from the static table and from each function over the engine's inputs.
function uiStrings() {
  const out = []
  // Placeholder identifiers never reach the screen. The functions below exercise their rendered values.
  const walk = (v) => (typeof v === 'string' ? out.push(v.replace(/\{\w+\}/g, '')) : v && typeof v === 'object' && Object.values(v).forEach(walk))
  walk(en)
  walk(C.T)
  for (const id of C.STYLE_ORDER) for (const route of ['grid', 'raster']) out.push(C.styleLabel(id), C.styleDesc(id, route), C.styleName(id, route, true))
  for (const rule of [...RULES, 'other']) for (const cls of ['exact', 'grid', 'weak', 'none']) for (const ev of ['reduction', 'Clean identical', 'd2', '']) out.push(C.reason({ rule, evidence: ev }, cls))
  for (const w of WARNINGS) out.push(C.warningSentence(w) ?? '')
  for (const r of [...REFUSALS, 'other']) out.push(C.bgLine({ mode: 'auto', applied: false, reason: r }))
  out.push(C.bgLine({ mode: 'auto', applied: true, removed: 3 }))
  for (const code of ['decode-unsupported', 'decode-too-large', 'decode-damaged', 'empty-visible-region', 'algorithm-budget-exceeded', 'invalid-input', 'internal-invariant', 'worker', null]) {
    const e = C.errorCopy(code); out.push(e.message, e.label)
  }
  const g = (cls, suggestedSize, period = [16, 16]) => ({ width: 512, height: 512, grid: { class: cls, suggestedSize, period } })
  for (const i of [g('exact', [32, 32]), g('exact', [512, 512], [1, 1]), g('grid', [64, 64], [15.9, 15.9]), g('weak', null), g('none', null), g('exact', [2048, 2048]), g('exact', null)]) out.push(C.derivation(i))
  for (const i of [g('exact', [32, 32]), g('weak', [47, 47]), g('none', null)]) out.push(C.gridLine(i, null), C.gridLine(i, { cols: 20, rows: 20 }))
  out.push(C.cleanLine({ cleanup: { changed: { a: 3 } } }), C.cleanLine({ cleanup: { changed: {} } }), C.readyStatus(32, 32, 'grid', true), C.artLabel(32, 32, 5, 'clean', 8), C.failedStyle('grid', 'invalid-input'))
  for (const code of ['decode-unsupported', 'decode-too-large', 'decode-damaged']) out.push(C.fileError(code, 'notes.txt'), C.fileError(code, null))
  out.push(C.saveLabel(64, 64, 4), C.bestIs('Clean', 'x'), C.derivedTooBig('h', 1536), C.coloursUsed(12, 16), C.makerName('gemini'))
  return out
}

test('UI strings never use the banned words', () => {
  const strings = uiStrings()
  expect(strings.length).toBeGreaterThan(150)
  for (const s of strings) for (const b of C.BANNED) expect(s.toLowerCase(), `"${s}" uses "${b}"`).not.toMatch(new RegExp(`\\b${b}`))
})

test('American spelling and thin-spaced dimensions', () => {
  expect(en.colours).toBe('Colors')
  for (const value of Object.values(en)) {
    expect(JSON.stringify(value)).not.toMatch(/colour|analysing|neighbour/i)
  }
  expect(C.dims(32, 16)).toBe('32 × 16')
  expect(C.srDims(32, 16)).toBe('32 by 16')
})

test('the opening sentence names the grid and nothing else', () => {
  const at = (cls, size) => C.derivation({ width: 1254, height: 1154, grid: { class: cls, suggestedSize: size, period: [9.95, 9.95] } })
  expect(at('grid', [126, 116])).toBe('Found a pixel grid of ' + C.dims(126, 116) + '.')
  expect(at('weak', [126, 116])).toBe('The pixel grid is a guess: ' + C.dims(126, 116) + '.')
})

test('Details says what the grid is and where it came from', () => {
  const row = (cls, size, own = null) => C.gridLine({ width: 1254, height: 1254, grid: { class: cls, suggestedSize: size, period: size ? [1254 / size[0], 1254 / size[1]] : null } }, own)
  expect(row('grid', [58, 58])).toBe(C.dims(58, 58) + ' squares, each about 22 px wide')
  expect(row('weak', [47, 47])).toBe('Our guess: ' + C.dims(47, 47) + ' squares, each about 27 px wide')
  expect(row('none', null)).toBe('None found')
  expect(row('weak', [47, 47], { cols: 50, rows: 50 })).toBe(C.dims(50, 50) + ' squares, set by you')
})

test('stroke recovery is reported separately from other cleanup', () => {
  expect(C.cleanLine({ cleanup: { changed: { restored: 1 } } })).toBe('Restored 1 missing stroke pixel.')
  expect(C.cleanLine({ cleanup: { changed: { restored: 2, reduceBridge: 1 } } }))
    .toBe('Clean tidied 1 pixel. Restored 2 missing stroke pixels.')
})

import { expect, it } from 'vitest'
import { convertCandidates, editorCandidates } from '../src/lib/core/pipeline.ts'

const opts = { targetW: 17, targetH: 17, fit: 'stretch' }

// Uncut 0.55-cell strands from scripts/adaptive-lines.mjs, sampled at 4x.
function line(rise, offset, contrast) {
  const data = new Uint8ClampedArray(68 * 68 * 4)
  for (let y = 0; y < 68; y++) for (let x = 0; x < 68; x++) {
    const u = (x + .5) / 4 - 8.5, center = 8.5 + offset + rise * u / 14
    const distance = Math.max(Math.abs((y + .5) / 4 - center) - .275, Math.abs(u) - 7)
    const c = 128 + contrast * Math.max(-.5, Math.min(.5, distance * 4))
    data.set([c, c, c, 255], 4 * (68 * y + x))
  }
  return { width: 68, height: 68, data }
}

it.each([[0, -.39, 80], [2, 0, 200], [2, .31, 80]])(
  'retains the line at rise %i, offset %f, contrast %i', (rise, offset, contrast) => {
    const src = line(rise, offset, contrast)
    expect(convertCandidates(src, opts).recommended).toBe('grid')
    const r = editorCandidates(src, opts)
    expect(r.recommendation.id).toBe('grid')
    // D78: a one-colour grid or Clean reduction is replaced by the raster route, so every style keeps
    // the line instead of returning a blank image.
    for (const id of ['grid', 'clean', 'smooth']) {
      const { report, image } = r.candidates.find(c => c.id === id)
      expect(report.output).toMatchObject({ colors: 2, transparent: false })
      expect(image.data[4 * (8 * 17 + 8)]).toBeLessThan(128)
      if (id !== 'smooth') expect(report).toMatchObject({ path: 'fallback-raster', route: 'raster' })
    }
  })

it('keeps manual grid and one-color intent, and leaves surviving lines alone', () => {
  const src = line(0, -.39, 80)
  for (const extra of [{ manualPeriod: [7, 25] }, { colors: 1 }, { palette: [[168, 168, 168]] }])
    expect(editorCandidates(src, { ...opts, ...extra }).recommended).toBe('grid')
  // A user-set grid is explicit: the grid route renders it even when the result is one color.
  expect(editorCandidates(src, { ...opts, manualPeriod: [7, 25] }).candidates.find(c => c.id === 'grid').report.path)
    .not.toBe('fallback-raster')
  expect(editorCandidates(line(0, .31, 80), opts).recommended).toBe('grid')
})

it('keeps direct wins', () => {
  const data = new Uint8ClampedArray(68 * 68 * 4)
  for (let y = 0; y < 68; y++) for (let x = 0; x < 68; x++)
    data.set([255 * ((Math.floor(x / 2) + Math.floor(y / 2)) % 2), 0, 0, 255], 4 * (68 * y + x))
  const src = { width: 68, height: 68, data }
  const recovered = editorCandidates(src, { targetW: 34, targetH: 34 })
  expect(recovered.recommendation.rule).toBe('exact-blocks')
  expect(editorCandidates(src, { targetW: 68, targetH: 68 }).recommended).toBe('original')
  const native = recovered.candidates.find(c => c.id === 'nearest').image
  expect(editorCandidates(native, { targetW: 68, targetH: 68 }).recommended).toBe('nearest')
})

it('does not promote slight periodic noise on a flat field', () => {
  const data = new Uint8ClampedArray(96 * 96 * 4)
  for (let p = 0; p < 96 * 96; p++) {
    const c = p % 11 === 0 ? 237 : 245
    data.set([c, c, c, 255], p * 4)
  }
  const r = editorCandidates({ width: 96, height: 96, data }, { ...opts, targetW: 16, targetH: 16 })
  expect(r.candidates.find(c => c.id === 'smooth').report.output.colors).toBeGreaterThan(1)
  expect(r.recommendation.rule).not.toBe('lost-foreground')
})

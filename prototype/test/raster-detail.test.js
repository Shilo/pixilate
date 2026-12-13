import { expect, it } from 'vitest'
import { convertCandidates, editorCandidates } from '../src/lib/core/pipeline.ts'

const targetW = 20, targetH = 16
const left = 7, right = 12, row = 7

// Draw on a smooth gradient with no latent pixel grid. The eye cores occupy about half a
// target cell per side, with feathered edges, a subpixel shift and deterministic raster noise.
function scene(seed, xs, { specks = false, smaller = false } = {}) {
  const width = (smaller ? 139 : 211) + seed % 11, height = (smaller ? 119 : 173) + seed % 13
  const data = new Uint8ClampedArray(width * height * 4)
  let state = seed
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    const u = (x + 0.5) * targetW / width, v = (y + 0.5) * targetH / height
    let contrast = 0
    for (const cx of xs) {
      const dx = Math.abs(u - cx - 0.5 - (seed % 3 - 1) * 0.025), dy = Math.abs(v - row - 0.5)
      const edge = Math.max(dx, dy)
      contrast = Math.max(contrast, specks ? (edge < 0.075 ? 150 : 0) : 62 * Math.max(0, Math.min(1, (0.30 - edge) / 0.11)))
    }
    const tone = 185 + 0.5 * u - 0.7 * v - contrast
    data.set([tone + (state >>> 29) - 3.5, tone - 9 + ((state >>> 24) & 7) - 3.5, tone - 18 + ((state >>> 19) & 7) - 3.5, 255], (y * width + x) * 4)
  }
  return { width, height, data }
}

function smooth(img) {
  const result = convertCandidates(img, { targetW, targetH, fit: 'stretch' })
  expect(['none', 'weak']).toContain(result.analysis.grid.class)
  const output = result.candidates.find(({ id }) => id === result.alias.smooth)
  expect(output.report.route).toBe('raster')
  expect(output.id).toBe(result.recommended)
  return output.image
}

function darkCells(image) {
  const dark = []
  for (let i = 0; i < image.data.length; i += 4) if (image.data[i] < 155) dark.push(i / 4)
  return dark
}

it.each([1, 2, 5, 7, 11, 17])('keeps both feathered eyes in the recommended raster pixels (seed %i)', (seed) => {
  expect(darkCells(smooth(scene(seed, [left, right])))).toEqual([row * targetW + left, row * targetW + right])
})

it.each([1, 5, 11, 102])('does not promote unpaired marks, repeated texture or matched speckle (seed %i)', (seed) => {
  expect(darkCells(smooth(scene(seed, [left])))).toEqual([])
  expect(darkCells(smooth(scene(seed, [left, 10, right])))).toEqual([])
  expect(darkCells(smooth(scene(seed, [left, right], { specks: true })))).toEqual([])
})

it.each([34, 41, 109])('recovers the pair at a different non-integer downscale (seed %i)', (seed) => {
  expect(darkCells(smooth(scene(seed, [left, right], { smaller: true })))).toEqual([row * targetW + left, row * targetW + right])
  expect(darkCells(smooth(scene(seed, [left, right], { smaller: true, specks: true })))).toEqual([])
})

it('leaves both dots muted when a different sampling phase makes the pair uncertain', () => {
  expect(darkCells(smooth(scene(27, [left, right], { smaller: true })))).toEqual([])
})

it('preserves matched details across different spacings without darkening texture', () => {
  const marks = (img) => darkCells(editorCandidates(img, { targetW, targetH, fit: 'stretch' })
    .candidates.find(c => c.id === 'smooth').image)
  let recovered = 0
  for (let seed = 100; seed < 132; seed++) {
    for (const xs of [[7, 12], [8, 10], [5, 11]]) {
      const actual = marks(scene(seed, xs))
      if (!actual.length) continue
      expect(actual).toEqual(xs.map(x => row * targetW + x))
      recovered++
    }
    expect(marks(scene(seed, [7, 10, 12]))).toEqual([])
    expect(marks(scene(seed, [8]))).toEqual([])
    expect(marks(scene(seed, [7, 12], { specks: true }))).toEqual([])
  }
  expect(recovered).toBeGreaterThanOrEqual(92)
}, 60_000)

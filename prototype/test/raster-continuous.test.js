import { expect, it } from 'vitest'
import { convert, editorCandidates, indexedToImage } from '../src/lib/core/pipeline.ts'
import { buildPalette } from '../src/lib/core/palette.ts'
import { cleanup } from '../src/lib/core/cleanup.ts'
import { resampleToTarget } from '../src/lib/core/resample.ts'
import { noGrid } from './synth.js'

const img = noGrid('shapes', 1)
const opts = { targetW: 24, targetH: Math.round(24 * img.height / img.width), fit: 'stretch' }

it('forms a same-shade pair instead of swapping neighboring isolated shades', () => {
  const source = {
    w: 2, h: 1, index: Int16Array.of(0, 1),
    palette: Float32Array.of(0.4, 0, 0, 0.5, 0, 0),
    rgb: Uint8Array.of(72, 72, 72, 99, 99, 99),
  }
  const result = cleanup(source, { dominance: Float32Array.of(0.3, 0.3) }, { continuous: 'poster' })
  expect([...result.index]).toEqual([1, 1])
  expect(result.changed.orphan).toBe(1)
  expect([...source.index]).toEqual([0, 1])
})

it('joins only similar shades in Smooth and protects a high-contrast pupil in both styles', () => {
  const source = {
    w: 5, h: 3, index: Int16Array.of(1,0,0,0,2, 0,0,2,0,0, 0,0,0,0,0),
    palette: Float32Array.of(0.6,0,0, 0.62,0,0, 0.1,0,0),
    rgb: Uint8Array.of(128,128,128, 134,134,134, 3,3,3),
  }
  for (const continuous of ['poster','shading']) {
    const { index } = cleanup(source, { dominance: new Float32Array(15) }, { continuous })
    expect(index[0]).toBe(0)
    expect(index[4]).toBe(continuous === 'poster' ? 0 : 2)
    expect(index[7]).toBe(2)
  }
})

function sampled(source, continuous) {
  const cells = resampleToTarget(source, opts.targetW, opts.targetH, continuous ? 0.5 : 0)
  const ix = buildPalette(cells)
  return indexedToImage(continuous ? cleanup(ix, cells, { continuous: 'shading' }) : ix)
}

it('keeps Clean’s smaller automatic palette separate from Smooth and Faithful', () => {
  const { candidates } = editorCandidates(img, opts)
  const get = id => candidates.find(c => c.id === id)
  const smooth = get('smooth'), clean = get('clean')
  expect(smooth.report.grid.class).toBe('none')
  expect(smooth.image).toEqual(sampled(img, true))
  expect(smooth.image).not.toEqual(sampled(img, false))
  expect(get('grid').image).toEqual(smooth.image)
  expect(smooth.report.output.colors).toBeGreaterThan(24)
  expect(clean.report.output.colors).toBeLessThanOrEqual(6)
  const poster = resampleToTarget(img, opts.targetW, opts.targetH, 0.25)
  const ix = buildPalette(poster, { colors: 6 })
  expect(clean.image).toEqual(indexedToImage(cleanup(ix, poster, { continuous: 'poster' })))
  expect(convert(img, { ...opts, cleanup: true }).image).toEqual(clean.image)
  expect(convert(img, { ...opts, cleanup: true, colors: 8 }).report.output.colors).toBeLessThanOrEqual(8)
})

it('keeps the original selector for alpha edges and explicit color keying', () => {
  const alpha = { ...img, data: img.data.slice() }
  alpha.data[3] = 0
  expect(convert(alpha, opts).image).toEqual(sampled(alpha, false))
  const background = { mode: 'key', key: [255,0,255], tolerance: 0 }
  expect(convert(img, { ...opts, background }).image).toEqual(sampled(img, false))
})

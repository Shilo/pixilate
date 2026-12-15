import { expect, it } from 'vitest'
import { convert, editorCandidates, indexedToImage } from '../src/lib/core/pipeline.ts'
import { buildPalette } from '../src/lib/core/palette.ts'
import { cleanup } from '../src/lib/core/cleanup.ts'
import { resampleToTarget, sampleHeavyOpaque } from '../src/lib/core/resample.ts'
import { createImage, srgbToOklab } from '../src/lib/core/color.ts'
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
  expect(clean.report.output.colors).toBeLessThanOrEqual(8)
  const poster = resampleToTarget(img, opts.targetW, opts.targetH, 0.9)
  const ix = buildPalette(poster, { colors: 8 })
  expect(clean.image).toEqual(indexedToImage(cleanup(ix, poster, { continuous: 'poster' })))
  expect(convert(img, { ...opts, cleanup: true }).image).toEqual(clean.image)
  expect(convert(img, { ...opts, cleanup: true, colors: 8 }).report.output.colors).toBeLessThanOrEqual(8)
})

it('keeps the original selector for sparse alpha defects and explicit color keying', () => {
  const alpha = { ...img, data: img.data.slice() }
  alpha.data[3] = 0
  expect(convert(alpha, opts).image).toEqual(sampled(alpha, false))
  const background = { mode: 'key', key: [255,0,255], tolerance: 0 }
  expect(convert(img, { ...opts, background }).image).toEqual(sampled(img, false))
})

it('weights visible samples without mixing transparent padding into the subject', () => {
  const cutout = noGrid('texture', 1)
  for (let i = 0; i < cutout.width * cutout.height; i++) {
    if (i % cutout.width < cutout.width / 5) cutout.data[i * 4 + 3] = 0
  }
  const targetW = 16, targetH = Math.round(targetW * cutout.height / cutout.width)
  const cells = resampleToTarget(cutout, targetW, targetH, 'sprite')
  const result = convert(cutout, { targetW, targetH, fit: 'stretch' })
  expect(result.image).toEqual(indexedToImage(cleanup(buildPalette(cells), cells, { continuous: 'shading' })))
  const solid = { ...cutout, data: cutout.data.slice() }
  for (let i = 0; i < solid.data.length; i += 4) solid.data.fill(255, i, i + 3)
  const rim = resampleToTarget(solid, targetW, targetH, 0.9)
  expect(rim.alpha[3]).toBe(255)
  expect(rim.lab[9]).toBeCloseTo(1, 5)
})

it('retains more than sixteen shades on a broad cutout ramp and honors explicit limits', () => {
  const ramp = createImage(251, 247)
  for (let y = 0; y < ramp.height; y++) for (let x = 0; x < ramp.width; x++) {
    ramp.data.set([x, y, 255 - x, x < 51 ? 0 : 255], 4 * (y * ramp.width + x))
  }
  const settings = { targetW: 16, targetH: 16, fit: 'stretch', cleanup: true }
  const auto = convert(ramp, settings)
  expect(auto.report.grid.class).toBe('none')
  expect(auto.report.output.colors).toBeGreaterThan(16)
  expect(auto.report.output.colors).toBeLessThanOrEqual(28)
  expect(convert(ramp, { ...settings, colors: 8 }).report.output.colors).toBeLessThanOrEqual(8)
})

it('keeps a narrow dark rim against white without averaging it into gray', () => {
  const image = createImage(84, 84)
  for (let y = 12; y < 72; y++) for (let x = 12; x < 72; x++) {
    const ink = Math.min(x, y, 83 - x, 83 - y) < 15
    const v = ink ? 12 : 252
    image.data.set([v, v, v, 255], 4 * (y * 84 + x))
  }
  for (const mode of ['sprite', 'flat']) {
    const cells = resampleToTarget(image, 7, 7, mode)
    for (let p = 0; p < 49; p++) {
      const x = p % 7, y = Math.floor(p / 7)
      const depth = Math.min(x, y, 6 - x, 6 - y)
      expect(cells.alpha[p]).toBe(depth ? 255 : 0)
      if (depth === 1) expect(cells.lab[p * 3]).toBeLessThan(0.2)
      if (depth > 1) expect(cells.lab[p * 3]).toBeGreaterThan(0.95)
    }
  }
})

it('keeps a bright isolated material accent when its neighbors are dark', () => {
  const source = {
    w: 3, h: 1, index: Int16Array.of(0, 1, 0),
    palette: Float32Array.of(0.2,0,0, 0.9,0,0),
    rgb: Uint8Array.of(36,36,36, 230,230,230),
  }
  const { index } = cleanup(source, { dominance: new Float32Array(3) }, { continuous: 'sprite' })
  expect([...index]).toEqual([0,1,0])
})

it('avoids a second opaque average once each subcell covers more than 4 by 4 pixels', () => {
  const image = noGrid('texture', 3)
  const targetW = Math.floor(image.width / 18), targetH = Math.floor(image.height / 18)
  const settings = { targetW, targetH, fit: 'stretch' }
  const cells = resampleToTarget(image, targetW, targetH)
  const palette = buildPalette(cells)
  const smooth = convert(image, settings)
  expect(smooth.report.grid.class).toBe('none')
  expect(smooth.image).toEqual(indexedToImage(palette))
  const picks = sampleHeavyOpaque(image, targetW, targetH)
  const clean = convert(image, { ...settings, cleanup: true })
  expect(clean.image).toEqual(indexedToImage(cleanup(buildPalette(picks, { colors: 48 }), picks, { continuous: 'shading' })))
  expect(clean.report.output.colors).toBeLessThanOrEqual(48)
  expect(convert(image, { ...settings, cleanup: true, colors: 8 }).report.output.colors).toBeLessThanOrEqual(8)
})

it('rejects point aliasing without mixing two source colors into a third', () => {
  const image = createImage(60, 20)
  for (let x = 0; x < 60; x++) for (let y = 0; y < 20; y++) {
    const white = (x >= 20 && x < 40) !== (x % 20 === 10 && y === 10)
    image.data.set(white ? [255,255,255,255] : [0,0,0,255], 4 * (60 * y + x))
  }
  const picks = sampleHeavyOpaque(image, 3, 1)
  expect([...picks.alpha]).toEqual([255,255,255])
  expect(picks.lab[0]).toBe(0)
  expect(picks.lab[3]).toBeCloseTo(1, 5)
  expect(picks.lab[6]).toBe(0)
})

it('bypasses a weak partial grid only for heavy automatic Clean reductions', () => {
  const image = createImage(320, 320)
  for (let y = 0; y < 320; y++) for (let x = 0; x < 320; x++) {
    const patch = x < 60 && y < 60 ? (Math.floor(x / 6) + Math.floor(y / 7)) % 2 * 40 : 0
    image.data.set([(x >> 1) + patch, (y >> 1) + patch, ((x + y) >> 2) + patch, 255], 4 * (320 * y + x))
  }
  const settings = { targetW: 16, targetH: 16, cleanup: true }
  const clean = convert(image, settings)
  expect(clean.report.grid.class).toBe('weak')
  expect(clean.report.route).toBe('raster')
  expect(convert(image, { ...settings, route: 'grid' }).report.route).toBe('grid')
  expect(convert(image, { ...settings, targetW: 20, targetH: 20 }).report.route).toBe('grid')
  const { candidates, recommended, recommendation } = editorCandidates(image, settings)
  expect(candidates.find(c => c.id === 'clean').image).toEqual(clean.image)
  expect(candidates.find(c => c.id === 'grid').report.route).toBe('grid')
  // D104: Clean is recommended exactly where that path applies
  expect([recommended, recommendation.rule]).toEqual(['clean', 'heavy-clean'])
  for (const other of [{ targetW: 20, targetH: 20 }, { trim: true }, { background: 'auto' }])
    expect(editorCandidates(image, { ...settings, ...other }).recommendation.rule).toBe('no-grid')
  for (let y = 0; y < 320; y++) for (let x = 0; x < 80; x++) image.data[4 * (320 * y + x) + 3] = 0 // a cutout
  expect(editorCandidates(image, settings).recommendation.rule).toBe('no-grid')
})

it('D106: samples the picture for heavy Clean reductions of a clear grid, but not near its own size', () => {
  // random colour per cell, one level of noise so the blocks are not exact
  const blocks = (cells, px) => {
    const image = createImage(Math.round(cells * px), Math.round(cells * px))
    for (let y = 0; y < image.height; y++) for (let x = 0; x < image.width; x++) {
      const i = Math.floor(y / px) * cells + Math.floor(x / px), n = (x * 7 + y * 13) % 3
      image.data.set([i * 73 % 250 + n, i * 151 % 250 + n, i * 199 % 250 + n, 255], 4 * (image.width * y + x))
    }
    return image
  }
  const clean = (image, size, more) => convert(image, { targetW: size, targetH: size, cleanup: true, ...more }).report
  const small = blocks(64, 8.37), large = blocks(24, 17.6)
  expect([clean(small, 30).grid.class, clean(small, 30).route]).toEqual(['grid', 'raster'])
  expect(editorCandidates(small, { targetW: 30, targetH: 30 }).recommended).not.toBe('clean') // D104 covers no or a weak grid only
  expect(clean(small, 32).path).toBe('grid-reduce-k') // half the count: every pixel covers 2 x 2 whole cells
  expect(clean(small, 30, { route: 'grid' }).route).toBe('grid')
  expect(clean(small, 30, { cleanup: false }).route).toBe('grid')
  expect([clean(large, 23).path, clean(large, 24).path]).toEqual(['grid-locked', 'grid-locked'])
})

it('keeps dark ink, relative shadows and bright glints in mixed cutout cells', () => {
  // One or two columns of a 4x4 footprint. The first stroke is dark but
  // close to its mean, the second is above the ink cutoff on a bright fill.
  for (const [ink, fill, width] of [[24, 88, 6], [112, 237, 3], [230, 30, 3]]) {
    const image = createImage(108, 108)
    for (let y = 12; y < 96; y++) for (let x = 12; x < 96; x++) {
      const v = x >= 51 && x < 51 + width && y >= 48 && y < 60 ? ink : fill
      image.data.set([v, v, v, 255], 4 * (y * 108 + x))
    }
    const selected = resampleToTarget(image, 9, 9)
    const clean = resampleToTarget(image, 9, 9, 'flat')
    const center = 4 * 9 + 4
    const L = selected.lab[3 * center]
    const expected = new Float64Array(3)
    srgbToOklab(ink, ink, ink, expected)
    expect(L).toBeCloseTo(expected[0], 5)
    expect(clean.lab[3 * center]).toBe(L)
    expect(clean.alpha).toEqual(selected.alpha)
  }
})

it('carries a narrow ink mark through cutout Clean quantization and cleanup', () => {
  const image = createImage(256, 256)
  for (let y = 17; y < 239; y++) for (let x = 18; x < 236; x++) {
    const ink = x >= 132 && x < 136 && y >= 128 && y < 144
    const rgb = ink ? [20, 32, 44] : [142 + x * 0.4, 155 + y * 0.35, 105 + x * 0.56]
    image.data.set([...rgb, 255], 4 * (y * 256 + x))
  }
  const clean = convert(image, { targetW: 16, targetH: 16, cleanup: true })
  expect(clean.report.grid.class).toBe('none')
  const p = 4 * (8 * 16 + 8)
  const [r, g, b, a] = clean.image.data.subarray(p, p + 4)
  const lab = new Float64Array(3)
  srgbToOklab(r, g, b, lab)
  expect(a).toBe(255)
  expect(lab[0]).toBeLessThanOrEqual(0.35)
})

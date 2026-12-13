// D78: a visible subject must never come out blank (fully transparent, or one colour where the source
// has several). Representative style-judge blanks: a soft eroded alpha matte and a sparse native field.
import { describe, expect, it } from 'vitest'
import { editorCandidates } from '../src/lib/core/pipeline.ts'
import { CANVAS_OPTS, proceduralSprites } from './fixtures.js'
import { degrade, PRESETS } from './synth.js'

const sprite = (seed, id) => proceduralSprites(seed).find((s) => s.id === id).img

/** The style-judge native config: the input is already at the target size, with AI-like noise. */
const NATIVE = {
  ...PRESETS['gpt-image-like'], cellSize: 1, supersample: 1, internalScale: 1, aniso: 0, phaseX: 0, phaseY: 0,
  driftAmp: 0, maxLocalScaleVar: 0, rotationDeg: 0, mixelRegions: 0, edgeBlurSigma: 0.3, noiseSigma: 0.7,
  paletteDrift: 1.5, cellJitter: 1, cellGradient: 2, textureAmp: 2, bgMode: 'keep-alpha',
}

function styles(img, target) {
  const r = editorCandidates(img, { ...CANVAS_OPTS, targetW: target.width, targetH: target.height })
  return Object.fromEntries(r.candidates.map((c) => [c.id, c]))
}

function visible(image) {
  const seen = new Set()
  let pixels = 0
  for (let p = 0; p < image.data.length; p += 4) {
    if (image.data[p + 3] < 128) continue
    pixels++
    seen.add((image.data[p] << 16) | (image.data[p + 1] << 8) | image.data[p + 2])
  }
  return { pixels, colors: seen.size }
}

describe('D78: no blank style output for a visible subject', () => {
  it('keeps a soft eroded alpha matte (proc-ui/soft-erode/s101)', () => {
    const { img, truth } = degrade(sprite(101, 'proc-ui'), { ...PRESETS['soft-alpha-erode'], cellSize: 6 }, 101)
    const T = truth.sprite
    const c = styles(img, T)
    for (const id of ['grid', 'clean']) {
      expect(c[id].report).toMatchObject({ path: 'fallback-raster', route: 'raster' })
      const v = visible(c[id].image)
      expect(v.pixels).toBeGreaterThan(100)
      expect(v.colors).toBeGreaterThan(1)
    }
    expect(visible(c.smooth.image).colors).toBeGreaterThan(1)
  })

  it('keeps sparse native content (proc-sparks/native/s103)', () => {
    const { img, truth } = degrade(sprite(103, 'proc-sparks'), NATIVE, 103)
    const T = truth.sprite
    const c = styles(img, T)
    for (const id of ['grid', 'clean', 'smooth']) expect(visible(c[id].image).pixels).toBeGreaterThan(0)
    expect(visible(c.grid.image).colors).toBeGreaterThan(1)
  })

  it('keeps content after a coarse opaque lattice stays itself (proc-ui/bicubic-x8)', () => {
    const src = sprite(1, 'proc-ui')
    const { img, truth } = degrade(src, PRESETS['bicubic-x8'], 1)
    const T = truth.sprite
    const c = styles(img, T)
    // An opaque lattice whose cells mix colours keeps its own coarse reduction (measured: the raster
    // route lowers exact-colour fidelity there), so it is allowed to stay one colour.
    expect(c.grid.report.path).not.toBe('fallback-raster')
    expect(visible(c.grid.image).pixels).toBeGreaterThan(0)
  })
})

describe('D78: the fallback never invents ink', () => {
  const lineField = () => {
    const w = 32, h = 24, img = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }
    const put = (x, y) => img.data.set([30, 90, 200, 255], 4 * (y * w + x))
    for (let x = 2; x < 30; x++) if (x !== 15) put(x, 11) // a deliberate 1-px gap at x = 15
    for (let y = 3; y < 22; y++) if (y !== 9) put(24, y) // an open vertical rule with a gap
    return img
  }
  const up = (img) => {
    const out = { width: img.width * 2, height: img.height * 2, data: new Uint8ClampedArray(img.data.length * 4) }
    for (let y = 0; y < out.height; y++) for (let x = 0; x < out.width; x++)
      out.data.set(img.data.subarray(4 * (((y / 2) | 0) * img.width + (x / 2 | 0)), 4 * (((y / 2) | 0) * img.width + (x / 2 | 0)) + 4), 4 * (y * out.width + x))
    return out
  }

  it('keeps a deliberate 1-px gap and a transparent background', () => {
    const src = lineField()
    const c = styles(up(src), src)
    for (const id of ['grid', 'clean', 'smooth']) {
      const im = c[id].image, px = (x, y) => im.data[4 * (y * im.width + x) + 3]
      expect(px(15, 11), `${id} horizontal gap`).toBe(0)
      expect(px(24, 9), `${id} vertical gap`).toBe(0)
      expect(px(4, 11), `${id} line`).toBe(255)
      expect(px(24, 4), `${id} rule`).toBe(255)
      expect(px(0, 0), `${id} background`).toBe(0)
      expect(px(6, 6), `${id} background`).toBe(0)
    }
  })

  it('leaves a fully transparent source transparent', () => {
    const img = { width: 16, height: 16, data: new Uint8ClampedArray(16 * 16 * 4) }
    for (const id of ['grid', 'clean', 'smooth']) {
      const c = editorCandidates(img, { ...CANVAS_OPTS, targetW: 8, targetH: 8 }).candidates.find((x) => x.id === id)
      if (c) expect(visible(c.image).pixels).toBe(0)
    }
  })
})

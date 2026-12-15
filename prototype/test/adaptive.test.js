// Adaptive style (route 'adaptive', editorCandidates id 'adaptive'): contract and guard tests.
import { describe, expect, it } from 'vitest'
import { convert, convertCandidates, editorCandidates } from '../src/lib/core/pipeline.ts'
import { noGrid, rng } from './synth.js'
import { proceduralSprites } from './fixtures.js'
import { indexImage, q4 } from './metrics.js'
import { render as renderMask } from '../scripts/letter-probe.mjs'

const adaptive = (img, opts) => editorCandidates(img, opts).candidates.find((c) => c.id === 'adaptive')
const colors = (img) => { const s = new Set(); for (let p = 0; p < img.data.length; p += 4) if (img.data[p + 3]) s.add(img.data.slice(p, p + 3).join()); return s }

/** Analytic line (adaptive-lines.mjs geometry): 17 x 17 target at `scale` source px per cell. */
function line({ rise, offset, thickness, contrast, cut, scale = 4 }) {
  const w = 17, h = 17, W = w * scale, H = h * scale, data = new Uint8ClampedArray(W * H * 4)
  const center = (x) => h / 2 + offset + rise * (x - w / 2) / 14
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = (x + 0.5) / scale, v = (y + 0.5) / scale
    const d = Math.max(Math.abs(v - center(u)) - thickness / 2, Math.abs(u - w / 2) - 7, cut ? 0.75 - Math.abs(u - w / 2) : -1)
    const c = 128 + contrast * Math.max(-0.5, Math.min(0.5, d * scale))
    data.set([c, c, c, 255], 4 * (y * W + x))
  }
  return { img: { width: W, height: H, data }, w, h, center }
}

/** Two flat regions with per-pixel noise and one small dark dot, no pixel grid (6.4 source px per output px). */
function noisyScene(seed) {
  const r = rng(seed, 'adaptive-test'), tw = 24, th = 20, s = 6.4, W = Math.round(tw * s), H = Math.round(th * s), data = new Uint8ClampedArray(W * H * 4)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = x / s, v = y / s, n = (r() - 0.5) * 36
    const c = (u - 12) ** 2 + (v - 7) ** 2 < 0.8 ? [20, 18, 30] : u + 0.3 * v < 13 ? [200, 120, 80] : [70, 130, 190]
    data.set([c[0] + n, c[1] + n, c[2] + n, 255], (y * W + x) * 4)
  }
  return { width: W, height: H, data }
}

describe('Adaptive style', () => {
  it('is deterministic: identical bytes across runs and entry points', () => {
    const img = noGrid('shapes', 3)
    const opts = { targetW: 40, targetH: 33, fit: 'stretch' }
    const a = adaptive(img, opts).image.data, b = adaptive(img, opts).image.data
    const c = convert(img, { ...opts, route: 'adaptive' }).image.data
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true)
    expect(Buffer.from(a).equals(Buffer.from(c))).toBe(true)
  })

  it('meets the output contract: exact size, binary alpha, palette limits', () => {
    const sprite = proceduralSprites(2).find((s) => s.id === 'proc-blob').img
    for (const fit of ['stretch', 'contain', 'cover']) for (const [tw, th] of [[7, 13], [16, 16], [31, 9]]) {
      for (const img of [noGrid('texture', 1), sprite]) {
        const r = convert(img, { targetW: tw, targetH: th, fit, route: 'adaptive' })
        expect([r.image.width, r.image.height]).toEqual([tw, th])
        for (let p = 3; p < r.image.data.length; p += 4) expect([0, 255]).toContain(r.image.data[p])
        expect(r.report.path).toBe('adaptive')
        expect(r.report.recipe.options.route).toBe('adaptive')
      }
    }
    const few = convert(noGrid('gradient', 2), { targetW: 32, targetH: 32, route: 'adaptive', colors: 5 })
    expect(colors(few.image).size).toBeLessThanOrEqual(5)
    const fixed = convert(noGrid('gradient', 2), { targetW: 32, targetH: 32, route: 'adaptive', palette: [[0, 0, 0], [255, 255, 255], [200, 40, 40]] })
    for (const c of colors(fixed.image)) expect(['0,0,0', '255,255,255', '200,40,40']).toContain(c)
  })

  it('never blanks thin lines and keeps both ends of an intact line', () => {
    for (const rise of [0, 2, 8]) for (const offset of [-0.39, 0.31]) for (const thickness of [0.55, 0.9]) for (const contrast of [80, -80, 200]) for (const cut of [false, true]) {
      const { img, w, h, center } = line({ rise, offset, thickness, contrast, cut })
      const out = convert(img, { targetW: w, targetH: h, fit: 'stretch', route: 'adaptive' }).image
      expect(colors(out).size).toBeGreaterThan(1)
      const ink = (x, y) => { const p = (y * w + x) * 4; return contrast > 0 ? out.data[p] < 128 : out.data[p] >= 128 }
      for (const x of [2, 14]) {
        let found = false
        for (let y = 0; y < h; y++) if (ink(x, y) && Math.abs(y + 0.5 - center(x + 0.5)) <= 1) found = true
        expect(found).toBe(true)
      }
      if (cut) for (let y = 0; y < h; y++) expect(ink(8, y)).toBe(false)
    }
  })

  it('merges noise into flat regions while keeping a small dot', () => {
    for (const seed of [1, 2, 3]) {
      const img = noisyScene(seed), opts = { targetW: 24, targetH: 20, fit: 'stretch' }
      const r = editorCandidates(img, opts), smooth = r.candidates.find((c) => c.id === 'smooth').image, out = r.candidates.find((c) => c.id === 'adaptive').image
      // two noisy regions and a dot: Smooth keeps dozens of noise shades (OBSERVED 83-88), Adaptive the three areas
      expect(colors(out).size).toBeLessThanOrEqual(4)
      expect(colors(smooth).size).toBeGreaterThan(20)
      expect(q4(indexImage(out)).noise).toBe(0)
      let dark = false
      for (let y = 6; y <= 8; y++) for (let x = 11; x <= 13; x++) if (out.data[(y * 24 + x) * 4] < 60) dark = true
      expect(dark).toBe(true)
    }
  })

  it('handles transparency with binary alpha and keeps an opaque silhouette', () => {
    const img = noGrid('shapes', 5), W = img.width, H = img.height
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if ((x - W / 2) ** 2 / (W * W) + (y - H / 2) ** 2 / (H * H) > 0.16) img.data[(y * W + x) * 4 + 3] = 0
    const out = convert(img, { targetW: 30, targetH: 30, fit: 'stretch', route: 'adaptive' }).image
    let opaque = 0
    for (let p = 3; p < out.data.length; p += 4) { expect([0, 255]).toContain(out.data[p]); opaque += out.data[p] ? 1 : 0 }
    expect(opaque).toBeGreaterThan(0.3 * 900)
    expect(opaque).toBeLessThan(0.7 * 900)
  })

  it('preserves the Smooth alpha mask, including the opening left by background removal', () => {
    const rows = [
      '.........', '.........', '..XX.XX..', '..X...X..', '..X...X..',
      '..X...X..', '..XXXXX..', '.........', '.........',
    ]
    const shape = { rows, w: 9, h: 9 }
    const variants = [
      { scale: 4, sigma: 0.5, phase: [0, 0] },
      { scale: 7, sigma: 1.1, phase: [-0.18, 0.23] },
    ]
    for (const variant of variants) for (const painted of [false, true]) {
      const img = renderMask(shape, variant)
      if (painted) for (let i = 0; i < img.data.length; i += 4) {
        const g = 255 - 223 * img.data[i + 3] / 255
        img.data.set([g, g, g, 255], i)
      }
      const opts = { targetW: shape.w, targetH: shape.h, fit: 'stretch', background: painted ? { key: [255, 255, 255], tolerance: 0.08 } : false }
      const smooth = convert(img, { ...opts, route: 'raster' })
      const adaptive = convert(img, { ...opts, route: 'adaptive' })
      const alpha = ({ image }) => image.data.filter((_, i) => i % 4 === 3)
      expect(adaptive.report.background).toEqual(smooth.report.background)
      expect(alpha(adaptive)).toEqual(alpha(smooth))
      expect(alpha(adaptive)[2 * shape.w + 4]).toBe(0)
      expect(alpha(adaptive)[6 * shape.w + 4]).toBe(255)
    }
  })

  it('falls back to the Smooth selection when there is nothing to adapt', () => {
    const img = noGrid('shapes', 2)
    const opts = { targetW: Math.ceil(img.width * 0.75), targetH: Math.ceil(img.height * 0.75), fit: 'stretch' }
    const a = convert(img, { ...opts, route: 'adaptive' }), s = convert(img, { ...opts, route: 'raster' })
    expect(Buffer.from(a.image.data).equals(Buffer.from(s.image.data))).toBe(true)
    expect(a.report.warnings.some((w) => w.startsWith('adaptive labeling skipped'))).toBe(true)
  })

  it('is an editor style only: convertCandidates and the recommendation ignore it', () => {
    const img = noGrid('texture', 4), opts = { targetW: 32, targetH: 32, fit: 'stretch' }
    const e = editorCandidates(img, opts), c = convertCandidates(img, opts)
    expect(e.candidates.map((x) => x.id)).toContain('adaptive')
    expect(c.candidates.map((x) => x.id)).not.toContain('adaptive')
    expect(e.recommended).not.toBe('adaptive')
    expect(() => convert(img, { ...opts, route: 'kopf' })).toThrow(/route must be/)
  })
})

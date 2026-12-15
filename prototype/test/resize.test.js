// D78: the plain resize behind the Original style (src/lib/core/resize.ts, docs/reviews/original-resize.md).
import { describe, expect, test } from 'vitest'
import { resizeImage } from '../src/lib/core/resize.ts'
import { originalStyle, editorCandidates } from '../src/lib/core/pipeline.ts'
import { canonicalHash } from '../src/lib/core/canonical.ts'

const make = (width, height, f) => {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set(f(x, y), 4 * (y * width + x))
  return { width, height, data }
}
/** Deterministic pseudo-random RGBA (no Math.random). */
const noise = (width, height, seed = 1) => {
  let s = seed >>> 0
  const next = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) >>> 24
  return make(width, height, () => [next(), next(), next(), next() < 64 ? 0 : next()])
}
const px = (img, x, y) => Array.from(img.data.subarray(4 * (y * img.width + x), 4 * (y * img.width + x) + 4))

describe('resizeImage', () => {
  test('returns exactly the requested size, from 1 x 1 to extreme ratios', () => {
    const cases = [[1, 1, 1, 1], [1, 1, 64, 64], [1, 1, 1024, 3], [3, 700, 8, 8], [700, 3, 1024, 1], [64, 64, 1024, 1024], [2048, 9, 64, 64], [13, 17, 8, 8], [17, 13, 16 * 17, 16 * 13]]
    for (const [sw, sh, w, h] of cases) {
      const out = resizeImage(noise(sw, sh, sw * sh), w, h)
      expect([out.width, out.height, out.data.length]).toEqual([w, h, w * h * 4])
    }
  })

  test('is deterministic and pinned', async () => {
    const src = noise(97, 61, 7)
    const a = resizeImage(src, 40, 90), b = resizeImage(src, 40, 90)
    expect(a.data).toEqual(b.data)
    // Pinned hashes: a change here is an engine behaviour change (record it as a Deviations row).
    expect(await canonicalHash(a)).toMatchInlineSnapshot(`"7768a65bca015a84c01aee18c0042ec6285c9e168b0d072f8a99bd9a78adf36c"`)
    expect(await canonicalHash(resizeImage(src, 13, 7))).toMatchInlineSnapshot(`"617c85663be7f5b2698fbdcf2ff50f88562a676a08e7ed964acbd8e7d7e11aeb"`)
    expect(await canonicalHash(resizeImage(src, 300, 200))).toMatchInlineSnapshot(`"2827cebf8f097fa7753964cad61204a8323730a12f9d5d4a4c804fe8ea07d337"`)
  })

  test('the same size is a copy, with RGB under alpha 0 cleared', () => {
    const src = noise(31, 19, 3)
    const out = resizeImage(src, 31, 19)
    for (let p = 0; p < src.data.length; p += 4) {
      if (src.data[p + 3]) expect(px(out, (p / 4) % 31, Math.floor(p / 4 / 31))).toEqual(Array.from(src.data.subarray(p, p + 4)))
      else expect(Array.from(out.data.subarray(p, p + 4))).toEqual([0, 0, 0, 0])
    }
  })

  test('a constant image stays constant, opaque or semi-transparent', () => {
    for (const c of [[10, 200, 99, 255], [255, 0, 128, 77], [3, 3, 3, 1]]) {
      const src = make(37, 23, () => c)
      for (const [w, h] of [[5, 4], [37, 23], [100, 7], [512, 400], [1, 1]]) {
        const out = resizeImage(src, w, h)
        let bad = 0
        for (let p = 0; p < out.data.length; p += 4) if (c.some((v, k) => out.data[p + k] !== v)) bad++
        expect(bad).toBe(0)
      }
    }
  })

  test('a linear ramp is reproduced when reducing and when enlarging', () => {
    const ramp = make(256, 2, (x) => [x, 255 - x, x >> 1, 255])
    const down = resizeImage(ramp, 64, 2) // symmetric triangle: 4i + 1.5 away from the clipped ends
    for (let i = 1; i < 63; i++) expect(Math.abs(px(down, i, 0)[0] - (4 * i + 1.5))).toBeLessThanOrEqual(0.5)
    const small = make(16, 1, (x) => [16 * x, 0, 0, 255])
    const up = resizeImage(small, 64, 1) // bilinear: centre at (i + 0.5) / 4 - 0.5 source px, edges clamped
    for (let i = 0; i < 64; i++) {
      const c = Math.min(15, Math.max(0, (i + 0.5) / 4 - 0.5))
      expect(Math.abs(px(up, i, 0)[0] - 16 * c)).toBeLessThanOrEqual(0.5)
    }
  })

  test('never leaves the range of the source (no ringing or overshoot)', () => {
    const src = make(40, 40, (x, y) => ((x >> 3) + (y >> 2)) & 1 ? [200, 64, 120, 255] : [64, 190, 70, 255])
    for (const [w, h] of [[7, 9], [40, 13], [333, 333], [16, 640]]) {
      const out = resizeImage(src, w, h)
      let bad = 0
      for (let p = 0; p < out.data.length; p += 4) if (out.data[p] < 64 || out.data[p] > 200 || out.data[p + 1] < 64 || out.data[p + 1] > 190 || out.data[p + 2] < 70 || out.data[p + 2] > 120) bad++
      expect(bad).toBe(0)
    }
  })

  test('transparent pixels do not bleed colour into visible ones', () => {
    // Left half opaque red, right half transparent with stray green RGB (a non-canonical source).
    const src = make(32, 8, (x) => (x < 16 ? [220, 20, 30, 255] : [0, 255, 0, 0]))
    for (const [w, h] of [[5, 3], [12, 8], [100, 30], [512, 128]]) {
      const out = resizeImage(src, w, h)
      let soft = 0, bad = 0
      for (let p = 0; p < out.data.length; p += 4) {
        const rgb = out.data[p + 3] ? [220, 20, 30] : [0, 0, 0]
        if (rgb.some((v, k) => out.data[p + k] !== v)) bad++
        if (out.data[p + 3] && out.data[p + 3] < 255) soft++
      }
      expect(bad).toBe(0)
      if (w !== 32 && w % 2 === 1) expect(soft).toBeGreaterThan(0) // a straddling column keeps partial alpha
    }
    const clear = resizeImage(make(9, 9, () => [50, 60, 70, 0]), 30, 2)
    expect(clear.data.every((v) => v === 0)).toBe(true)
  })

  test('a crop resizes only the box', () => {
    const src = noise(50, 40, 11)
    const box = [7, 3, 41, 30], crop = make(34, 27, (x, y) => px(src, x + 7, y + 3))
    expect(resizeImage(src, 20, 15, box).data).toEqual(resizeImage(crop, 20, 15).data)
    expect(resizeImage(src, 100, 90, box).data).toEqual(resizeImage(crop, 100, 90).data)
  })

  test('2048 px to 64 px and 64 px to 1024 px stay fast', () => {
    const big = make(2048, 2048, (x, y) => [x & 255, y & 255, (x ^ y) & 255, 255]), small = noise(64, 64, 5)
    let t = performance.now()
    resizeImage(big, 64, 64)
    const down = performance.now() - t
    t = performance.now()
    resizeImage(small, 1024, 1024)
    const up = performance.now() - t
    expect(down).toBeLessThan(1500)
    expect(up).toBeLessThan(1500)
  })
})

describe('Original style', () => {
  const src = make(60, 30, (x, y) => [x * 4, y * 8, 128, 255])

  test('without a size, or at the source size, it is the unchanged source', () => {
    for (const r of [originalStyle(src), originalStyle(src, { targetW: 60, targetH: 30 }), originalStyle(src, { targetW: 60, targetH: 30, fit: 'cover' })]) {
      expect(r.image.data).toEqual(src.data)
      expect(r.report.path).toBe('noop')
    }
  })

  test('honours the size with contain, cover and stretch', () => {
    const contain = originalStyle(src, { targetW: 20, targetH: 20, fit: 'contain' })
    expect([contain.image.width, contain.image.height]).toEqual([20, 20])
    expect(contain.report.fit).toMatchObject({ resized: [20, 10], offset: [0, 5], crop: null })
    expect(px(contain.image, 10, 2)).toEqual([0, 0, 0, 0]) // letterbox stays transparent
    expect(px(contain.image, 10, 9)[3]).toBe(255)
    const cover = originalStyle(src, { targetW: 20, targetH: 20, fit: 'cover' })
    expect(cover.report.fit).toMatchObject({ resized: [20, 20], crop: [15, 0, 45, 30] })
    expect(cover.image.data).toEqual(resizeImage(src, 20, 20, [15, 0, 45, 30]).data)
    const stretch = originalStyle(src, { targetW: 8, targetH: 64, fit: 'stretch' })
    expect(stretch.image.data).toEqual(resizeImage(src, 8, 64).data)
    expect(stretch.report.warnings.some((w) => w.startsWith('aspect distortion'))).toBe(true)
    for (const r of [contain, cover, stretch]) expect(r.report.path).toBe('resize')
  })

  test('the editor offers Original at the chosen size and other styles keep their outputs', () => {
    const img = noise(48, 48, 9)
    const opts = { targetW: 16, targetH: 16 }
    const styles = editorCandidates(img, opts).candidates
    const original = styles.find((c) => c.id === 'original')
    expect(original.image.data).toEqual(originalStyle(img, opts).image.data)
    expect(styles.filter((c) => c.id !== 'original').every((c) => c.image.width === 16 && c.image.height === 16)).toBe(true)
    // Background and manual grid affect Original only when used to determine a trim rectangle.
    const tooled = editorCandidates(img, { ...opts, background: 'auto', manualPeriod: [3, 3] }).candidates.find((c) => c.id === 'original')
    expect(tooled.image.data).toEqual(original.image.data)
  })

  test('the recipes of Nearest and Bilinear give the same pixels again, also after a user-set grid, Trim or background removal', () => {
    const square = make(240, 240, (x, y) => [x, y, (x + y) >> 1, 255])
    const framed = make(120, 120, (x, y) => x >= 31 && x < 97 && y >= 22 && y < 101 ? [(x * 5) % 200, (y * 3) % 200, 90, 255] : [255, 255, 255, 255])
    const clear = make(120, 120, (x, y) => x >= 31 && x < 97 && y >= 22 && y < 101 ? [(x * 5) % 200, (y * 3) % 200, 90, 255] : [0, 0, 0, 0])
    const grid = { targetW: 24, targetH: 22, manualPeriod: [240 / 24, 240 / 22] }
    let differed = 0
    for (const [img, opts] of [[square, grid], [framed, { targetW: 30, targetH: 30, background: 'auto', manualPeriod: [4, 4] }], [clear, { targetW: 20, targetH: 30, trim: true, manualPeriod: [5, 5] }], [clear, { targetW: 20, targetH: 30, trim: { basis: 'cells' } }]])
      for (const c of editorCandidates(img, opts).candidates) if (c.id === 'nearest' || c.id === 'original') {
        const again = (options) => editorCandidates(img, options).candidates.find((k) => k.id === c.id).image.data
        expect(again(c.report.recipe.options), c.id).toEqual(c.image.data)
        if (Buffer.compare(Buffer.from(again({ ...c.report.recipe.options, manualPeriod: null, trim: false })), Buffer.from(c.image.data))) differed++
      }
    expect(differed).toBe(6) // what a recipe without the grid and Trim would have given
  })

  test('all editor styles report the pixel trim box when no lattice is detected', () => {
    const subject = noise(5, 4, 11)
    const img = make(9, 8, (x, y) => x >= 1 && x < 6 && y >= 2 && y < 6 ? px(subject, x - 1, y - 2) : [0, 0, 0, 0])
    const opts = { targetW: 10, targetH: 8 }
    const expected = editorCandidates(subject, opts).candidates
    const { candidates } = editorCandidates(img, { ...opts, trim: true })
    expect(candidates).toHaveLength(6)
    for (const c of candidates) {
      expect(c.report.trim.box).toEqual([1, 2, 6, 6])
      expect(c.report.trim.cells).toBeUndefined()
      if (c.id === 'original' || c.id === 'nearest') expect(c.image.data).toEqual(expected.find(e => e.id === c.id).image.data)
    }
  })
})

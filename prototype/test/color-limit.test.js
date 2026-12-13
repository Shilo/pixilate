// D76: the colour limit applies to every editor style, Original and Nearest included. With 'auto' the direct
// styles stay byte-identical to the unlimited source / nearest sampling.
import { describe, expect, it } from 'vitest'
import { editorCandidates, originalStyle } from '../src/lib/core/pipeline.ts'
import { canonicalize } from '../src/lib/core/canonical.ts'
import { degrade, PRESETS, noGrid } from './synth.js'
import { proceduralSprites, readPng, repoPath } from './fixtures.js'

const LIMITS = [4, 8, 16, 32, 64]

/** Distinct RGB of visible (alpha > 0) pixels, and whether every alpha is 0 or 255. */
function census({ data }) {
  const seen = new Set()
  let binary = true
  for (let p = 0; p < data.length; p += 4) {
    if (data[p + 3] !== 0 && data[p + 3] !== 255) binary = false
    if (data[p + 3]) seen.add((data[p] << 16) | (data[p + 1] << 8) | data[p + 2])
  }
  return { colors: seen.size, binary }
}

/** Aseprite-convention nearest sampling (stretch fit), the D69 reference. */
function nearestRef(img, w, h) {
  const out = new Uint8ClampedArray(w * h * 4), dx = img.width / w, dy = img.height / h
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const s = 4 * (Math.floor(y * dy) * img.width + Math.floor(x * dx))
    out.set(img.data.subarray(s, s + 4), 4 * (y * w + x))
  }
  return out
}

/** Smooth opaque photo-like image with thousands of colours. */
function photo(w = 120, h = 90) {
  const data = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = 4 * (y * w + x)
    data[p] = (x * 255) / (w - 1); data[p + 1] = (y * 255) / (h - 1); data[p + 2] = ((x * y) % 97) * 2 + 30; data[p + 3] = 255
  }
  return { width: w, height: h, data }
}

const blob = proceduralSprites(1)[0].img
const IMAGES = [
  ['lighthouse sample', readPng(repoPath('app/public/samples/lighthouse.png')), 48],
  ['potion sample', readPng(repoPath('app/public/samples/potion.png')), 24],
  ['opaque photo', photo(), 40],
  ['no-grid gradient', noGrid('gradient', 3), 33],
  ['transparent AI sprite', degrade(blob, PRESETS['gpt-image-like'], 7).img, 21],
]

describe('every style honours the colour limit', () => {
  it.each(IMAGES)('%s', (_, img, w) => {
    const h = Math.max(1, Math.round((w * img.height) / img.width))
    const auto = editorCandidates(img, { targetW: w, targetH: h }).candidates
    for (const n of LIMITS) {
      const { candidates } = editorCandidates(img, { targetW: w, targetH: h, colors: n })
      const ids = candidates.map((c) => c.id)
      expect(ids).toEqual(expect.arrayContaining(['original', 'nearest', 'grid', 'clean', 'smooth']))
      for (const c of candidates) {
        const { colors, binary } = census(c.image)
        expect(colors, `${c.id} at ${n}`).toBeLessThanOrEqual(n)
        expect(binary, `${c.id} at ${n}`).toBe(true)
        expect(c.report.output.colors, `${c.id} at ${n}`).toBe(colors)
        expect(c.report.output.colorsAllowed).toBe(n)
      }
      // D78: Original follows the chosen size, like every other style.
      const original = candidates.find((c) => c.id === 'original')
      expect([original.image.width, original.image.height]).toEqual([w, h])
      // The limit never changes another style's geometry: same sizes as with 'auto'.
      for (const c of candidates) {
        const a = auto.find((x) => x.id === c.id)
        if (a) expect([c.image.width, c.image.height]).toEqual([a.image.width, a.image.height])
      }
    }
  }, 60000)
})

describe('direct styles with a colour limit', () => {
  it("'auto' keeps Original and Nearest byte-identical and unreported", () => {
    const img = degrade(blob, PRESETS['gpt-image-like'], 7).img
    const o = originalStyle(img)
    expect(Buffer.from(o.image.data).equals(Buffer.from(canonicalize(img).data))).toBe(true)
    expect(o.report.output.colors).toBe(null)
    expect(o.report.recipe.alphaPolicy).toBe('Preserve')
    const nearest = editorCandidates(img, { targetW: 21, targetH: 21, fit: 'stretch' }).candidates.find((c) => c.id === 'nearest')
    expect(Buffer.from(nearest.image.data).equals(Buffer.from(nearestRef(img, 21, 21)))).toBe(true)
    expect(nearest.report.output.colors).toBe(null)
    // D78: the editor's Original is the resized source; with 'auto' it keeps partial alpha and reports no count.
    const resized = editorCandidates(img, { targetW: 21, targetH: 21 }).candidates.find((c) => c.id === 'original')
    expect([resized.image.width, resized.image.height]).toEqual([21, 21])
    expect(resized.report.output.colors).toBe(null)
    expect(resized.report.recipe.alphaPolicy).toBe('Preserve')
  })

  it('partial alpha becomes Binary(128) and a limit above the colours present keeps every colour', () => {
    // 4 x 1: two opaque colours, alpha 127 (dropped), alpha 128 (kept, made opaque)
    const img = { width: 4, height: 1, data: new Uint8ClampedArray([10, 20, 30, 255, 200, 100, 0, 255, 50, 50, 50, 127, 90, 80, 70, 128]) }
    const o = originalStyle(img, { colors: 8 })
    expect(Array.from(o.image.data)).toEqual([10, 20, 30, 255, 200, 100, 0, 255, 0, 0, 0, 0, 90, 80, 70, 255])
    expect(o.report.output).toMatchObject({ colors: 3, colorsAllowed: 8, transparent: true })
    expect(o.report.alphaPolicy).toBe('Binary(128)')
    expect(o.report.recipe.alphaPolicy).toBe('Binary(128)')
    expect(o.report.recipe.options.colors).toBe(8)
  })

  it('reduces to the limit with entries taken from the source colours, deterministically', () => {
    const img = photo()
    const a = originalStyle(img, { colors: 4 }), b = originalStyle(img, { colors: 4 })
    expect(Buffer.from(a.image.data).equals(Buffer.from(b.image.data))).toBe(true)
    expect(census(a.image).colors).toBe(4)
    const source = new Set()
    for (let p = 0; p < img.data.length; p += 4) source.add((img.data[p] << 16) | (img.data[p + 1] << 8) | img.data[p + 2])
    for (let p = 0; p < a.image.data.length; p += 4) expect(source.has((a.image.data[p] << 16) | (a.image.data[p + 1] << 8) | a.image.data[p + 2])).toBe(true)
  })

  it.each([['contain', 30, 12], ['cover', 30, 12], ['stretch', 7, 19], ['contain', 8, 8]])('Nearest with fit %s at %s x %s', (fit, w, h) => {
    const img = degrade(blob, PRESETS['gpt-image-like'], 7).img
    for (const n of LIMITS) {
      const c = editorCandidates(img, { targetW: w, targetH: h, fit, colors: n }).candidates.find((x) => x.id === 'nearest')
      expect([c.image.width, c.image.height]).toEqual([w, h])
      expect(census(c.image).colors).toBeLessThanOrEqual(n)
      expect(census(c.image).binary).toBe(true)
      expect(c.report.output.colors).toBe(census(c.image).colors)
    }
  })

  it('combines with background removal and crop to subject without changing Original geometry', () => {
    const img = degrade(blob, PRESETS['gpt-image-like'], 7).img
    const { candidates } = editorCandidates(img, { targetW: 16, targetH: 16, background: 'auto', trim: { basis: 'cells' }, colors: 8 })
    for (const c of candidates) expect(census(c.image).colors).toBeLessThanOrEqual(8)
    // Original ignores background removal and trim but follows the size (D78).
    const original = candidates.find((c) => c.id === 'original')
    expect([original.image.width, original.image.height]).toEqual([16, 16])
  })

  it('a large source keeps every opaque pixel', () => {
    const img = photo(700, 400)
    let opaque = 0
    for (let p = 0; p < img.data.length; p += 4) if ((p / 4) % 9 === 0) img.data[p + 3] = 0; else opaque++
    for (const n of LIMITS) {
      const o = originalStyle(img, { colors: n })
      const c = census(o.image)
      expect(c.colors).toBeLessThanOrEqual(n)
      expect(c.binary).toBe(true)
      let kept = 0
      for (let p = 3; p < o.image.data.length; p += 4) if (o.image.data[p]) kept++
      expect(kept).toBe(opaque)
    }
    // a sparse source still keeps both colours
    const sparse = { width: 1000, height: 300, data: new Uint8ClampedArray(1000 * 300 * 4) }
    sparse.data.set([1, 2, 3, 255, 200, 9, 9, 255], 4 * 1001)
    expect(Array.from(originalStyle(sparse, { colors: 4 }).image.data.subarray(4 * 1001, 4 * 1003))).toEqual([1, 2, 3, 255, 200, 9, 9, 255])
  }, 60000)

  it('a fully transparent source reports zero colours', () => {
    const img = { width: 3, height: 2, data: new Uint8ClampedArray(24) }
    expect(originalStyle(img, { colors: 4 }).report.output.colors).toBe(0)
  })
})

it.each([1, 2, 127, 128])('a repeating texture keeps the dominant green and thin blue line (seed %i)', seed => {
  const width = 768, height = 384, data = new Uint8ClampedArray(width * height * 4)
  const line = 2 * seed + 1
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const rgba = y === line ? [0, 0, 255, 255] : x % 2 || y % 2
      ? [0, 250 + (x + y + seed) % 6, 0, 255] : [255, 0, 0, 255]
    data.set(rgba, 4 * (y * width + x))
  }
  const image = { width, height, data }
  const out = originalStyle(image, { colors: 4 }).image.data
  expect(out[5]).toBeGreaterThanOrEqual(250)
  expect(out[4 * line * width + 2]).toBe(255)
  expect(Buffer.from(originalStyle(image, { colors: 4 }).image.data).equals(Buffer.from(out))).toBe(true)
})

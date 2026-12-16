import { describe, expect, it } from 'vitest'
import { quarterDetail, quarterTones, sampleCells } from '../src/lib/core/sample.ts'
import { convert } from '../src/lib/core/pipeline.ts'
import { degrade, PRESETS } from './synth.js'
import { proceduralSprites } from './fixtures.js'
import { srgbToOklab } from '../src/lib/core/color.ts'

const rng = (s) => () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)
// near-black, not #000: ±6 sRGB noise on pure black spans ~0.1 ΔEOK, which no per-cell sampler can undo
const PAL = [[24, 20, 37], [29, 43, 83], [126, 37, 83], [0, 135, 81], [171, 82, 54], [95, 87, 79], [194, 195, 199], [255, 241, 232], [255, 0, 77], [255, 163, 0], [41, 173, 255], [255, 119, 168]]

/** 16x16 sprite of palette indices (-1 = transparent corner), rendered at `period` px per cell, 3x3 blur, ±noise. */
function fixture(period, { noise = 6, seed = 1 } = {}) {
  const r = rng(seed), N = 16, sprite = new Int8Array(N * N)
  for (let i = 0; i < N * N; i++) sprite[i] = (r() * PAL.length) | 0
  sprite[0] = sprite[1] = -1
  const S = Math.round(N * period), raw = new Float64Array(S * S * 4)
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const v = sprite[Math.min(N - 1, Math.floor(y / period)) * N + Math.min(N - 1, Math.floor(x / period))]
    const c = v < 0 ? [0, 0, 0, 0] : [...PAL[v], 255]
    for (let k = 0; k < 4; k++) raw[(y * S + x) * 4 + k] = c[k]
  }
  const data = new Uint8ClampedArray(S * S * 4)
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) for (let k = 0; k < 4; k++) {
    let s = 0, n = 0
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const xx = x + i, yy = y + j
      if (xx >= 0 && yy >= 0 && xx < S && yy < S) { s += raw[(yy * S + xx) * 4 + k]; n++ }
    }
    data[(y * S + x) * 4 + k] = s / n + (k < 3 ? (r() * 2 - 1) * noise : 0)
  }
  const axis = { period, phase: 0, count: N, cuts: Float64Array.from({ length: N + 1 }, (_, i) => Math.min(S, i * period)) }
  return { img: { width: S, height: S, data }, grid: { x: axis, y: axis, class: 'grid' }, sprite }
}

function accuracy(cells, sprite) {
  let good = 0
  const t = new Float64Array(3)
  for (let c = 0; c < sprite.length; c++) {
    if (sprite[c] < 0) { if (!cells.alpha[c]) good++; continue }
    srgbToOklab(...PAL[sprite[c]], t, 0)
    const dE = Math.hypot(t[0] - cells.lab[c * 3], t[1] - cells.lab[c * 3 + 1], t[2] - cells.lab[c * 3 + 2])
    if (cells.alpha[c] && dE < 0.02) good++
  }
  return good / sprite.length
}

describe('sampleCells', () => {
  it('recovers sprite colors from a x10 blurred, noisy upscale', () => {
    const { img, grid, sprite } = fixture(10)
    const cells = sampleCells(img, grid)
    expect(cells.w).toBe(16)
    expect(accuracy(cells, sprite)).toBeGreaterThanOrEqual(0.98)
  })

  it('handles fractional cuts (period 10.3125)', () => {
    const { img, grid, sprite } = fixture(10.3125, { seed: 7 })
    expect(accuracy(sampleCells(img, grid), sprite)).toBeGreaterThanOrEqual(0.98)
  })

  it('trimmed mean stays accurate and alpha is binary', () => {
    const { img, grid, sprite } = fixture(10, { seed: 3 })
    const cells = sampleCells(img, grid)
    expect(accuracy(cells, sprite)).toBeGreaterThanOrEqual(0.98)
    expect(cells.alpha[0]).toBe(0)
    expect(cells.alpha.every((a) => a === 0 || a === 255)).toBe(true)
  })

  it('dominance drops on a half/half cell and the color still exists in the cell', () => {
    const data = new Uint8ClampedArray(12 * 12 * 4) // inset 3 -> 6x6 interior, split 3/3
    for (let p = 0; p < 144; p++) { const c = p % 12 < 6 ? [255, 0, 0] : [0, 0, 255]; data.set([...c, 255], p * 4) }
    const axis = { count: 1, cuts: Float64Array.from([0, 12]) }
    const cells = sampleCells({ width: 12, height: 12, data }, { x: axis, y: axis })
    expect(cells.dominance[0]).toBeCloseTo(0.5, 5)
    const t = new Float64Array(3)
    srgbToOklab(255, 0, 0, t, 0)
    expect(cells.lab[0]).toBeCloseTo(t[0], 5)
  })

  it('flags pure cells only when every inset pixel is identical', () => {
    expect(sampleCells(fixture(10, { noise: 0 }).img, fixture(10).grid).pure.every((v) => v === 1)).toBe(true)
    const noisy = sampleCells(fixture(10).img, fixture(10).grid)
    expect(noisy.pure.filter((v, i) => noisy.alpha[i]).some((v) => v === 1)).toBe(false)
  })

  it('flags cells whose interior is mostly masked', () => {
    const { img, grid } = fixture(10)
    const mask = new Uint8Array(160 * 160)
    for (let y = 150; y < 160; y++) for (let x = 140; x < 160; x++) mask[y * 160 + x] = 1
    const cells = sampleCells(img, grid, { mask })
    expect(Array.from(cells.masked).reduce((a, b) => a + b)).toBe(2)
    expect(cells.masked[255] + cells.masked[254]).toBe(2)
  })

  it('is deterministic', () => {
    const { img, grid } = fixture(10.3125, { seed: 9 })
    const a = sampleCells(img, grid), b = sampleCells(img, grid)
    expect(Buffer.from(a.lab.buffer).equals(Buffer.from(b.lab.buffer))).toBe(true)
    expect(Buffer.from(a.dominance.buffer).equals(Buffer.from(b.dominance.buffer))).toBe(true)
  })
})

describe('half-size detail (D131)', () => {
  // 12 px blocks, some with a 6 px mark in one quarter, as AI pictures mix them
  const blocks = (marks) => {
    const n = 24, px = 12, size = n * px, data = new Uint8ClampedArray(size * size * 4)
    const tone = (x, y) => ((x * 7 + y * 5 + (x >> 2) * 3) % 4) * 50 + 40
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const cx = Math.floor(x / px), cy = Math.floor(y / px), v = tone(cx, cy)
      const mark = marks && cx % 3 === 1 && cy % 2 === 1 && x % px < 6 && y % px < 6
      data.set(mark ? [255, 240, 80, 255] : [v, v, Math.min(255, v + 30), 255], 4 * (y * size + x))
      if (!mark && (x * 31 + y * 17) % 23 === 0) data[4 * (y * size + x)] += 2 // keep the blocks from being exact art
    }
    // one whole cell in the mark's colour puts it in the palette
    for (let y = 0; y < px; y++) for (let x = 0; x < px * 4; x++) data.set([255, 240, 80, 255], 4 * (y * size + x))
    return { width: size, height: size, data }
  }
  const at = (image, x, y) => [...image.data.subarray(4 * (y * image.width + x), 4 * (y * image.width + x) + 3)]
  const opts = (k) => ({ targetW: 24 * k, targetH: 24 * k, manualPeriod: [12, 12] })

  it('shows marks of half a cell at twice the size and says so at the size of the grid', () => {
    const img = blocks(true)
    expect(convert(img, opts(1)).report.warnings).toContain('finer detail at twice the size')
    const { image } = convert(img, opts(2))
    const [r, , b] = at(image, 2, 2) // cell 1,1: its first quarter
    expect(r - b).toBeGreaterThan(120)
    const [r2, , b2] = at(image, 3, 3)
    expect(b2).toBeGreaterThanOrEqual(r2)
  })

  it('copies the cells when the picture has no such marks', () => {
    const img = blocks(false), one = convert(img, opts(1)), two = convert(img, opts(2))
    expect(one.report.warnings).not.toContain('finer detail at twice the size')
    for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) expect(at(two.image, x, y)).toEqual(at(one.image, x >> 1, y >> 1))
  })

  it('does not offer twice-size detail on a fully transparent picture', () => {
    const img = { width: 17, height: 19, data: new Uint8ClampedArray(17 * 19 * 4) }
    const result = convert(img, { targetW: 2, targetH: 2, manualPeriod: [8, 9], route: 'grid' })
    expect(result.report.path).toBe('grid-locked')
    expect(result.report.warnings).not.toContain('finer detail at twice the size')
  })

  it('requires 3% of the quarters to keep their new colors after Clean removes strays', () => {
    const w = 12, h = 12, width = w * 12, height = h * 12
    const data = new Uint8ClampedArray(width * height * 4), index = new Int16Array(w * h)
    const dark = [60, 60, 65], yellow = [250, 240, 80]
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const cx = Math.floor(x / 12), cy = Math.floor(y / 12)
      const mark = cx % 3 === 1 && cy % 2 === 1 && x % 12 < 6 && y % 12 < 6
      data.set([...(mark || (!cx && !cy) ? yellow : dark), 255], 4 * (y * width + x))
    }
    index[0] = 1
    const palette = new Float64Array(6), rgb = Uint8Array.from([...dark, ...yellow])
    srgbToOklab(...dark, palette, 0)
    srgbToOklab(...yellow, palette, 3)
    const axis = (count) => ({ count, cuts: Float64Array.from({ length: count + 1 }, (_, i) => i * 12) })
    const cells = { w, h, index, palette, rgb }, tones = quarterTones({ width, height, data }, { x: axis(w), y: axis(h) })
    expect(quarterDetail(cells, tones, false).index.filter((i) => i === 1)).toHaveLength(28)
    expect(quarterDetail(cells, tones, true)).toBeNull()
  })

  // D138, D139: single-size art with sensor-like noise; noise can pull the grid lines half a block off
  it.each([[64161, 'proc-blob', 6, 4], [31001, 'proc-icon', 6], [31003, 'proc-icon', 9], [31006, 'proc-blob', 6], [31008, 'proc-1bit', 6], [31015, 'proc-1bit', 9], [31034, 'proc-icon', 9], [46808, 'proc-icon', 6]])('doubles correct art without cutting into it (%i %s, noise %i)', (seed, id, noiseSigma, cellSize = 12) => {
    const art = proceduralSprites(seed).find((s) => s.id === id).img, data = new Uint8ClampedArray(art.data)
    for (let p = 0; p < data.length; p += 4) if (data[p + 3] < 128) data.set([245, 245, 245, 255], p)
    const { img } = degrade({ ...art, data }, { ...PRESETS['clean-nn-integer'], marginFrac: 0, cellSize, noiseSigma }, seed)
    const w = art.width, h = art.height
    expect(convert(img, { targetW: w, targetH: h, fit: 'stretch' }).report.warnings).not.toContain('finer detail at twice the size')
    const two = convert(img, { targetW: 2 * w, targetH: 2 * h, fit: 'stretch' }).image
    let wrong = 0
    for (let y = 0; y < 2 * h; y++) for (let x = 0; x < 2 * w; x++) {
      const p = 4 * ((y >> 1) * w + (x >> 1)), q = 4 * (y * 2 * w + x)
      if ([0, 1, 2].some((c) => Math.abs(two.data[q + c] - data[p + c]) > 40)) wrong++
    }
    expect(wrong / (4 * w * h)).toBeLessThan(0.01)
  })
})

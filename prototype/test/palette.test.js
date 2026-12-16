import { describe, expect, it } from 'vitest'
import { buildPalette } from '../src/lib/core/palette.ts'
import { oklabToSrgb, srgbToOklab } from '../src/lib/core/color.ts'
import { sampleCells } from '../src/lib/core/sample.ts'
import { convert } from '../src/lib/core/pipeline.ts'

const rng = (s) => () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)
const PAL = [[24, 20, 37], [29, 43, 83], [126, 37, 83], [0, 135, 81], [171, 82, 54], [95, 87, 79], [194, 195, 199], [255, 241, 232], [255, 0, 77], [255, 163, 0], [41, 173, 255], [255, 119, 168]]
const LAB = PAL.map((c) => { const t = new Float64Array(3); srgbToOklab(...c, t, 0); return t })

/** w x h cells drawn from `colors` (OKLab triplets) with ±noise per channel; `pick(i)` selects the color. */
function cells(w, h, colors, pick, noise = 0.01, seed = 1) {
  const r = rng(seed), n = w * h, lab = new Float32Array(n * 3), alpha = new Uint8Array(n).fill(255)
  for (let c = 0; c < n; c++) {
    const k = pick(c, r)
    if (k < 0) { alpha[c] = 0; continue }
    for (let a = 0; a < 3; a++) lab[c * 3 + a] = colors[k][a] + (r() * 2 - 1) * noise
  }
  return { w, h, lab, alpha, dominance: new Float32Array(n).fill(1) }
}

const count = (ix) => ix.palette.length / 3

describe('buildPalette', () => {
  // D48: deconvolved smooth-upscale cells (kernelRms < 1) keep separable close colours apart
  it('kernelRms: two tight regions 0.019 apart stay separate (merged without it, or with a poor kernel)', () => {
    const c = cells(16, 16, [[0.6, 0, 0], [0.6, 0.019, 0]], (i) => ((i % 16) < 8 ? 0 : 1), 0.002)
    expect(count(buildPalette(c))).toBe(1)
    expect(count(buildPalette(c, { kernelRms: 2 }))).toBe(1)
    const ix = buildPalette(c, { kernelRms: 0.3 })
    expect(count(ix)).toBe(2)
    expect(ix.index[0]).not.toBe(ix.index[15])
  })

  it('kernelRms: a touching sliver (< 10 cells) within 0.03 and a split continuum still merge', () => {
    const sliver = cells(16, 16, [[0.6, 0, 0], [0.6, 0.02, 0]], (i) => (i === 120 || i === 121 || i === 122 ? 1 : 0), 0.002)
    expect(count(buildPalette(sliver, { kernelRms: 0.3 }))).toBe(1)
    const ramp = cells(16, 16, [[0.6, 0, 0]], () => 0, 0)
    const r = rng(7)
    for (let i = 0; i < 256; i++) ramp.lab[i * 3 + 1] = r() * 0.04 // one colour smeared along a: no gap
    expect(count(buildPalette(ramp, { kernelRms: 0.3 }))).toBe(1)
  })

  it('auto K finds 12 ± 1 colors in a noisy 12-color sprite', () => {
    const c = cells(32, 32, LAB, (i, r) => (r() * 12) | 0)
    const ix = buildPalette(c, { colors: 'auto' })
    expect(Math.abs(count(ix) - 12)).toBeLessThanOrEqual(1)
  })

  it('palette entries are colors that exist in the cells (medoids)', () => {
    const c = cells(16, 16, LAB, (i, r) => (r() * 12) | 0)
    const ix = buildPalette(c)
    for (let k = 0; k < count(ix); k++) {
      let found = false
      for (let i = 0; i < 256 && !found; i++) found = [0, 1, 2].every((a) => c.lab[i * 3 + a] === ix.palette[k * 3 + a])
      expect(found).toBe(true)
    }
  })

  it('transparent cells get -1; numeric colors caps K; a far glint cluster survives the cap', () => {
    // 3 close-ish body tones (pairwise > 0.045), a far white glint used by 2 cells, and transparency
    const tones = [[0.5, 0.05, 0.02], [0.58, 0.05, 0.02], [0.66, 0.05, 0.02], [0.99, 0, 0]]
    const c = cells(16, 16, tones, (i) => (i < 16 ? -1 : i === 100 || i === 101 ? 3 : i % 3), 0.002)
    const ix = buildPalette(c, { colors: 2 })
    expect(count(ix)).toBe(2)
    expect(ix.index[0]).toBe(-1)
    expect(ix.palette[ix.index[100] * 3]).toBeGreaterThan(0.95)
    expect(ix.index[100]).not.toBe(ix.index[17])
  })

  it('snaps to an imported RGB palette by nearest entry', () => {
    const c = cells(8, 8, LAB, (i) => i % 12, 0.005)
    const ix = buildPalette(c, { palette: Uint8Array.from(PAL.flat()) })
    for (let i = 0; i < 64; i++) expect(ix.index[i]).toBe(i % 12)
    expect(Array.from(ix.rgb)).toEqual(PAL.flat()) // imported entries render byte-exact
  })

  it('exact NN upscale survives sampling + exact palette bit-exactly (gate T1), close ramps included', () => {
    const N = 24, k = 8, S = N * k, r = rng(3), gt = new Uint8ClampedArray(N * N * 4)
    for (let i = 0; i < N * N; i++) { const v = (r() * 20) | 0; gt.set([100 + v * 3, 60 + v * 2, 40 + v, 255], i * 4) } // 20-step ramp, ~0.01 apart
    const data = new Uint8ClampedArray(S * S * 4)
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) data.set(gt.subarray(((y >> 3) * N + (x >> 3)) * 4, ((y >> 3) * N + (x >> 3)) * 4 + 4), (y * S + x) * 4)
    const axis = { count: N, cuts: Float64Array.from({ length: N + 1 }, (_, i) => i * k) }
    const ix = buildPalette(sampleCells({ width: S, height: S, data }, { x: axis, y: axis }), { exact: true })
    const out = new Uint8ClampedArray(N * N * 4), t = new Float64Array(3)
    for (let i = 0; i < N * N; i++) { const e = ix.index[i]; oklabToSrgb(ix.palette[e * 3], ix.palette[e * 3 + 1], ix.palette[e * 3 + 2], t, 0); out.set([...t, 255], i * 4) }
    expect(Buffer.from(out).equals(Buffer.from(gt))).toBe(true)
  })

  it('D137: empty space around a picture does not change its colors', () => {
    const W = 480, H = 160, data = new Uint8ClampedArray(W * H * 4)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) data.set([(x * 5 >> 3) % 256, (y * 3 + (x >> 5) * 40) % 256, ((x >> 4) * 31 + (y >> 4) * 17) % 256, 255], 4 * (y * W + x))
    const colors = (targetH) => new Set(convert({ width: W, height: H, data }, { targetW: 120, targetH, route: 'raster' }).indexed.index.filter((i) => i >= 0)).size
    expect(colors(120)).toBe(colors(40))
  })

  it('warns when a requested size exceeds the 64-entry cap, and when exact art has > 256 colors', () => {
    const many = cells(32, 32, Array.from({ length: 300 }, (_, k) => [0.2 + (k % 20) * 0.04, ((k / 20) | 0) * 0.02 - 0.15, 0]), (i) => i % 300, 0)
    expect(buildPalette(many, { colors: 200 }).warnings).toEqual(['palette capped at 64 colors (requested 200)'])
    expect(buildPalette(many, { exact: true }).warnings).toEqual(['exact art quantized: 300 unique colors > 256'])
    expect(buildPalette(many, { colors: 32 }).warnings).toEqual([])
  })

  it('pure cells keep their exact source RGB as the palette bytes', () => {
    const c = cells(2, 1, [LAB[0], LAB[1]], (i) => i, 0)
    c.pure = Uint8Array.from([1, 1]); c.rgb = Int32Array.from([0x18_14_25, 0x1d_2b_53])
    expect(Array.from(buildPalette(c).rgb)).toEqual([24, 20, 37, 29, 43, 83])
  })

  it('a clean grid (≥ 95% pure cells) keeps every exact color, even near-duplicates', () => {
    const tones = [[0.8, 0.05, 0.1], [0.815, 0.05, 0.1], [0.83, 0.05, 0.1]] // 0.015 apart: auto would merge
    const c = cells(8, 8, tones, (i) => i % 3, 0)
    expect(count(buildPalette(c))).toBe(1)
    c.pure = new Uint8Array(64).fill(1)
    expect(count(buildPalette(c))).toBe(3)
    expect(count(buildPalette(c, { colors: 2 }))).toBeLessThanOrEqual(2)
  })

  it('masked cells do not shape the palette but still get the nearest entry', () => {
    const c = cells(8, 8, [LAB[0], LAB[7]], (i) => (i === 63 ? 1 : 0), 0)
    c.masked = new Uint8Array(64)
    c.masked[63] = 1
    const ix = buildPalette(c)
    expect(count(ix)).toBe(1)
    expect(ix.index[63]).toBe(0)
  })

  it('a noisy pure-black outline yields exactly one dark entry (toe-corrected L)', () => {
    const N = 24, k = 10, S = N * k, r = rng(11), cols = [[0, 0, 0], ...PAL.slice(1)] // black + 11 colors
    const sprite = Array.from({ length: N * N }, (_, i) => (i % N % 6 === 0 || Math.floor(i / N) % 6 === 0 ? 0 : 1 + ((r() * 11) | 0)))
    const raw = new Float64Array(S * S * 3), data = new Uint8ClampedArray(S * S * 4)
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) raw.set(cols[sprite[Math.floor(y / k) * N + Math.floor(x / k)]], (y * S + x) * 3)
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      for (let ch = 0; ch < 3; ch++) {
        let sum = 0, cnt = 0
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (x + i >= 0 && y + j >= 0 && x + i < S && y + j < S) { sum += raw[((y + j) * S + x + i) * 3 + ch]; cnt++ }
        data[(y * S + x) * 4 + ch] = sum / cnt + (r() * 2 - 1) * 6
      }
      data[(y * S + x) * 4 + 3] = 255
    }
    const axis = { count: N, cuts: Float64Array.from({ length: N + 1 }, (_, i) => i * k) }
    const ix = buildPalette(sampleCells({ width: S, height: S, data }, { x: axis, y: axis }))
    const dark = Array.from({ length: count(ix) }, (_, e) => ix.palette[e * 3]).filter((L) => L < 0.2)
    expect(dark.length).toBe(1)
    expect(Math.abs(count(ix) - 12)).toBeLessThanOrEqual(1)
  })

  // D116: areas drawn apart keep their colours; scattered noise, gradients and small sprites gain none
  const DARK = [[0.2, 0, 0], [0.2, 0.03, 0], [0.8, 0, 0.05]]
  const halves = (w, h) => (i) => (i % w < w / 2 ? 0 : Math.floor(i / w) < h / 2 ? 1 : 2)
  /** Two dark areas under 0.04 apart in plain distance and a light one, or the same shades scattered. */
  const shades = (w, h, scatter) => {
    return cells(w, h, DARK, scatter ? (i, r) => [0, 0, 1, 2][(r() * 4) | 0] : halves(w, h), 0.012, 4)
  }

  it('D116: two dark areas drawn apart keep two colours, the same shades scattered do not', () => {
    const apart = buildPalette(shades(48, 48, false)), mixed = buildPalette(shades(48, 48, true))
    const at = (x, y) => apart.index[y * 48 + x]
    expect(at(6, 6)).not.toBe(at(40, 6))
    expect(count(apart)).toBe(3)
    expect(count(mixed)).toBeLessThan(3)
  })

  it('D116: dark areas that only differ in lightness keep their own shade', () => {
    const night = [[0.1, 0, -0.02], [0.16, 0, -0.02], [0.8, 0, 0.05]] // 0.06 apart, 0.037 after the toe
    const ix = buildPalette(cells(48, 48, night, halves(48, 48), 0.006, 4))
    expect(count(ix)).toBe(3)
  })

  it('D133: black and nearly black stay one color', () => {
    // levels 0 and 2 of 255 in two large areas: 0.08 apart in OKLab, and no one can see the border
    const c = cells(168, 168, [[0, 0, 0], [0.085, 0, 0], [0.98, 0, 0]], halves(168, 168), 0, 1)
    expect(count(buildPalette(c))).toBe(2)
  })

  it('D133: a near-black tint does not get its own area split', () => {
    const w = 48, h = 48, lab = new Float32Array(w * h * 3)
    const alpha = new Uint8Array(w * h).fill(255), dominance = new Float32Array(w * h).fill(1)
    const region = halves(w, h), rgb = [[0, 0, 0], [0, 0, 5], [250, 250, 250]]
    for (let i = 0; i < w * h; i++) srgbToOklab(...rgb[region(i)], lab, 3 * i)
    expect(count(buildPalette({ w, h, lab, alpha, dominance }))).toBe(2)
  })

  it('D122: Auto may pass 64 colors where the picture draws more, a chosen number may not', () => {
    const tones = Array.from({ length: 80 }, (_, i) => [0.3 + 0.1 * (i % 5), 0.05 * ((i / 5 | 0) % 4) - 0.075, 0.06 * (i / 20 | 0) - 0.09])
    const c = cells(160, 160, tones, (i) => Math.floor((i % 160) / 16) + 10 * Math.floor(i / 160 / 20), 0.003, 6)
    expect(count(buildPalette(c))).toBe(80)
    for (const colors of [64, 100]) expect(count(buildPalette(c, { colors }))).toBeLessThanOrEqual(64)
  })

  it('D123: a smooth area keeps its color beside a speckled one of similar color', () => {
    // a tan strip with soft shading beside gold speckle
    const r = rng(5), n = 6400, strip = (i) => i % 80 < 20, spread = (v) => (r() * 2 - 1) * v
    const c = { w: 80, h: 80, lab: new Float32Array(n * 3), alpha: new Uint8Array(n).fill(255), dominance: new Float32Array(n).fill(1) }
    for (let i = 0; i < n; i++) c.lab.set(strip(i) ? [0.6 + spread(0.025), 0.036, 0.06] : [0.6 + spread(0.025), 0.03 + spread(0.012), 0.103 + spread(0.025)], i * 3)
    const ix = buildPalette(c)
    let error = 0
    for (let i = 0; i < n; i++) if (strip(i)) error += Math.abs(ix.palette[ix.index[i] * 3 + 2] - 0.06) / (20 * 80)
    expect(error).toBeLessThan(0.01) // 0.03 without the local cuts
  })

  it('D116: no split on a small sprite, and never more colours than asked for', () => {
    expect(count(buildPalette(shades(16, 16, false)))).toBe(2)
    for (const colors of [2, 3]) expect(count(buildPalette(shades(48, 48, false), { colors }))).toBeLessThanOrEqual(colors)
  })

  it('D127: white highlights keep an entry beside a tinted light', () => {
    const n = 1024, c = { w: 32, h: 32, lab: new Float32Array(n * 3), alpha: new Uint8Array(n).fill(255), dominance: new Float32Array(n).fill(1) }
    const put = (i, rgb) => srgbToOklab(...rgb, c.lab, i * 3)
    for (let i = 0; i < n; i++) put(i, i % 32 < 16 ? [252, 244, 215] : [52, 33, 61])
    for (const i of [20, 21, 52, 53]) put(i, [251, 251, 252])
    const ix = buildPalette(c)
    expect([...ix.rgb.slice(ix.index[20] * 3, ix.index[20] * 3 + 3)]).toEqual([251, 251, 252])
    expect([...ix.rgb.slice(ix.index[0] * 3, ix.index[0] * 3 + 3)]).toEqual([252, 244, 215])
  })

  it('D125: a picture past 64 colors gets finer shades in its smooth areas, a small palette does not', () => {
    // 80 flat blocks of clearly different colours beside one long smooth ramp
    const scene = (blocks) => {
      const w = 160, h = 160, c = { w, h, lab: new Float32Array(w * h * 3), alpha: new Uint8Array(w * h).fill(255), dominance: new Float32Array(w * h).fill(1) }
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const b = ((y >> 4) * 8 + ((x - 80) >> 3 > 7 ? 7 : (x - 80) >> 3)) % blocks
        c.lab.set(x < 80 ? [0.35 + y * 0.003, 0.05, 0.05] : [0.3 + (b % 5) * 0.14, ((b / 5 | 0) % 4 - 1.5) * 0.09, ((b / 20 | 0) - 1.5) * 0.09], (y * w + x) * 3)
      }
      const ix = buildPalette(c), ramp = new Set()
      for (let y = 0; y < h; y++) ramp.add(ix.index[y * w + 10])
      return { colours: count(ix), shades: ramp.size }
    }
    const rich = scene(80), plain = scene(8)
    expect(rich.colours).toBeGreaterThan(64)
    expect(rich.shades).toBeGreaterThan(plain.shades)
  })

  it('D116: a noisy gradient is not cut again where no border is drawn', () => {
    const r = rng(9), c = { w: 64, h: 64, lab: new Float32Array(4096 * 3), alpha: new Uint8Array(4096).fill(255), dominance: new Float32Array(4096).fill(1) }
    const noise = () => (r() * 2 - 1) * 0.012
    for (let i = 0; i < 4096; i++) c.lab.set([0.6 + (i >> 6) * 0.15 / 63 + noise(), noise(), noise()], i * 3)
    expect(count(buildPalette(c))).toBe(3) // 4 without AREA_STEP
  })

  it('is fast and deterministic on 256x256 cells', () => {
    const c = cells(256, 256, LAB, (i, r) => (r() * 12) | 0, 0.02, 5)
    const t0 = performance.now()
    const a = buildPalette(c)
    const ms = performance.now() - t0
    const b = buildPalette(c)
    expect(Buffer.from(a.index.buffer).equals(Buffer.from(b.index.buffer))).toBe(true)
    expect(Buffer.from(a.palette.buffer).equals(Buffer.from(b.palette.buffer))).toBe(true)
    console.log(`buildPalette 256x256 cells: ${ms.toFixed(1)} ms, K=${count(a)}`)
    expect(ms).toBeLessThan(2000)
  })
})

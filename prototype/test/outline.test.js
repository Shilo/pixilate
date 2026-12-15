// Outline style (route 'outline', editorCandidates id 'outline', D119): contract and line tests.
import { describe, expect, it } from 'vitest'
import { convert, convertCandidates, editorCandidates } from '../src/lib/core/pipeline.ts'
import { noGrid } from './synth.js'
import { proceduralSprites } from './fixtures.js'

const outline = (img, opts) => convert(img, { fit: 'stretch', ...opts, route: 'outline' })
const colors = (img) => { const s = new Set(); for (let p = 0; p < img.data.length; p += 4) if (img.data[p + 3]) s.add(img.data.slice(p, p + 3).join()); return s }

/** Antialiased picture from paint(u, v) => [r, g, b, a] in output-pixel units, at `scale` source px per output px. */
function draw(tw, th, scale, paint, sub = 3) {
  const W = Math.round(tw * scale), H = Math.round(th * scale), data = new Uint8ClampedArray(W * H * 4)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const sum = [0, 0, 0, 0]
    for (let j = 0; j < sub; j++) for (let i = 0; i < sub; i++) {
      const c = paint((x + (i + 0.5) / sub) / scale, (y + (j + 0.5) / sub) / scale), a = c[3] ?? 255
      for (let k = 0; k < 3; k++) sum[k] += c[k] * a
      sum[3] += a
    }
    data.set(sum[3] ? [sum[0] / sum[3], sum[1] / sum[3], sum[2] / sum[3], sum[3] / (sub * sub)] : [0, 0, 0, 0], (y * W + x) * 4)
  }
  return { width: W, height: H, data }
}
const INK = [24, 20, 32], FILL = [240, 170, 90], SKY = [150, 200, 235], NONE = [0, 0, 0, 0]
/** Ring outline of radius r around (cx, cy), `t` output px wide, on `back`. */
const ball = (cx, cy, r, t, back) => (u, v) => {
  const d = Math.hypot(u - cx, v - cy)
  return d > r + t / 2 ? back : d > r - t / 2 ? INK : FILL
}
const inkMap = ({ width: w, height: h, data }) => {
  const m = []
  for (let c = 0; c < w * h; c++) m.push(data[c * 4 + 3] > 0 && data[c * 4] + data[c * 4 + 1] + data[c * 4 + 2] < 180 ? 1 : 0)
  return { w, h, m, at: (x, y) => (x >= 0 && y >= 0 && x < w && y < h ? m[y * w + x] : 0) }
}
/** Separate pieces of the cells where m equals v, under 4- or 8-connectivity. */
function parts({ w, h, m }, v, eight) {
  const seen = new Set()
  let n = 0
  for (let s = 0; s < m.length; s++) {
    if (m[s] !== v || seen.has(s)) continue
    n++
    seen.add(s)
    for (const stack = [s]; stack.length;) {
      const c = stack.pop(), x = c % w, y = (c - x) / w
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const q = (y + j) * w + x + i
        if ((!eight && i && j) || x + i < 0 || y + j < 0 || x + i >= w || y + j >= h || m[q] !== v || seen.has(q)) continue
        seen.add(q)
        stack.push(q)
      }
    }
  }
  return n
}
const doubles = ({ w, h, at }) => { let n = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) n += at(x, y) && at(x + 1, y) && at(x, y + 1) && at(x + 1, y + 1) ? 1 : 0; return n }

describe('Outline style', () => {
  it('is deterministic: identical bytes across runs and entry points', () => {
    const img = noGrid('shapes', 3), opts = { targetW: 40, targetH: 33, fit: 'stretch' }
    const pick = () => editorCandidates(img, opts).candidates.find((c) => c.id === 'outline').image.data
    const a = pick()
    expect(Buffer.from(a).equals(Buffer.from(pick()))).toBe(true)
    expect(Buffer.from(a).equals(Buffer.from(outline(img, opts).image.data))).toBe(true)
  })

  it('meets the output contract: exact size, binary alpha, palette limits', () => {
    const sprite = proceduralSprites(2).find((s) => s.id === 'proc-blob').img
    for (const fit of ['stretch', 'contain', 'cover']) for (const [targetW, targetH] of [[7, 13], [16, 16], [31, 9]]) {
      for (const img of [noGrid('texture', 1), sprite]) {
        const r = outline(img, { targetW, targetH, fit })
        expect([r.image.width, r.image.height]).toEqual([targetW, targetH])
        expect(r.image.data.every((v, i) => i % 4 !== 3 || v === 0 || v === 255)).toBe(true)
        expect(r.image.data.some((v, i) => i % 4 === 3 && v)).toBe(true)
        expect(r.report.path).toBe('outline')
        expect(r.report.recipe.options.route).toBe('outline')
      }
    }
    const size = { targetW: 32, targetH: 32 }
    expect(colors(outline(noGrid('gradient', 2), { ...size, colors: 5 }).image).size).toBeLessThanOrEqual(5)
    const fixed = outline(noGrid('gradient', 2), { ...size, palette: [[0, 0, 0], [255, 255, 255], [200, 40, 40]] })
    for (const c of colors(fixed.image)) expect(['0,0,0', '255,255,255', '200,40,40']).toContain(c)
  })

  it('draws a closed, single-pixel outline at any position and thickness', () => {
    for (const scale of [6, 9.3]) for (const t of [0.6, 1, 1.3]) for (const [dx, dy] of [[0, 0], [0.5, 0.25], [0.3, 0.7]]) for (const back of [SKY, NONE]) {
      const { image } = outline(draw(32, 32, scale, ball(16 + dx, 16 + dy, 10, t, back)), { targetW: 32, targetH: 32 })
      const map = inkMap(image), label = `scale ${scale}, ${t} px, +${dx},${dy}, ${back === SKY ? 'opaque' : 'cutout'}`
      expect(parts(map, 1, true), `pieces at ${label}`).toBe(1)
      expect(parts(map, 0, false), `inside and outside at ${label}`).toBe(2)
      expect(doubles(map), `doubled pixels at ${label}`).toBe(0)
      expect(colors(image).size, `colors at ${label}`).toBe(back === SKY ? 3 : 2)
    }
  }, 30000)

  it('keeps both ends of a thin line, dark or light, and a deliberate gap in it', () => {
    for (const rise of [0, 2, 8, 14]) for (const offset of [-0.39, 0, 0.31]) for (const t of [0.6, 0.9]) for (const cut of [false, true]) for (const [ink, back] of [[INK, FILL], [[250, 250, 240], [60, 90, 120]]]) {
      const center = (u) => 10 + offset + rise * (u - 10) / 16
      const slant = Math.hypot(1, rise / 16)
      const { image } = outline(draw(20, 20, 6, (u, v) => (Math.abs(v - center(u)) / slant < t / 2 && Math.abs(u - 10) < 8 && (!cut || Math.abs(u - 10) > 1.6) ? ink : back)), { targetW: 20, targetH: 20 })
      const on = (x, y) => Math.abs(image.data[(y * 20 + x) * 4] - ink[0]) < 60
      const near = (x) => [...Array(20).keys()].some((y) => on(x, y) && Math.abs(y + 0.5 - center(x + 0.5)) <= 1.2)
      const label = `rise ${rise}, offset ${offset}, ${t} px, ink ${ink}, cut ${cut}`
      for (const x of [3, 6, 13, 16]) expect(near(x), `x ${x}, ${label}`).toBe(true)
      if (cut) expect(near(9) && near(10), `gap, ${label}`).toBe(false)
    }
  }, 30000)

  it('leaves no blended ring beside a thick, blurred outline', () => {
    const mix = (a, b, t) => a.map((v, k) => v + (b[k] - v) * Math.max(0, Math.min(1, t)))
    for (const cx of [16, 16.4]) {
      const img = draw(32, 32, 8, (u, v) => {
        const d = Math.hypot(u - cx, v - 16)
        return d > 10 ? mix(INK, SKY, (d - 10.6) / 0.7) : mix(FILL, INK, (d - 8.7) / 0.7)
      })
      expect(colors(outline(img, { targetW: 32, targetH: 32 }).image).size).toBe(3)
    }
  })

  it('keeps hairlines whole or drops them, and never leaves their ends as dots', () => {
    for (const t of [0.2, 0.3, 0.4]) for (const offset of [0, 0.25, 0.5, 0.75]) for (const ink of [INK, [150, 100, 60]]) {
      const { image } = outline(draw(24, 24, 10, (u, v) => (Math.abs(v - 11.5 - offset) < t / 2 && Math.abs(u - 12) < 8 ? ink : FILL)), { targetW: 24, targetH: 24 })
      let on = 0
      for (let c = 0; c < 576; c++) if (image.data[c * 4] < 200) on++
      expect(on === 0 || on >= 14, `${on} px, ${t} px thick, offset ${offset}`).toBe(true)
      if (ink === INK && t > 0.2) expect(on).toBeGreaterThan(0)
    }
  })

  it('keeps small dark dots such as eyes', () => {
    const eyes = [[11.3, 14.2], [20.6, 14.2]], face = ball(16, 16, 12, 1, SKY)
    const img = draw(32, 32, 7, (u, v) => (eyes.some(([x, y]) => Math.hypot(u - x, v - y) < 0.9) ? INK : face(u, v)))
    const { at } = inkMap(outline(img, { targetW: 32, targetH: 32 }).image)
    for (const [x, y] of eyes) expect(at(Math.floor(x), Math.floor(y)), `eye at ${x}`).toBe(1)
  })

  it('removes the background like the other styles', () => {
    const img = draw(32, 32, 6, ball(16, 16, 10, 1, SKY)), opts = { targetW: 32, targetH: 32, background: 'auto' }
    const { image, report } = outline(img, opts), alpha = (x, y) => image.data[(y * 32 + x) * 4 + 3]
    expect(report.background).toEqual(convert(img, { ...opts, fit: 'stretch', route: 'raster' }).report.background)
    expect([alpha(0, 0), alpha(31, 31), alpha(16, 16)]).toEqual([0, 0, 255])
    const map = inkMap(image)
    expect([parts(map, 1, true), parts(map, 0, false)]).toEqual([1, 2])
  })

  it('falls back to the Smooth selection at low reductions', () => {
    const img = noGrid('shapes', 2)
    const opts = { targetW: Math.ceil(img.width * 0.75), targetH: Math.ceil(img.height * 0.75) }
    const a = outline(img, opts), s = convert(img, { ...opts, fit: 'stretch', route: 'raster' })
    expect(Buffer.from(a.image.data).equals(Buffer.from(s.image.data))).toBe(true)
    expect(a.report.warnings.some((w) => w.startsWith('outline drawing skipped'))).toBe(true)
  })

  it('is an editor style only: convertCandidates and the recommendation ignore it', () => {
    const img = noGrid('texture', 4), opts = { targetW: 32, targetH: 32, fit: 'stretch' }
    const e = editorCandidates(img, opts), c = convertCandidates(img, opts)
    expect(e.candidates.map((x) => x.id)).toContain('outline')
    expect(c.candidates.map((x) => x.id)).not.toContain('outline')
    expect(e.recommended).toBe(c.recommended)
    expect(() => convert(img, { ...opts, route: 'adaptive' })).toThrow(/route must be/)
  })
})

// Determinism: what the app's worker produces equals a direct engine call, byte for byte (canonical hash),
// on committed procedural fixtures only. Also: the 1x PNG decodes to the candidate's RGBA, and the xN export
// decodes to the nearest-neighbour upscale.
import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { canonicalHash, convert, convertCandidates, editorCandidates, originalStyle } from '$engine/core/pipeline.ts'
import { decodeImage, encodePng } from '$engine/decode.ts'
import { committedCases, bboxCrop } from '../../prototype/test/fixtures.js'
import { degrade, noGrid } from '../../prototype/test/synth.js'
import { createJobs } from '../src/lib/jobs.ts'
import { DEFAULT_TOOLS, manualPeriodOf, toEngineOpts } from '../src/lib/opts.ts'
import { upscale } from '../src/lib/geometry.ts'

const cases = committedCases()
const pick = (group, spriteId) => cases.find((c) => c.group === group && (!spriteId || c.spriteId === spriteId))
const PICKS = [
  [pick('clean-nn-integer', 'proc-blob'), DEFAULT_TOOLS],
  [pick('gpt-image-like', 'proc-icon'), DEFAULT_TOOLS],
  [pick('nonint-nn', 'proc-tile'), { ...DEFAULT_TOOLS, colors: 8 }],
  [pick('trim-subject', 'proc-blob'), { background: true, trim: true, colors: 'auto' }],
  [pick('bilinear-x8', 'proc-tile'), DEFAULT_TOOLS],
  [pick('no-grid/gradient'), DEFAULT_TOOLS],
]

function input(c) {
  if (c.scene) {
    const img = noGrid(c.scene, c.seed)
    return { img, w: 48, h: Math.max(1, Math.round((48 * img.height) / img.width)) }
  }
  const { img, truth } = degrade(c.sprite, c.params, c.seed)
  const T = c.opts.trim ? bboxCrop(c.sprite) : truth.sprite
  return { img, w: T.width, h: T.height }
}

// Transfer buffers just as postMessage does, so accidental detachment of cached pixels is observable.
async function ask(handle, msg) {
  let reply
  await handle(msg, (data, transfer) => { reply = structuredClone(data, { transfer }) })
  return reply
}

test.each([['lighthouse', 144, 96], ['cat', 36, 30], ['island', 36, 34], ['potion', 34, 33]])(
  'the %s sample thumbnail matches the recommended conversion at its detected size', async (name, w, h) => {
    const sample = suffix => readFileSync(new URL(`../public/samples/${name}${suffix}.png`, import.meta.url))
    const handle = createJobs()
    const bytes = Uint8Array.from(sample('')).buffer
    const info = await ask(handle, { type: 'open', jobId: 1, bytes, mime: 'image/png', analyze: true })
    expect(info.grid.suggestedSize).toEqual([w, h])
    const result = await ask(handle, { type: 'convert', jobId: 2, opts: toEngineOpts({ w, h }) })
    // Six distinct pictures: Original is the source resized to the size (D78), the others are pixel art.
    expect(new Set(result.candidates.map(candidate => candidate.hash)).size).toBe(6)
    const best = result.candidates.find(candidate => candidate.id === result.recommended)
    expect(Buffer.from(best.png).equals(sample('-thumb'))).toBe(true)
  }, 15000,
)

describe('worker output equals the engine', () => {
  test.each(PICKS.map(([c, tools]) => [c.id, c, tools]))('%s', async (_, c, tools) => {
    const { img, w, h } = input(c)
    const bytes = encodePng(img).slice()
    const opts = toEngineOpts({ w, h, fit: c.opts.fit ?? 'contain' }, tools)

    const handle = createJobs()
    const a = await ask(handle, { type: 'open', jobId: 1, bytes: bytes.slice().buffer, mime: 'image/png', analyze: true })
    expect(a.type).toBe('analysis')
    const r = await ask(handle, { type: 'convert', jobId: 2, opts })
    expect(r.type).toBe('result')

    const u8 = new Uint8Array(bytes)
    const { format, decode, strict, orientation, warnings } = await decodeImage(u8, 'image/png')
    const direct = editorCandidates(img, { ...opts, format, decode, strict, orientation, warnings }, u8)
    expect(r.candidates.map((x) => x.id)).toEqual(direct.candidates.map((x) => x.id))
    expect(r.recommended).toBe(direct.recommended)
    const previous = convertCandidates(img, opts, u8)
    const best = previous.candidates.find(c => c.id === previous.recommended)
    expect(r.candidates.find(c => c.id === r.recommended).hash).toBe(await canonicalHash(best.image))
    expect(a.original.rgba).toEqual(img.data)
    expect(r.candidates.map(c => c.id)).toEqual(expect.arrayContaining(['original', 'nearest', 'grid', 'clean', 'smooth', 'outline']))
    for (const [i, x] of r.candidates.entries()) {
      expect(x.hash).toBe(await canonicalHash(direct.candidates[i].image))
      expect(Buffer.from(x.png).equals(Buffer.from(encodePng(direct.candidates[i].image)))).toBe(true)
      expect(await canonicalHash({ width: x.width, height: x.height, data: x.rgba })).toBe(x.hash)
      const png = await decodeImage(x.png, 'image/png')
      expect(Buffer.from(png.img.data).equals(Buffer.from(x.rgba))).toBe(true)
    }
  }, 60000)
})

test('the xN export decodes to the nearest-neighbour upscale', async () => {
  const [c] = PICKS[0]
  const { img, w, h } = input(c)
  const handle = createJobs()
  handle({ type: 'open', jobId: 1, bytes: encodePng(img).slice().buffer, mime: 'image/png', analyze: false }, () => {}) // no reply without analyze
  const r = await ask(handle, { type: 'convert', jobId: 2, opts: toEngineOpts({ w, h, fit: 'stretch' }) })
  const x = r.candidates[0]
  const e = await ask(createJobs(), { type: 'export', jobId: 3, rgba: x.rgba, width: x.width, height: x.height, scale: 4 })
  const png = await decodeImage(e.png, 'image/png')
  expect([png.img.width, png.img.height]).toEqual([x.width * 4, x.height * 4])
  expect(Buffer.from(png.img.data).equals(Buffer.from(upscale(x.rgba, x.width, x.height, 4)))).toBe(true)
}, 60000)

test.each([
  [1, 1, 1.5, 4],
  [1, 1, -2, 4],
  [0.5, 2, 2, 4],
  [1, 1, 2, 8],
  [2, 2, 2, 12],
  [257, 1, 16, 257 * 4],
  [1, 257, 16, 257 * 4],
])('invalid export %s × %s at %s× with %s bytes fails before upscaling', async (width, height, scale, length) => {
  const reply = await ask(createJobs(), { type: 'export', jobId: 7, rgba: new Uint8ClampedArray(length), width, height, scale })
  expect(reply).toMatchObject({ type: 'error', jobId: 7, code: 'invalid-input' })
})

test('the maximum export side is inclusive and its PNG matches the engine', async () => {
  const rgba = new Uint8ClampedArray(256 * 4).fill(255)
  const result = await ask(createJobs(), { type: 'export', jobId: 1, rgba, width: 256, height: 1, scale: 16 })
  const expected = encodePng({ width: 4096, height: 16, data: upscale(rgba, 256, 1, 16) })
  expect(result.png).toEqual(expected)
})

test('transferring an Original result and rejecting a bad size leave the cached decode intact', async () => {
  const handle = createJobs()
  const data = new Uint8ClampedArray([100, 0, 0, 255, 0, 200, 0, 255, 0, 0, 50, 255, 0, 0, 0, 0])
  const bytes = encodePng({ width: 2, height: 2, data }).slice().buffer
  const opts = toEngineOpts({ w: 2, h: 2 })
  await ask(handle, { type: 'open', jobId: 1, bytes, mime: 'image/png', analyze: false })
  const first = await ask(handle, { type: 'convert', jobId: 2, opts })
  expect(first.candidates[0]).toMatchObject({ id: 'original', rgba: data })
  const bad = await ask(handle, { type: 'convert', jobId: 3, opts: { ...opts, targetH: 0 } })
  expect(bad).toMatchObject({ type: 'error', code: 'invalid-input', jobId: 3 })
  const retry = await ask(handle, { type: 'convert', jobId: 4, opts })
  expect(retry.candidates[0].png).toEqual(first.candidates[0].png)
})

test.each(['contain', 'cover', 'stretch'])('Original follows the size with %s and equals the engine resize', async (fit) => {
  const width = 90, height = 40, data = new Uint8ClampedArray(width * height * 4)
  for (let p = 0; p < width * height; p++) data.set([(p * 7) % 256, (p * 3) % 256, p % 200, p % 5 ? 255 : 0], 4 * p)
  const handle = createJobs()
  await ask(handle, { type: 'open', jobId: 1, bytes: encodePng({ width, height, data }).slice().buffer, mime: 'image/png', analyze: true })
  for (const [w, h] of [[24, 24], [300, 120], [8, 8]]) {
    const r = await ask(handle, { type: 'convert', jobId: 2, opts: { ...toEngineOpts({ w, h, fit }, DEFAULT_TOOLS, true), colors: 8, trim: true } })
    const original = r.candidates.find(c => c.id === 'original')
    expect([original.width, original.height]).toEqual([w, h])
    // It resizes the cropped picture (D112), then takes the colour limit (D76/D77); the other corrections stay off.
    const [x0, y0, x1, y1] = original.report.trim.box, part = new Uint8ClampedArray((x1 - x0) * (y1 - y0) * 4)
    for (let y = y0; y < y1; y++) part.set(data.subarray(4 * (y * width + x0), 4 * (y * width + x1)), 4 * (y - y0) * (x1 - x0))
    const engine = originalStyle({ width: x1 - x0, height: y1 - y0, data: part }, { targetW: w, targetH: h, fit, colors: 8 })
    expect(original.hash).toBe(await canonicalHash(engine.image))
    expect(original.report.path).toBe('resize')
    expect(original.report.output.colors).toBeLessThanOrEqual(8)
    expect(original.report.recipe.options).toMatchObject({ targetW: w, targetH: h, fit, trim: false, colors: 8 })
    // Without a limit it is the plain resize: partial alpha kept and no colour count.
    const plain = (await ask(handle, { type: 'convert', jobId: 3, opts: toEngineOpts({ w, h, fit }, DEFAULT_TOOLS, true) })).candidates.find(c => c.id === 'original')
    expect(plain.hash).toBe(await canonicalHash(originalStyle({ width, height, data }, { targetW: w, targetH: h, fit }).image))
    expect(plain.report.output.colors).toBe(null)
    expect(plain.report.recipe.alphaPolicy).toBe('Preserve')
  }
})

// A 16 x 16 pixel-art picture whose drawing covers 6 x 9 squares.
test('Crop empty space cuts the picture and leaves every pixel of the drawing as it was', async () => {
  const n = 16, k = 12, width = n * k, height = n * k, data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const cx = Math.floor(x / k), cy = Math.floor(y / k)
    if (cx >= 4 && cx < 10 && cy >= 3 && cy < 12) data.set([(cx * 41 + cy * 13) % 256, (cx * 17 + cy * 59) % 256, cx * cy % 256, 255], 4 * (y * width + x))
  }
  const handle = createJobs()
  await ask(handle, { type: 'open', jobId: 1, bytes: encodePng({ width, height, data }).slice().buffer, mime: 'image/png', analyze: true })
  const size = (w, h) => toEngineOpts({ w, h }), grid = { cols: n, rows: n }
  // 1x and 2x the pixel grid, and a size off the grid: always the same pixels as the whole picture's
  for (const scale of [1, 2, 1.5]) {
    const side = n * scale, W = 6 * scale, H = 9 * scale, left = 4 * scale, top = Math.floor(3 * scale)
    const whole = await ask(handle, { type: 'convert', jobId: 2, opts: size(side, side) })
    const cut = await ask(handle, { type: 'convert', jobId: 3, opts: { ...size(side, side), trim: { basis: 'cells' } }, crop: { grid } })
    expect(whole.frame).toBeUndefined()
    expect(cut.candidates.map(c => c.id)).toEqual(whole.candidates.map(c => c.id))
    for (const b of cut.candidates) {
      const id = b.id, a = whole.candidates.find(c => c.id === id), [x0, y0, x1, y1] = b.cut, w = x1 - x0, h = y1 - y0
      if (scale !== 1.5) expect([x0, y0, w, h]).toEqual([left, top, W, H])
      else for (const [a, b] of [[w, W], [h, H]]) expect(Math.abs(a - b)).toBeLessThanOrEqual(1)
      expect([b.width, b.height]).toEqual([w, h])
      expect([cut.frame[0] <= x0, cut.frame[1] <= y0, cut.frame[2] >= x1, cut.frame[3] >= y1]).toEqual([true, true, true, true])
      if (scale === 1.5) { // no style keeps an empty row or column
        const drawn = (x, y) => b.rgba[4 * (y * w + x) + 3] > 127, cols = [...Array(w).keys()], rows = [...Array(h).keys()]
        expect([cols.some(x => drawn(x, 0)), cols.some(x => drawn(x, h - 1)), rows.some(y => drawn(0, y)), rows.some(y => drawn(w - 1, y))], id).toEqual([true, true, true, true])
      }
      for (let y = 0; y < h; y++) {
        const from = 4 * ((y + y0) * side + x0)
        expect(Buffer.from(b.rgba.subarray(4 * y * w, 4 * (y + 1) * w)).equals(Buffer.from(a.rgba.subarray(from, from + 4 * w))), `${id} ${scale}x row ${y}`).toBe(true)
      }
    }
    for (const c of cut.candidates) {
      expect(c.report.trim.cells, c.id).toEqual([6, 9])
      if (scale !== 1.5) expect(c.report.trim.box, c.id).toEqual([48, 36, 120, 144])
      expect(c.report.output).toMatchObject({ width: c.width, height: c.height })
    }
  }
})

test('decode errors carry the app codes', async () => {
  const handle = createJobs()
  const txt = new TextEncoder().encode('not an image at all').buffer
  expect(await ask(handle, { type: 'open', jobId: 1, bytes: txt, mime: 'image/png', analyze: true })).toMatchObject({ type: 'error', code: 'decode-unsupported' })
  // a PNG signature + IHDR claiming 4097 x 4097: refused before inflating
  const big = new Uint8Array(33)
  big.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0x10, 0x01, 0, 0, 0x10, 0x01, 8, 6, 0, 0, 0])
  expect(await ask(handle, { type: 'open', jobId: 2, bytes: big.buffer, mime: 'image/png', analyze: true })).toMatchObject({ type: 'error', code: 'decode-too-large' })
  const broken = new Uint8Array(40); broken.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  expect(await ask(handle, { type: 'open', jobId: 3, bytes: broken.buffer, mime: 'image/png', analyze: true })).toMatchObject({ type: 'error', code: 'decode-damaged' })
})

test('a grid override gives the engine output for the same manualPeriod', async () => {
  const c = pick('gpt-image-like', 'proc-blob')
  const { img, truth } = degrade(c.sprite, c.params, c.seed)
  const grid = { cols: truth.cellsX, rows: truth.cellsY }, period = manualPeriodOf(grid, img.width, img.height)
  const opts = toEngineOpts({ w: grid.cols, h: grid.rows }, DEFAULT_TOOLS, false, period)
  const bytes = encodePng(img).slice(), u8 = new Uint8Array(bytes)
  const handle = createJobs()
  handle({ type: 'open', jobId: 1, bytes: bytes.slice().buffer, mime: 'image/png', analyze: false }, () => {})
  const r = await ask(handle, { type: 'convert', jobId: 2, opts })
  expect(r.type).toBe('result')
  const { format, decode, strict, orientation, warnings } = await decodeImage(u8, 'image/png')
  const meta = { format, decode, strict, orientation, warnings }
  const direct = editorCandidates(img, { ...opts, ...meta }, u8)
  expect(r.candidates.map((x) => x.hash)).toEqual(await Promise.all(direct.candidates.map((x) => canonicalHash(x.image))))
  expect(r.candidates[0].report.recipe.options.manualPeriod).toEqual(period)
  // the grid candidate is exactly engine convert() on the grid route with the same manualPeriod
  const g = r.candidates.find((x) => x.id === r.alias.grid)
  const one = convert(img, { ...opts, ...meta, route: 'grid', cleanup: false }, u8)
  expect(g.hash).toBe(await canonicalHash(one.image))
}, 60000)

test('the source keeps its full dimensions and direct styles follow the colour limit and the tools but not the grid', async () => {
  const width = 1200, height = 24, data = new Uint8ClampedArray(width * height * 4)
  for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
    data.set([x % 251, y * 8, x % 127, 255], 4 * (width * y + x))
  }
  const handle = createJobs()
  const info = await ask(handle, { type: 'open', jobId: 1, bytes: encodePng({ width, height, data }).slice().buffer, mime: 'image/png', analyze: true })
  expect(info.original.report.recipe.options).toMatchObject({ targetW: width, targetH: height, colors: 'auto', manualPeriod: null })
  expect(Buffer.from(info.original.rgba).equals(Buffer.from(data))).toBe(true)
  const opts = { targetW: 300, targetH: 6, manualPeriod: [4, 4], colors: 4, trim: true, background: 'auto' }
  const r = await ask(handle, { type: 'convert', jobId: 2, opts })
  const limited = r.candidates.find(c => c.id === 'nearest'), original = r.candidates.find(c => c.id === 'original')
  expect(limited.report.recipe.options).toMatchObject({ manualPeriod: null, colors: 4, background: { mode: 'auto' }, trim: false })
  // Original is the source resized to the size (D78), then limited; the grid stays off. The background is asked for (D114) but refused here.
  expect(original.report.recipe.options).toMatchObject({ targetW: 300, targetH: 6, colors: 4, manualPeriod: null, background: { mode: 'auto' }, trim: false })
  for (const c of [limited, original]) expect(c.report.background.applied).toBe(false)
  expect([original.width, original.height]).toEqual([300, 6])
  expect(original.hash).toBe(await canonicalHash(originalStyle({ width, height, data }, { targetW: 300, targetH: 6, colors: 4 }).image))
  for (const c of [limited, original]) expect(c.report.output.colors).toBeLessThanOrEqual(4)
  expect(r.candidates.find(c => c.id === 'grid').report.recipe.options).toMatchObject({ manualPeriod: [4, 4], colors: 4 })
  // Without a limit the direct styles are the plain resize and the nearest sampling of the source.
  const r2 = await ask(handle, { type: 'convert', jobId: 3, opts: { ...opts, colors: 'auto' } })
  const direct = r2.candidates.find(c => c.id === 'nearest'), plain = r2.candidates.find(c => c.id === 'original')
  expect(direct.report.recipe.options).toMatchObject({ manualPeriod: null, colors: 'auto', background: { mode: 'auto' }, trim: false })
  expect(plain.report.recipe.options).toMatchObject({ targetW: 300, targetH: 6, colors: 'auto', manualPeriod: null, background: { mode: 'auto' }, trim: false })
  expect(plain.hash).toBe(await canonicalHash(originalStyle({ width, height, data }, { targetW: 300, targetH: 6 }).image))
  // The cached source-size Original is untouched by any conversion.
  expect(Buffer.from(info.original.rgba).equals(Buffer.from(data))).toBe(true)
  for (let i = 0; i < direct.rgba.length; i++) {
    const pixel = i >> 2
    expect(direct.rgba[i]).toBe(data[4 * (4 * Math.floor(pixel / 300) * width + 4 * (pixel % 300)) + i % 4])
  }
})

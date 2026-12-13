// The colour limit applies to every style (Original and Nearest included), the reported count is the real one,
// and the style thumbnails show the matching crop of each style's own output at one stable region.
import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { canonicalHash, editorCandidates, originalStyle } from '$engine/core/pipeline.ts'
import { decodeImage, encodePng } from '$engine/decode.ts'
import { degrade, PRESETS } from '../../prototype/test/synth.js'
import { proceduralSprites } from '../../prototype/test/fixtures.js'
import { createJobs } from '../src/lib/jobs.ts'
import { COLOURS, DEFAULT_TOOLS, toEngineOpts } from '../src/lib/opts.ts'
import { countColours, paletteSwatches, beforeRect } from '../src/lib/geometry.ts'
import { detail, preview } from '../src/lib/stylePreview.ts'

async function ask(handle, msg) {
  let reply
  await handle(msg, (data, transfer) => { reply = structuredClone(data, { transfer }) })
  return reply
}

function photo(w = 150, h = 100) {
  const data = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = 4 * (y * w + x)
    data[p] = (x * 255) / (w - 1); data[p + 1] = (y * 255) / (h - 1); data[p + 2] = ((x * 7 + y * 13) % 200) + 20; data[p + 3] = 255
  }
  return { width: w, height: h, data }
}
const sample = (name) => Uint8Array.from(readFileSync(new URL(`../public/samples/${name}.png`, import.meta.url)))
const sprite = degrade(proceduralSprites(1)[0].img, PRESETS['gpt-image-like'], 7).img
const IMAGES = [
  ['lighthouse', sample('lighthouse'), { w: 144, h: 96 }],
  ['cat', sample('cat'), { w: 36, h: 30 }],
  ['island', sample('island'), { w: 30, h: 17, fit: 'cover' }],
  ['potion', sample('potion'), { w: 8, h: 8 }],
  ['opaque photo', encodePng(photo()).slice(), { w: 33, h: 22 }],
  ['transparent sprite', encodePng(sprite).slice(), { w: 21, h: 13, fit: 'contain' }],
]

/** Open once, then convert at every colour limit; returns the analysis and the result per limit. */
async function convertAll(bytes, size) {
  const handle = createJobs()
  const info = await ask(handle, { type: 'open', jobId: 1, bytes: bytes.slice().buffer, mime: 'image/png', analyze: true })
  const results = new Map()
  let jobId = 2
  for (const colors of COLOURS) {
    const opts = toEngineOpts({ fit: 'contain', ...size }, { ...DEFAULT_TOOLS, colors }, !!size.fit)
    results.set(colors, await ask(handle, { type: 'convert', jobId: jobId++, opts }))
  }
  return { info, results }
}

/** What the app shows (App.svelte `display`): the result's Original, resized to the size (D78), else the cached one. */
const shownSet = (info, r) => [r.candidates.find((c) => c.id === 'original') ?? info.original, ...r.candidates.filter((c) => c.id !== 'original')]
const binary = (rgba) => rgba.every((v, i) => i % 4 !== 3 || v === 0 || v === 255)

describe.each(IMAGES)('%s', (_, bytes, size) => {
  test('every style keeps to the limit, its PNG and report agree, and auto keeps Original a plain resize', async () => {
    const { info, results } = await convertAll(bytes, size)
    const { img, ...meta } = await decodeImage(bytes, 'image/png')
    const resize = { targetW: size.w, targetH: size.h, fit: size.fit ?? 'contain' }
    for (const [colors, r] of results) {
      expect(r.type).toBe('result')
      const set = shownSet(info, r)
      expect(set.map((c) => c.id)).toEqual(expect.arrayContaining(['original', 'nearest', 'grid', 'clean', 'smooth']))
      for (const c of set) {
        const png = await decodeImage(c.png, 'image/png')
        expect(Buffer.from(png.img.data).equals(Buffer.from(c.rgba)), `${c.id} png`).toBe(true)
        const count = countColours(png.img.data), shown = c.report.output.colors ?? countColours(c.rgba)
        expect(shown, `${c.id} at ${colors}: shown count`).toBe(count)
        if (colors === 'auto') continue
        expect(count, `${c.id} at ${colors}`).toBeLessThanOrEqual(colors)
        expect(binary(png.img.data), `${c.id} at ${colors} alpha`).toBe(true)
        expect(c.report.output.colorsAllowed).toBe(colors)
        // the swatch strip lists exactly the visible colours
        expect(paletteSwatches(c.rgba)).toHaveLength(count)
      }
      // Original is the source resized to the size and fit (D78), then limited; the engine gives the same pixels.
      const original = set[0]
      expect(original.id).toBe('original')
      expect([original.width, original.height]).toEqual([size.w, size.h])
      expect(original.hash).toBe(await canonicalHash(originalStyle(img, { ...meta, ...resize, colors }).image))
      // The source-size limited Original, shown once the size is cleared, comes with every limited result.
      const source = r.limitedOriginal
      if (colors === 'auto') {
        expect(original.report.output.colors).toBe(null)
        expect(original.report.recipe.alphaPolicy).toBe('Preserve')
        expect(source).toBeUndefined()
        continue
      }
      expect([source.width, source.height]).toEqual([info.width, info.height])
      expect(source.hash).toBe(await canonicalHash(originalStyle(img, { ...meta, colors }).image))
      expect(countColours(source.rgba)).toBeLessThanOrEqual(colors)
      expect(binary(source.rgba)).toBe(true)
      expect(source.report.output.colorsAllowed).toBe(colors)
    }
    expect(info.original.report.output.colors).toBe(null)
  }, 60000)

  test('thumbnails are the exact crop of each style at one region for every colour limit', async () => {
    const { info, results } = await convertAll(bytes, size)
    const areas = []
    for (const [colors, r] of results) {
      const set = shownSet(info, r), area = detail(set, info.original)
      areas.push([area.base.id, area.x, area.y, area.size])
      for (const c of set) {
        const { data, edge } = preview(c, set[0], area)
        // every thumbnail pixel is a pixel of this style's own output (never another style or setting)
        const own = new Set()
        for (let p = 0; p < c.rgba.length; p += 4) own.add(c.rgba.slice(p, p + 4).join())
        own.add('0,0,0,0')
        for (let p = 0; p < data.length; p += 4) expect(own.has(data.slice(p, p + 4).join()), `${c.id} at ${colors}`).toBe(true)
        // and the thumbnail at the base size is literally the crop of the output
        if (c.id === area.base.id) {
          for (let j = 0; j < edge; j += 7) for (let i = 0; i < edge; i += 7) {
            const u = Math.floor(area.x + (i + .5) * area.size / edge), v = Math.floor(area.y + (j + .5) * area.size / edge)
            if (u < 0 || v < 0 || u >= c.width || v >= c.height) continue
            expect(Array.from(data.slice((j * edge + i) * 4, (j * edge + i) * 4 + 4))).toEqual(Array.from(c.rgba.slice((v * c.width + u) * 4, (v * c.width + u) * 4 + 4)))
          }
        }
      }
    }
    expect(new Set(areas.map((a) => a.join())).size, JSON.stringify(areas)).toBe(1)
  }, 60000)
})

test('worker output equals the engine for every colour limit, Original included', async () => {
  const img = sprite, bytes = encodePng(img).slice()
  const handle = createJobs()
  await ask(handle, { type: 'open', jobId: 1, bytes: bytes.slice().buffer, mime: 'image/png', analyze: true })
  const u8 = new Uint8Array(bytes)
  const { format, decode, strict, orientation, warnings } = await decodeImage(u8, 'image/png')
  for (const colors of COLOURS) {
    const opts = toEngineOpts({ w: 21, h: 13 }, { ...DEFAULT_TOOLS, colors })
    const r = await ask(handle, { type: 'convert', jobId: 2, opts })
    const direct = editorCandidates(img, { ...opts, format, decode, strict, orientation, warnings }, u8)
    expect(r.candidates.map((c) => c.id)).toEqual(direct.candidates.map((c) => c.id))
    for (const [i, c] of r.candidates.entries()) expect(c.hash).toBe(await canonicalHash(direct.candidates[i].image))
    // Original follows the size at every limit (D78); the source-size limited one matches the engine too.
    expect(r.candidates.some((c) => c.id === 'original')).toBe(true)
    if (colors === 'auto') expect(r.limitedOriginal).toBeUndefined()
    else expect(r.limitedOriginal.hash).toBe(await canonicalHash(originalStyle(img, { format, decode, strict, orientation, warnings, colors }).image))
  }
}, 60000)

test('rapid switching ends on the last limit: a later job never reuses an earlier one', async () => {
  const handle = createJobs()
  await ask(handle, { type: 'open', jobId: 1, bytes: sample('cat').slice().buffer, mime: 'image/png', analyze: false })
  const replies = []
  const post = (data) => replies.push(data)
  const seq = ['auto', 4, 16, 'auto', 8]
  await Promise.all(seq.map((colors, i) => handle({ type: 'convert', jobId: 10 + i, opts: toEngineOpts({ w: 36, h: 30 }, { ...DEFAULT_TOOLS, colors }) }, post)))
  const last = replies.find((r) => r.jobId === 14)
  for (const c of last.candidates) expect(countColours(c.rgba)).toBeLessThanOrEqual(8)
  // replies may arrive in any order; the client keeps only the latest job id (client.test.js)
  expect(replies.map((r) => r.jobId).sort()).toEqual([10, 11, 12, 13, 14])
}, 60000)

test('the region is chosen from the source geometry, not the output pixels', () => {
  const tile = (id, width, height, report = { route: 'raster', fit: { offset: [0, 0], resized: [width, height] } }) =>
    ({ id, width, height, rgba: new Uint8ClampedArray(width * height * 4), report })
  const source = tile('original', 84, 56), grid = tile('grid', 42, 28), clean = tile('clean', 42, 28)
  for (let y = 40; y < 56; y++) for (let x = 60; x < 84; x++) source.rgba.set([(x * 37) % 256, (y * 53) % 256, 90, 255], (y * 84 + x) * 4)
  const a = detail([source, grid, clean], source)
  // changing every output pixel (a different colour limit) leaves the region alone
  grid.rgba.fill(200); clean.rgba.fill(17)
  const b = detail([source, grid, clean], source)
  expect([b.x, b.y]).toEqual([a.x, a.y])
  expect(a.x + a.size).toBeGreaterThan(30) // it found the detailed corner
  expect(a.y + a.size).toBeGreaterThan(20)
  expect(beforeRect(grid.report, 84, 56).dst).toEqual([0, 0, 42, 28])
})

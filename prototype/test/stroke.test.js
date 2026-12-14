import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'
import { convert, editorCandidates } from '../src/lib/core/pipeline.ts'
import { radio, INK, CASE, CLEAR, SKY, targetW, targetH } from './radio.ts'

// Read the antenna and its surrounding clearance. An off-path pixel or an
// altered collar should fail even if the shaft is still connected.
function antennaRows(image, background) {
  return [2, 3, 4, 5, 6].map((y) =>
    Array.from({ length: 8 }, (_, i) => {
      const p = (y * image.width + 4 + i) * 4
      const rgba = image.data.subarray(p, p + 4)
      if (rgba.every((v, ch) => v === INK[ch])) return '#'
      if (rgba.every((v, ch) => v === background[ch])) return '.'
      return '?'
    }).join(''))
}

const cases = [
  {
    name: 'straight antenna on transparency at 3:1',
    width: 39, height: 30, background: CLEAR, rise: 0, collar: 2,
    path: 'grid-reduce-k',
    intact: ['........', '#######.', '........', '........', '........'],
    cut: ['........', '##..###.', '........', '........', '........'],
  },
  {
    name: 'straight antenna against an opaque sky at a fractional ratio',
    width: 40, height: 31, background: SKY, rise: 0, collar: 2,
    path: 'grid-then-resample',
    intact: ['........', '#######.', '........', '........', '........'],
    cut: ['........', '##..###.', '........', '........', '........'],
  },
  {
    name: 'slanted antenna on transparency at 3:1',
    width: 39, height: 30, background: CLEAR, rise: 3, collar: 3,
    path: 'grid-reduce-k',
    intact: ['........', '###.....', '...####.', '......#.', '........'],
    cut: ['........', '##......', '....###.', '......#.', '........'],
  },
]

for (const { name, width, height, background, rise, collar, path, intact, cut } of cases) {
  for (const [hasCut, expected] of [[false, intact], [true, cut]]) {
    it(`Clean reduction of a ${name} ${hasCut ? 'keeps the source cut open' : 'keeps the shaft connected'}`, () => {
      const { report, image } = convert(radio(width, height, background, rise, collar, hasCut),
        { targetW, targetH, fit: 'stretch', route: 'grid', cleanup: true })

      expect(report.path).toBe(path)
      expect(report.grid.native).toEqual([width, height])
      expect([image.width, image.height]).toEqual([targetW, targetH])
      expect(antennaRows(image, background)).toEqual(expected)
    })
  }
}

// Exercise the actual editor path, including automatic grid detection, on
// independent palette variants and all four orientations of the antenna.
for (const seed of [43, 47, 821, 1491, 4105, 4113]) for (const vertical of [false, true]) {
  it(`only Clean bridges supported antenna pixels, seed ${seed}, vertical ${vertical}`, () => {
    const { width, height, background, rise, collar } = cases[seed % cases.length]
    for (const cut of [false, true]) {
      const img = radio(width, height, background, rise, collar, cut)
      for (let p = 0; p < img.data.length; p += 4) {
        if (img.data[p] === CASE[0]) img.data[p + 1] = seed % 197 + 30
      }
      if (seed % 4 === 1) {
        for (let y = 0; y < height; y++) for (let x = 0; x < Math.floor(width / 2); x++) {
          const a = (y * width + x) * 4, b = (y * width + width - 1 - x) * 4
          const pixel = img.data.slice(a, a + 4)
          img.data.copyWithin(a, b, b + 4)
          img.data.set(pixel, b)
        }
      }
      let source = img
      if (vertical) {
        const data = new Uint8ClampedArray(img.data.length)
        for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
          const p = (y * width + x) * 4
          data.set(img.data.subarray(p, p + 4), (x * height + y) * 4)
        }
        source = { width: height, height: width, data }
      }
      const size = vertical ? { targetW: targetH, targetH: targetW } : { targetW, targetH }
      const { candidates } = editorCandidates(source, { ...size, fit: 'stretch' })
      const clean = candidates.find(c => c.id === 'clean')
      const faithful = candidates.find(c => c.id === 'grid')
      expect(clean.report.recipe.profile).toBe('ai-sprite-crisp/11')
      expect(clean.report.cleanup.changed.reduceBridge).toBe(0)
      expect(clean.report.cleanup.changed.restored ?? 0).toBe(cut ? 0 : 2)
      expect(faithful.report.cleanup.changed.restored ?? 0).toBe(0)
      expect(clean.image.data).toEqual(convert(source, { ...size, fit: 'stretch', route: 'grid', cleanup: true }).image.data)
    }
  })
}

it('does not infer a stroke from a gap collapsed by palette mapping', () => {
  const img = radio(39, 30, CLEAR, 0, 2, false)
  img.data.set([31, 48, 67, 255], (10 * img.width + 22) * 4)
  for (const options of [{ colors: 2 }, { palette: new Uint8Array([...INK.slice(0, 3), ...CASE.slice(0, 3)]) }]) {
    const { report } = convert(img, { targetW, targetH, route: 'grid', cleanup: true, ...options })
    expect(report.cleanup.changed.restored ?? 0).toBe(0)
  }
})

it('passes the exact-pixel stroke and topology challenges in every orientation', () => {
  const script = fileURLToPath(new URL('../scripts/stroke-challenge.mjs', import.meta.url))
  execFileSync(process.execPath, [script], { encoding: 'utf8' })
})

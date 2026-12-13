import { expect, it } from 'vitest'
import { convert, editorCandidates } from '../src/lib/core/pipeline.ts'
import { radio, CLEAR, INK, targetW, targetH } from './radio.ts'

const options = { targetW, targetH, fit: 'stretch' }
const alpha = (image, x, y) => image.data[(y * image.width + x) * 4 + 3]

function handle(rise, cut) {
  const img = radio(39, 30, CLEAR, rise, 3, cut)
  for (let y = 12; y < 21; y++) for (let x = 3; x < 12; x++) {
    const opening = x >= 6 && x < 9 && y >= 15 && y < 18
    img.data.set(opening ? CLEAR : INK, (y * img.width + x) * 4)
  }
  return img
}

for (const rise of [0, 3]) for (const cut of [false, true]) {
  it(`keeps the radio handle open with antenna rise ${rise}, cut ${cut}`, () => {
    const img = handle(rise, cut)
    const { candidates } = editorCandidates(img, options)
    const clean = candidates.find(c => c.id === 'clean')
    expect(clean.report.path).toBe('grid-reduce-k')
    expect(clean.report.cleanup.changed.pinhole).toBe(0)
    expect(clean.report.cleanup.changed.restored ?? 0).toBe(cut ? 0 : 2)
    expect(alpha(clean.image, 6, 3)).toBe(cut ? 0 : 255)
    for (let y = 4; y <= 6; y++) for (let x = 1; x <= 3; x++) {
      expect(alpha(clean.image, x, y)).toBe(x === 2 && y === 5 ? 0 : 255)
    }
    expect(clean.image.data).toEqual(convert(img, { ...options, cleanup: true }).image.data)
  })
}

for (const [name, x, color] of [['mixed footprint', 7, INK], ['broken rim', 5, CLEAR]]) {
  it(`still fills an apparent pinhole with a ${name}`, () => {
    const img = handle(0, false)
    img.data.set(color, (16 * img.width + x) * 4)
    expect(alpha(convert(img, options).image, 2, 5)).toBe(0)
    const { image, report } = convert(img, { ...options, cleanup: true })
    expect(report.cleanup.changed.pinhole).toBe(1)
    expect(alpha(image, 2, 5)).toBe(255)
  })
}

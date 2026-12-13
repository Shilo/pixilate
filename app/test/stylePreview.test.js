import { expect, test } from 'vitest'
import { detail, preview } from '../src/lib/stylePreview.ts'

function tile(id, width, height) {
  return {
    id, width, height, rgba: new Uint8ClampedArray(width * height * 4),
    report: { route: 'raster', fit: { offset: [0, 0], resized: [width, height] } },
  }
}

test('the shared detail follows the source detail and preserves identical results', () => {
  const grid = tile('grid', 42, 28), clean = tile('clean', 42, 28)
  grid.rgba.fill(255)
  clean.rgba.fill(255)
  clean.rgba[4 * (42 * 19 + 36)] = 0
  const source = tile('original', 84, 56)
  source.rgba.fill(255)
  for (let y = 28; y < 56; y++) for (let x = 56; x < 84; x++) if (x % 4 < 2) source.rgba[4 * (84 * y + x)] = 0 // stripes, bottom right
  const area = detail([source, grid, clean], source)
  expect([area.x, area.y]).toEqual([28, 14])
  const thumb = c => preview(c, source, area).data
  expect(thumb(grid)).toEqual(thumb(tile('grid', 42, 28)).fill(255))
  expect(thumb(clean).includes(0)).toBe(true)
})

test('source crop aligns with the output and narrow art keeps transparent margins', () => {
  const source = tile('original', 30, 14), grid = tile('grid', 1, 14)
  grid.report.fit.crop = [10, 0, 11, 14]
  for (let y = 0; y < 14; y++) source.rgba[(30 * y + 10) * 4 + 3] = 255
  const data = preview(source, source, detail([source, grid], source)).data
  expect(data.filter(v => v === 255)).toHaveLength(4 * 56)
})

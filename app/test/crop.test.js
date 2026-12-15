import { describe, expect, test } from 'vitest'
import { around, cutStyle, drawnBox, gridTimes } from '../src/lib/crop.ts'

const picture = (width, height, inked) => {
  const data = new Uint8ClampedArray(width * height * 4)
  for (const [x, y, alpha = 255] of inked) data.set([10 * x, 10 * y, 7, alpha], 4 * (y * width + x))
  return { width, height, data }
}

describe('Crop empty space', () => {
  test('each style has its own box, and one frame holds them all', () => {
    const boxes = [picture(8, 8, [[3, 3], [5, 2]]), picture(8, 8, [[0, 6], [2, 3]])].map((p) => drawnBox(p))
    expect(boxes).toEqual([[3, 2, 6, 4], [0, 3, 3, 7]])
    expect(around(boxes)).toEqual([0, 2, 6, 7])
    expect(drawnBox(picture(8, 8, [[3, 3], [5, 2]]), 2)).toEqual([2, 2, 6, 4]) // whole squares at twice the grid
  })
  test('faint pixels are no drawing, and an empty picture has no box', () => {
    expect(drawnBox(picture(4, 4, [[1, 1, 127]]))).toBeNull()
  })
  test('whole multiples of the grid', () => {
    const g = { cols: 12, rows: 10 }
    expect([[12, 10], [24, 20], [24, 10], [18, 15], [6, 5]].map((s) => gridTimes(s, g))).toEqual([1, 2, 0, 0, 0])
    expect(gridTimes([12, 10], null)).toBe(0)
  })
  test('cutting keeps shared pictures shared, counts the colours left and says where the cut lies in the source', () => {
    const image = picture(4, 4, [[1, 1], [2, 1], [2, 2]])
    const report = { route: 'grid', grid: { cuts: { x: [0, 9, 20, 31, 40], y: [0, 10, 20, 30, 40] } }, fit: { offset: [0, 0], resized: [4, 4] }, output: { width: 4, height: 4, colors: 3, transparent: true } }
    const raster = { ...report, route: 'raster', output: { ...report.output, colors: null } }
    const done = new Map(), [a, b] = [{ id: 'grid', image, report }, { id: 'nearest', image, report: raster }].map((s) => cutStyle(s, [1, 1, 3, 3], [2, 2], 40, 40, done))
    expect(a.image.data).toBe(b.image.data)
    expect([...a.image.data.slice(0, 4)]).toEqual([10, 10, 7, 255])
    expect(a.report).toMatchObject({ trim: { box: [9, 10, 31, 30], cells: [2, 2] }, output: { width: 2, height: 2, colors: 3, transparent: true }, fit: { resized: [2, 2] }, grid: { cuts: { x: [9, 31], y: [10, 30] } } })
    expect(b.report.trim.box).toEqual([10, 10, 30, 30])
    expect(b.report.output.colors).toBeNull()
  })
})

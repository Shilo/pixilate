import type { convert } from '$engine/core/pipeline.ts'
import type { GridOverride, Report } from './types.ts'
import { countColours } from './geometry.ts'
// Crop empty space is a cut of the finished whole picture, so no pixel of the drawing changes. Asking the engine for
// the cropped part instead would sample that part again, with slightly different squares. Pure; tested in test/crop.test.js.

type Style = { id: string; image: ReturnType<typeof convert>['image']; report: Report }

const DRAWN = ['grid', 'clean', 'smooth'] // the plain resizes keep a background the tools removed

/** [x0, y0, x1, y1] around every opaque pixel of the pixel-art styles, widened to whole steps of k. Null: nothing opaque. */
export function drawnBox(styles: Pick<Style, 'id' | 'image'>[], k = 1) {
  let x0 = Infinity, y0 = Infinity, x1 = 0, y1 = 0
  for (const { image: { data, width, height } } of styles.filter((s) => DRAWN.includes(s.id)))
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (data[4 * (y * width + x) + 3] > 127) {
      if (x < x0) x0 = x
      if (x >= x1) x1 = x + 1
      if (y < y0) y0 = y
      if (y >= y1) y1 = y + 1
    }
  return x1 ? [x0, y0, x1, y1].map((v, i) => (i < 2 ? Math.floor(v / k) : Math.ceil(v / k)) * k) : null
}

/** How many times larger the size is than the grid: a whole number, or 0. */
export function gridTimes([w, h]: number[], grid: GridOverride | null) {
  const k = grid ? w / grid.cols : 0
  return Number.isInteger(k) && k >= 1 && h === k * grid!.rows ? k : 0
}

/** Cut the styles to the box. The report then says where the cut lies in the source, and in squares (`cells`). */
export function cutStyles<S extends Style>(styles: S[], box: number[], cells: number[] | undefined, W: number, H: number): S[] {
  const [x0, y0, x1, y1] = box, w = x1 - x0, h = y1 - y0, done = new Map<object, Style['image']>()
  return styles.map((s) => {
    const { image, report } = s, { width } = image
    let cut = done.get(image.data)
    if (!cut) {
      cut = { ...image, width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }
      for (let y = 0; y < h; y++) cut.data.set(image.data.subarray(4 * ((y + y0) * width + x0), 4 * ((y + y0) * width + x1)), 4 * y * w)
      done.set(image.data, cut)
    }
    // output position -> source position, along the engine's own uneven lines where it followed them
    const { offset, resized } = report.fit, cuts = report.route === 'grid' ? report.grid!.cuts : null
    const at = (i: 0 | 1, v: number) => {
      const t = Math.min(1, Math.max(0, (v - offset[i]) / resized[i])), lines = cuts?.[i ? 'y' : 'x']
      if (!lines) return t * (i ? H : W)
      const p = t * (lines.length - 1), n = Math.floor(p)
      return n === p ? lines[n] : lines[n] + (p - n) * (lines[n + 1] - lines[n])
    }
    const [l, t, r, b] = [at(0, x0), at(1, y0), at(0, x1), at(1, y1)]
    let clear = false
    for (let p = 3; p < cut.data.length && !clear; p += 4) clear = cut.data[p] === 0
    return {
      ...s, image: cut,
      report: {
        ...report,
        trim: { enabled: true, tau: 127, comparison: '>', basis: 'cells', box: [Math.floor(l), Math.floor(t), Math.ceil(r), Math.ceil(b)], cells },
        fit: { ...report.fit, basis: [w, h], crop: null, offset: [0, 0], resized: [w, h] },
        grid: report.grid && cuts ? { ...report.grid, cuts: { x: [l, r], y: [t, b] } } : report.grid,
        output: { ...report.output, width: w, height: h, colors: report.output.colors === null ? null : countColours(cut.data), transparent: clear },
      },
    } as S
  })
}

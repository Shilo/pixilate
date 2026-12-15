import type { Report } from './types.ts'
// Stage geometry (spec §8.4, §8.5, §8.6). Pure; tested in test/geometry.test.js.

/**
 * Where the source sits under the result: { src: [x0, y0, x1, y1] in source px, dst: [ox, oy, fw, fh] in output px }.
 * Grid route: the lattice used (already cropped by trim and cover). Raster route: the trim box offset by the
 * cover crop. Identity: the whole image.
 */
export function beforeRect(report: Report, W: number, H: number) {
  const dst = [...report.fit.offset, ...report.fit.resized]
  if (report.route === 'grid') {
    const { x, y } = report.grid.cuts
    return { src: [x[0], y[0], x[x.length - 1], y[y.length - 1]], dst }
  }
  const b = report.trim?.box ?? [0, 0, W, H], c = report.fit.crop
  return { src: c ? [b[0] + c[0], b[1] + c[1], b[0] + c[2], b[1] + c[3]] : [...b], dst }
}

/** Fit the limiting axis without cropping. Manual zoom still uses whole device pixels. */
export function fitZoom(stage: {width: number; height: number}, w: number, h: number, dpr = 1) {
  const s = Math.min((stage.width * dpr) / w, (stage.height * dpr) / h)
  return Number.isFinite(s) && s > 0 ? s : 1
}

/** Even a very small sprite can fill the viewport and be inspected above Fit. */
export const zoomLimit = (fit: number) => Math.max(64, Math.ceil(fit * 2))

/** Keep pinches continuous even at fractional Fit. Buttons use whole steps. */
export function pinchZoom(start: number, ratio: number, fit: number) {
  return Math.max(Math.min(1, fit), Math.min(Math.max(zoomLimit(fit), start), start * ratio))
}

/** Visible interval along one axis of the art, in CSS pixels from its edge.
 * The split control spans this interval, even when the middle of the art is offscreen. */
/** `frame` is what the stage centres; the picture starts `offset` into it. */
export function visibleSpan(size: number, viewport: number, scroll: number, padding: number, frame = size, offset = 0) {
  const origin = Math.max(padding, (viewport - frame) / 2) - scroll + offset
  const start = Math.max(0, -origin)
  return { start, length: Math.max(0, Math.min(size, viewport - origin) - start) }
}

export const SCALES = [1, 2, 4, 8, 16]
/** Keep the unchanged source. Only enlargements need the 4096 px side limit. */
export const exportScales = (w: number, h: number) => SCALES.filter((s) => s === 1 || (w * s <= 4096 && h * s <= 4096))

/** Distinct visible colours of RGBA8 (for the Original style, which the engine does not palette-count). */
export function countColours(rgba: Uint8ClampedArray) {
  // A full-size photo can have millions of distinct colours. Bound memory at 2 MiB.
  const seen = new Uint8Array(1 << 21)
  let count = 0
  for (let p = 0; p < rgba.length; p += 4) if (rgba[p + 3]) {
    const rgb = (rgba[p] << 16) | (rgba[p + 1] << 8) | rgba[p + 2]
    const byte = rgb >> 3, mask = 1 << (rgb & 7)
    if (!(seen[byte] & mask)) { count++; seen[byte] |= mask }
  }
  return count
}

/** Read-only palette in first appearance order, bounded even on larger exact art. */
export function paletteSwatches(rgba: Uint8ClampedArray) {
  const seen = new Set<number>()
  for (let p = 0; p < rgba.length && seen.size < 64; p += 4) {
    if (rgba[p + 3]) seen.add((rgba[p] << 16) | (rgba[p + 1] << 8) | rgba[p + 2])
  }
  return Array.from(seen, rgb => '#' + rgb.toString(16).padStart(6, '0'))
}

/** Nearest-neighbour integer upscale of RGBA8. */
export function upscale(rgba: Uint8ClampedArray, w: number, h: number, k: number) {
  if (k === 1) return rgba
  if (rgba.byteOffset % 4) rgba = rgba.slice()
  const W = w * k, out = new Uint8ClampedArray(W * h * k * 4), src = new Uint32Array(rgba.buffer, rgba.byteOffset, w * h), dst = new Uint32Array(out.buffer)
  for (let y = 0; y < h * k; y++) {
    const row = ((y / k) | 0) * w
    for (let x = 0; x < W; x++) dst[y * W + x] = src[row + ((x / k) | 0)]
  }
  return out
}

/** Magnifier zoom in whole screen pixels per art pixel: three times the preview, or two where that
 * would leave fewer than five art pixels across the lens, and at least 12 CSS pixels. */
export const lensZoom = (z: number, dpr: number, edge: number) =>
  Math.round(Math.max(12 * dpr, 2 * z, Math.min(3 * z, edge / 5)))

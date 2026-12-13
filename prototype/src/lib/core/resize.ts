import type { Box, Image } from './types.ts'
import { roundHalfEven } from './canonical.ts'
// Plain (non-pixel-art) resize for the Original style (docs/reviews/original-resize.md, D78).
// Per axis: area averaging when reducing, bilinear (pixel-centre, edge-clamped) when enlarging, a copy when
// equal. Colour is weighted by alpha (premultiplied), so transparent pixels never bleed into visible ones,
// and averaged in sRGB like browsers and common editors. Every weight is an integer and every sum is an
// exact integer below 2^53 (65025 * source pixels * 2048 at most), so the output is identical everywhere.

interface Taps { start: Int32Array; count: Int32Array; weight: Float64Array; offset: Int32Array; total: number }

/** Integer taps from a source span of `len` pixels to `n` output pixels. */
function taps(len: number, n: number): Taps {
  const start = new Int32Array(n), count = new Int32Array(n), offset = new Int32Array(n + 1), w: number[] = []
  let total
  if (n < len) { // area: output i covers [i*len, (i+1)*len) and source j covers [j*n, (j+1)*n), in 1/n pixels
    total = len
    for (let i = 0; i < n; i++) {
      const a = i * len, b = a + len, j0 = Math.floor(a / n), j1 = Math.ceil(b / n)
      start[i] = j0; count[i] = j1 - j0; offset[i] = w.length
      for (let j = j0; j < j1; j++) w.push(Math.min(b, (j + 1) * n) - Math.max(a, j * n))
    }
  } else if (n > len) { // bilinear: centre (i + 1/2) * len / n - 1/2, in 1/(2n) pixels
    total = 2 * n
    for (let i = 0; i < n; i++) {
      const c = (2 * i + 1) * len - n, j = Math.floor(c / total), f = c - j * total
      offset[i] = w.length
      if (j < 0) { start[i] = 0; count[i] = 1; w.push(total) }
      else if (j >= len - 1) { start[i] = len - 1; count[i] = 1; w.push(total) }
      else { start[i] = j; count[i] = 2; w.push(total - f, f) }
    }
  } else { // equal: a copy
    total = 1
    for (let i = 0; i < n; i++) { start[i] = i; count[i] = 1; offset[i] = i; w.push(1) }
  }
  offset[n] = w.length
  return { start, count, weight: Float64Array.from(w), offset, total }
}

/**
 * resizeImage(img, width, height, crop?) -> Image of exactly width x height: the crop box (default the whole
 * image) resized with area averaging on reduced axes and bilinear on enlarged ones. Alpha is kept (partial
 * alpha and soft edges remain); RGB under alpha 0 is 0. A same-size call without a crop returns a copy.
 */
export function resizeImage(img: Image, width: number, height: number, crop: Box | null = null): Image {
  const [x0, y0, x1, y1] = crop ?? [0, 0, img.width, img.height]
  const sw = x1 - x0, sh = y1 - y0, W = img.width, d = img.data
  const tx = taps(sw, width), ty = taps(sh, height)
  // Horizontal pass on the needed rows: premultiplied integer sums, 4 channels (r*a, g*a, b*a, a).
  const mid = new Float64Array(width * sh * 4)
  for (let y = 0; y < sh; y++) {
    const row = ((y + y0) * W + x0) * 4
    for (let x = 0; x < width; x++) {
      let r = 0, g = 0, b = 0, a = 0
      for (let t = tx.offset[x], s = row + tx.start[x] * 4; t < tx.offset[x + 1]; t++, s += 4) {
        const wa = tx.weight[t] * d[s + 3]
        r += wa * d[s]; g += wa * d[s + 1]; b += wa * d[s + 2]; a += wa
      }
      const o = (y * width + x) * 4
      mid[o] = r; mid[o + 1] = g; mid[o + 2] = b; mid[o + 3] = a
    }
  }
  const out = new Uint8ClampedArray(width * height * 4), den = tx.total * ty.total
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let r = 0, g = 0, b = 0, a = 0
      for (let t = ty.offset[y], s = (ty.start[y] * width + x) * 4; t < ty.offset[y + 1]; t++, s += width * 4) {
        const w = ty.weight[t]
        r += w * mid[s]; g += w * mid[s + 1]; b += w * mid[s + 2]; a += w * mid[s + 3]
      }
      const alpha = roundHalfEven(a, den), o = (y * width + x) * 4
      if (!alpha) continue
      out[o] = roundHalfEven(r, a); out[o + 1] = roundHalfEven(g, a); out[o + 2] = roundHalfEven(b, a); out[o + 3] = alpha
    }
  }
  return { width, height, data: out }
}

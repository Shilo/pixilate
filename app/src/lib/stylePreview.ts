import type { Candidate } from './types.ts'
import { beforeRect } from './geometry.ts'

// Pick one detail for the entire set, independent of which radio is checked. Score the unlimited source under
// each output pixel, never the output colours, so the region stays put across colour limits and styles.
export function detail(candidates: Candidate[], source: Candidate) {
  const base = candidates.find(c => c.id === 'grid') ?? candidates.find(c => c.id !== 'original') ?? candidates[0]
  const { width, height } = base
  const size = base.id === 'original' ? Math.max(width, height) : Math.min(14, Math.max(width, height))
  let x = Math.floor((width - size) / 2), y = Math.floor((height - size) / 2)
  if (base.id !== 'original') {
    const { src, dst } = beforeRect(base.report, source.width, source.height)
    const at = (i: number, d: number, n: number) => Math.min(n - 1, Math.floor(src[d] + (i + .5 - dst[d]) * (src[d + 2] - src[d]) / dst[d + 2]))
    const rgba = new Uint8ClampedArray(width * height * 4)
    for (let v = dst[1]; v < Math.min(height, dst[1] + dst[3]); v++) for (let u = dst[0]; u < Math.min(width, dst[0] + dst[2]); u++) {
      const sx = at(u, 0, source.width), sy = at(v, 1, source.height)
      if (sx < 0 || sy < 0 || u < 0 || v < 0) continue
      rgba.set(source.rgba.subarray((sy * source.width + sx) * 4, (sy * source.width + sx) * 4 + 4), (v * width + u) * 4)
    }
    let best = 0
    for (let j = 0; j < height; j += size) for (let i = 0; i < width; i += size) {
      const left = Math.max(0, Math.min(i, width - size)), top = Math.max(0, Math.min(j, height - size))
      let score = 0
      for (let v = top; v < Math.min(height, top + size); v++) for (let u = left; u < Math.min(width, left + size); u++) {
        const p = (v * width + u) * 4
        if (rgba[p + 3]) score++
        for (let k = p; k < p + 4; k++) {
          if (u > left) score += Math.abs(rgba[k] - rgba[k - 4])
          if (v > top) score += Math.abs(rgba[k] - rgba[k - width * 4])
        }
      }
      if (score > best) {
        best = score
        if (width >= size) x = left
        if (height >= size) y = top
      }
    }
  }
  return { base, x, y, size }
}

// Map through the same source crop and padding as Before. Never allocate a source-sized canvas.
// `source` is the decoded source at its own size; a resized Original maps like any other style.
export function preview(c: Candidate, source: Candidate, area: ReturnType<typeof detail>) {
  const { base, x, y, size } = area
  const rect = (item: Candidate) => item.report.path === 'noop'
    ? { src: [0, 0, source.width, source.height], dst: [0, 0, source.width, source.height] }
    : beforeRect(item.report, source.width, source.height)
  const a = rect(base), b = rect(c)
  const edge = 56
  function axis(origin: number, d: number) {
    return Array.from({ length: edge }, (_, i) => {
      const fraction = (origin + (i + .5) * size / edge - a.dst[d]) / a.dst[d + 2]
      const position = a.src[d] + fraction * (a.src[d + 2] - a.src[d])
      return Math.floor(b.dst[d] + (position - b.src[d]) * b.dst[d + 2] / (b.src[d + 2] - b.src[d]))
    })
  }
  const xs = axis(x, 0), ys = axis(y, 1)
  const data = new Uint8ClampedArray(edge * edge * 4)
  ys.forEach((v, j) => xs.forEach((u, i) => {
    if (u < 0 || v < 0 || u >= c.width || v >= c.height) return
    const p = (v * c.width + u) * 4
    for (let k = 0; k < 4; k++) data[(j * edge + i) * 4 + k] = c.rgba[p + k]
  }))
  return { data, edge }
}

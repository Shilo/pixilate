import type { Candidate } from './types.ts'
import { beforeRect } from './geometry.ts'

// Pick one detail for the entire set, independent of which radio is checked.
export function detail(candidates: Candidate[]) {
  const base = candidates.find(c => c.id === 'grid') ?? candidates.find(c => c.id !== 'original') ?? candidates[0]
  const { width, height, rgba } = base
  const size = base.id === 'original' ? Math.max(width, height) : Math.min(14, Math.max(width, height))
  let x = Math.floor((width - size) / 2), y = Math.floor((height - size) / 2)
  const others = candidates.filter(c => c !== base && c.id !== 'original' && c.width === width && c.height === height)
  let best = 0
  if (base.id !== 'original') {
    for (let j = 0; j < height; j += size) for (let i = 0; i < width; i += size) {
      const left = Math.max(0, Math.min(i, width - size)), top = Math.max(0, Math.min(j, height - size))
      let score = 0
      for (let v = top; v < Math.min(height, top + size); v++) for (let u = left; u < Math.min(width, left + size); u++) {
        const p = (v * width + u) * 4
        if (rgba[p + 3]) score++
        for (let k = p; k < p + 4; k++) {
          if (u > left) score += Math.abs(rgba[k] - rgba[k - 4])
          if (v > top) score += Math.abs(rgba[k] - rgba[k - width * 4])
          for (const c of others) score += Math.abs(rgba[k] - c.rgba[k]) * (c.id === 'nearest' ? 1 : 3)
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

import type { Indexed } from './types.ts'

// Intersection length of [start, stop) with one cell, in integer subunits.
function overlap(start: number, stop: number, cell: number, size: number): number {
  return Math.max(0, Math.min(stop, (cell + 1) * size) - Math.max(start, cell * size))
}

interface Bridge {
  ink: number
  first: number
  from: number
  to: number
  conflict: boolean
}

/** Restore short breaks in isolated strokes. Compare original palette indices strictly,
 * even when the reducer grouped similar tones under one representative. */
export function repair(source: Indexed, output: Indexed): Int16Array {
  const { w, h, index } = output
  const result = index.slice()
  if (source.w < w || source.h < h || (source.w === w && source.h === h)) return result

  // Keep conflicting claims in the neighborhood map so a third claim can't
  // win by scan order. Even a partial collision vetoes the entire bridge.
  const owners = new Map<number, Bridge>()
  function propose(cells: number[], ink: number, from: number, to: number): void {
    const bridge: Bridge = { ink, from, to, first: cells[0], conflict: false }
    for (const p of cells) {
      const x = p % w
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (x + dx < 0 || x + dx >= w) continue
        const other = owners.get(p + dy * w + dx)
        if (other && other !== bridge) other.conflict = bridge.conflict = true
      }
      owners.set(p, bridge)
    }
  }

  function scan(transpose: boolean): void {
    const width = transpose ? h : w, height = transpose ? w : h
    const sw = transpose ? source.h : source.w, sh = transpose ? source.w : source.h
    const step = transpose ? w : 1, row = transpose ? 1 : w
    const sx = transpose ? source.w : 1, sy = transpose ? 1 : source.w

    function check(x: number, y: number, span: number, dy: number, ink: number, bg: number): void {
      const end = y + dy
      if (end < 0 || end >= height) return
      const lo = Math.max(0, Math.min(y, end) - 1), hi = Math.min(height - 1, Math.max(y, end) + 1)
      const p = x * step + y * row, q = p + span * step + dy * row
      if (index[q] !== ink) return
      // Include a one-cell margin on either side. A new pixel may only
      // touch the two anchors or another pixel of this same bridge.
      for (let i = x; i <= x + span; i++) for (let j = lo; j <= hi; j++) {
        const at = i * step + j * row
        if (at !== p && at !== q && index[at] !== bg) return
      }

      // Include both samples when an anchor center lies on a pixel edge.
      const first = Math.ceil((2 * x + 1) * sw / (2 * width)) - 1
      const last = Math.floor((2 * (x + span) + 1) * sw / (2 * width))
      const top = Math.floor(lo * sh / height), bottom = Math.ceil((hi + 1) * sh / height)
      const votes = [0, 0, 0, 0]
      let low = top, high = bottom - 1, previous = 0
      for (let u = first; u <= last; u++) {
        // Every cross-section needs exactly one unbroken run, at most
        // one output cell thick. Never interpolate over missing evidence.
        let a = -1, b = -1
        for (let v = top; v < bottom; v++) {
          const k = source.index[u * sx + v * sy]
          if (k === bg) continue
          if (k !== ink || (b >= 0 && v !== b + 1)) return
          if (a < 0) a = v
          b = v
        }
        if (a < 0 || (b - a + 1) * height > sh) return
        if (!dy) {
          // Require a common strand strictly inside the anchor row.
          low = Math.max(low, a)
          high = Math.min(high, b)
          if (low > high || (2 * low + 1) * height >= 2 * (y + 1) * sh ||
              (2 * high + 1) * height <= 2 * y * sh) return
          continue
        }

        // A monotone center moving at most one source pixel per column
        // guarantees 8-connectivity even as the run changes thickness.
        const center = a + b
        const advance = (center - previous) * dy
        if (u > first && (advance < 0 || advance > 2)) return
        previous = center
        const start = a * height, stop = (b + 1) * height
        const balance = overlap(start, stop, end, sh) - overlap(start, stop, y, sh)
        for (let i = 0; i <= span; i++) {
          votes[i] += balance * overlap(u * width, (u + 1) * width, x + i, sw)
        }
      }

      // Require unique area winners, including at the anchors. Never
      // resolve a tie by picking the first row in the scan direction.
      if (dy && (votes[0] >= 0 || votes[span] <= 0)) return
      const cells: number[] = []
      for (let i = 1; i < span; i++) {
        if (dy && (!votes[i] || (votes[i - 1] > 0 && votes[i] < 0))) return
        cells.push(p + i * step + (votes[i] > 0 ? dy * row : 0))
      }
      propose(cells, ink, p, q)
    }

    for (let y = 0; y < height; y++) for (let x = 0; x < width - 2; x++) {
      const p = x * step + y * row
      const ink = index[p], bg = index[p + step]
      if (ink < 0 || ink === bg) continue
      for (let span = 2; span <= 3 && x + span < width; span++) {
        for (let dy = -1; dy <= 1; dy++) check(x, y, span, dy, ink, bg)
      }
    }
  }

  scan(false)
  scan(true)
  if (!owners.size) return result

  // The reducer may have closed a different opening elsewhere in a line.
  // Join equal 8-connected output pixels first, then test the proposals
  // together. Reject a whole group if any combination would close a loop.
  // This also avoids choosing a gap based on scan order.
  const parent = new Int32Array(index.length).fill(-1)
  const cycle = new Uint8Array(index.length)
  function root(p: number): number {
    while (parent[p] >= 0) {
      if (parent[parent[p]] >= 0) parent[p] = parent[parent[p]]
      p = parent[p]
    }
    return p
  }
  function join(a: number, b: number, proposed = false) {
    let i = root(a), j = root(b)
    if (i === j) {
      if (proposed) cycle[i] = 1
      return
    }
    if (parent[i] > parent[j]) [i, j] = [j, i]
    parent[i] += parent[j]
    parent[j] = i
    cycle[i] |= cycle[j]
  }
  for (let p = 0; p < index.length; p++) {
    const k = index[p], x = p % w
    if (k < 0) continue
    if (x && index[p - 1] === k) join(p, p - 1)
    if (p < w) continue
    if (x && index[p - w - 1] === k) join(p, p - w - 1)
    if (index[p - w] === k) join(p, p - w)
    if (x + 1 < w && index[p - w + 1] === k) join(p, p - w + 1)
  }
  for (const [p, b] of owners) {
    if (!b.conflict && b.first === p) join(b.from, b.to, true)
  }
  for (const [p, b] of owners) if (!b.conflict && !cycle[root(b.from)]) result[p] = b.ink
  return result
}

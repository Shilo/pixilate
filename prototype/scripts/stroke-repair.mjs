// Experimental post-pass for reduceToTarget. Both images share palette indices.
export function repair(source, output, { slopes = true } = {}) {
  const { w, h, index } = output
  const result = index.slice()
  if (source.w <= w || source.h <= h) return result

  // Keep whole proposals atomic. A collision, including two proposals in
  // adjacent cells, invalidates both rather than giving scan order priority.
  const proposals = []
  function propose(cells, ink) { proposals.push({ cells, ink, conflict: false }) }

  function scan(width, height, step, row, sw, sh, sx, sy) {
    // Between anchor centres, require a common straight strand in every
    // cross-section. Reject forks, other colours and neighbouring strokes.
    function continuous(left, right, y, ink, bg) {
      const first = Math.ceil((left + 0.5) * sw / width) - 1
      const last = Math.floor((right + 0.5) * sw / width)
      const top = Math.floor((y - 1) * sh / height)
      const bottom = Math.ceil((y + 2) * sh / height)
      // Assign a strand by pixel centre, even at fractional reductions.
      let low = Math.floor(y * sh / height - 0.5) + 1
      let high = Math.ceil((y + 1) * sh / height - 0.5) - 1
      for (let x = first; x <= last; x++) {
        let start = -1, end = -1
        for (let v = top; v < bottom; v++) {
          const k = source.index[x * sx + v * sy]
          if (k === bg) continue
          if (k !== ink || (end >= 0 && v !== end + 1)) return false
          if (start < 0) start = v
          end = v
        }
        if (start < 0 || (end - start + 1) * height > sh) return false
        low = Math.max(low, start)
        high = Math.min(high, end)
        if (low > high) return false
      }
      return true
    }

    for (let y = 1; y < height - 1; y++) {
      for (let left = 0; left < width - 2; left++) {
        const p = y * row + left * step
        const ink = index[p], bg = index[p + step]
        if (ink < 0 || ink === bg) continue
        let right = left + 1
        while (right < width && right - left <= 3 && index[y * row + right * step] === bg) right++
        if (right - left > 3 || right === width || index[y * row + right * step] !== ink) continue
        let clear = true
        for (let x = left; x <= right; x++) {
          const q = y * row + x * step
          if (index[q - row] !== bg || index[q + row] !== bg) { clear = false; break }
        }
        if (!clear || !continuous(left, right, y, ink, bg)) continue
        propose(right - left === 2 ? [p + step] : [p + step, p + 2 * step], ink)
      }
    }
  }
  scan(w, h, 1, w, source.w, source.h, 1, source.w)
  scan(h, w, w, 1, source.h, source.w, source.w, 1)
  // A sloping strand may move one output row while crossing a short break.
  // Verify a single connected source run at each step, then choose just one
  // cell per missing column. Reject ambiguous ties rather than biasing a side.
  function slope(width, height, step, row, sw, sh, sx, sy) {
    for (let y = 1; y < height - 1; y++) for (let x = 0; x < width - 2; x++) {
      const p = y * row + x * step, ink = index[p], bg = index[p + step]
      if (ink < 0 || bg === ink) continue
      for (const dy of [-1, 1]) for (const span of [2, 3]) {
        const end = y + dy
        if (end < 1 || end >= height - 1 || x + span >= width || index[p + span * step + dy * row] !== ink) continue
        const lo = Math.min(y, end) - 1, hi = Math.max(y, end) + 1
        let clear = true
        for (let i = 0; i <= span; i++) for (let j = lo; j <= hi; j++) {
          const anchor = (!i && j === y) || (i === span && j === end)
          if (!anchor && index[(x + i) * step + j * row] !== bg) clear = false
        }
        if (!clear) continue
        const votes = [0, 0, 0, 0]
        let previous = -1
        const start = Math.ceil((x + .5) * sw / width) - 1, stop = Math.floor((x + span + .5) * sw / width)
        for (let u = start; u <= stop && clear; u++) {
          let a = -1, b = -1
          for (let v = Math.floor(lo * sh / height); v < Math.ceil((hi + 1) * sh / height); v++) {
            const k = source.index[u * sx + v * sy]
            if (k === bg) continue
            if (k !== ink || (b >= 0 && v !== b + 1)) { clear = false; break }
            if (a < 0) a = v
            b = v
            // Exact overlap area in integer units. A pixel centered on a
            // boundary contributes equally to either side, even under flips.
            const overlap = (p, q, small, large) => Math.max(0,
              Math.min((p + 1) * small, (q + 1) * large) - Math.max(p * small, q * large))
            const balance = overlap(v, end, height, sh) - overlap(v, y, height, sh)
            for (let i = 0; i <= span; i++) votes[i] += balance * overlap(u, x + i, width, sw)
          }
          const center = a + b
          if (a < 0 || (b - a + 1) * height > sh || (previous >= 0 && (Math.abs(center - previous) > 2 || (center - previous) * dy < 0))) clear = false
          previous = center
        }
        if (!clear || votes[0] >= 0 || votes[span] <= 0 || !votes[1] || (span === 3 && !votes[2])) continue
        if (span === 3 && votes[1] > 0 && votes[2] < 0) continue
        const cell = i => p + i * step + (votes[i] > 0 ? dy * row : 0)
        propose(span === 2 ? [cell(1)] : [cell(1), cell(2)], ink)
      }
    }
  }
  if (slopes) {
    slope(w, h, 1, w, source.w, source.h, 1, source.w)
    slope(h, w, w, 1, source.h, source.w, source.w, 1)
  }
  const owners = new Map()
  for (const proposal of proposals) for (const p of proposal.cells) {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (p % w + dx < 0 || p % w + dx >= w) continue
      const other = owners.get(p + dy * w + dx)
      if (other && other !== proposal) other.conflict = proposal.conflict = true
    }
    owners.set(p, proposal)
  }
  for (const { cells, ink, conflict } of proposals) if (!conflict) {
    for (const p of cells) result[p] = ink
  }
  return result
}

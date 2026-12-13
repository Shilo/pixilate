// Research only, 2026-12-13. Independent numerical interpretation of Kopf,
// Shamir & Peers (2013), Content-Adaptive Image Downscaling, eqs. 6–13.
// https://johanneskopf.de/publications/downscaling/ (paper/downscaling.pdf,
// paper/pseudocode.pdf and supplementary/index.html). No palette postprocess.
//
// Assumptions / deviations: sRGB D65, CIELAB divided uniformly by 100.
// Pixel centres and covariance are in output-cell units (so the eigenvalue
// limits are scale independent). Start with variance 1/3 and a spatial-only
// pass to avoid bias from normalizing a tiny Gaussian around arbitrary grey.
// Thereafter use sigma=1e-4 with log-space normalization. Disable edge orientation by default for pixel art (§5.1). Stop at 24 passes by default
// even if unconverged. No claim of pixel parity with the authors' results.

const clamp = (x, a, b) => Math.max(a, Math.min(b, x))
const linear = u => u <= .04045 ? u / 12.92 : ((u + .055) / 1.055) ** 2.4
const encode = u => 255 * (u <= .0031308 ? 12.92 * u : 1.055 * u ** (1 / 2.4) - .055)
const lab = t => t > (6 / 29) ** 3 ? Math.cbrt(t) : t * 841 / 108 + 4 / 29
const xyz = t => t > 6 / 29 ? t ** 3 : (t - 4 / 29) * 108 / 841

function readColors(data) {
  const colors = new Float64Array(data.length / 4 * 3)
  for (let i = 0, j = 0; i < data.length; i += 4, j += 3) {
    if (data[i + 3] !== 255) throw new RangeError('Opaque pixels required')
    const r = linear(data[i] / 255), g = linear(data[i + 1] / 255), b = linear(data[i + 2] / 255)
    const x = lab((.4124564*r + .3575761*g + .1804375*b) / .95047)
    const y = lab(.2126729*r + .7151522*g + .072175*b)
    const z = lab((.0193339*r + .119192*g + .9503041*b) / 1.08883)
    colors[j] = 1.16*y - .16
    colors[j + 1] = 5*(x - y)
    colors[j + 2] = 2*(y - z)
  }
  return colors
}

function writeColor({ l, a, b }, data, i) {
  const f = (l + .16) / 1.16
  const x = .95047 * xyz(f + a / 5), y = xyz(f), z = 1.08883 * xyz(f - b / 2)
  if (!Number.isFinite(x + y + z)) throw new Error('Invalid kernel mean')
  data[i] = encode(3.2404542*x - 1.5371385*y - .4985314*z)
  data[i + 1] = encode(-.969266*x + 1.8760108*y + .041556*z)
  data[i + 2] = encode(.0556434*x - .2040259*y + 1.0572252*z)
  data[i + 3] = 255
}

// Each support is a clipped rectangle of radius two output cells.
function kernel(x, y, width, height, rx, ry) {
  const left = Math.max(0, Math.floor((x - 2)*rx - .5) + 1)
  const top = Math.max(0, Math.floor((y - 2)*ry - .5) + 1)
  const right = Math.min(width, Math.ceil((x + 2)*rx - .5))
  const bottom = Math.min(height, Math.ceil((y + 2)*ry - .5))
  const stride = right - left
  return { x, y, cx: x, cy: y, left, top, right, bottom, stride,
    xx: 1/3, xy: 0, yy: 1/3, l: 0, a: 0, b: 0, sigma: .0001,
    weights: new Float64Array(stride * (bottom - top)) }
}

function expectation(k, width, rx, ry, colors, peak, first) {
  const spatial = .5 / (k.xx*k.yy - k.xy*k.xy)
  const chroma = first ? 0 : .5 / (k.sigma*k.sigma)
  const weights = k.weights
  let max = -Infinity, j = 0
  for (let y = k.top; y < k.bottom; y++) {
    const dy = (y + .5)/ry - k.y
    for (let x = k.left; x < k.right; x++) {
      const dx = (x + .5)/rx - k.x, p = 3*(y*width + x)
      const distance = (colors[p] - k.l)**2 + (colors[p+1] - k.a)**2 + (colors[p+2] - k.b)**2
      const score = -spatial*(k.yy*dx*dx - 2*k.xy*dx*dy + k.xx*dy*dy) - chroma*distance
      weights[j++] = score
      max = Math.max(max, score)
    }
  }
  let sum = 0
  for (let i = 0; i < j; i++) sum += Math.exp(weights[i] - max)
  const normalizer = max + Math.log(sum)
  j = 0
  for (let y = k.top; y < k.bottom; y++) {
    for (let p = y*width + k.left; p < y*width + k.right; p++) {
      peak[p] = Math.max(peak[p], weights[j++] -= normalizer)
    }
  }
}

function maximize(k, width, rx, ry, colors, total) {
  let mass = 0, sx = 0, sy = 0, xx = 0, xy = 0, yy = 0, l = 0, a = 0, b = 0, j = 0
  for (let y = k.top; y < k.bottom; y++) {
    const dy = (y + .5)/ry - k.y
    for (let x = k.left; x < k.right; x++) {
      const p = y*width + x, dx = (x + .5)/rx - k.x
      const g = k.weights[j++] /= total[p]
      mass += g
      sx += g*dx
      sy += g*dy
      xx += g*dx*dx
      xy += g*dx*dy
      yy += g*dy*dy
      l += g*colors[3*p]
      a += g*colors[3*p+1]
      b += g*colors[3*p+2]
    }
  }
  if (!(mass > 0)) throw new Error('Empty kernel')
  k.mx = k.x + sx/mass
  k.my = k.y + sy/mass
  k.l = l/mass
  k.a = a/mass
  k.b = b/mass
  // Second moments about the previous centre, as in the supplement.
  // Apply the eigenvalue clamp directly to a symmetric 2x2 matrix.
  const gap = Math.hypot(xx - yy, 2*xy)
  const hi = clamp((xx + yy + gap)/(2*mass), .05, .1)
  const lo = clamp((xx + yy - gap)/(2*mass), .05, .1)
  const scale = gap ? (hi - lo)/gap : 0
  k.xx = (hi + lo + scale*(xx - yy))/2
  k.yy = hi + lo - k.xx
  k.xy = scale*xy
}

// Cardinal pairs only, following section 4.2 over the supplement. Sum
// forward differences of the pair fraction on shared support, ignoring
// undefined 0/0 samples. Compare unoriented normals in output coordinates.
function falseEdge(k, n, horizontal, rx, ry) {
  const left = Math.max(k.left, n.left), right = Math.min(k.right, n.right)
  const top = Math.max(k.top, n.top), bottom = Math.min(k.bottom, n.bottom)
  let overlap = 0, gx = 0, gy = 0
  for (let y = top; y < bottom; y++) {
    for (let x = left; x < right; x++) {
      const i = (y-k.top)*k.stride + x-k.left, j = (y-n.top)*n.stride + x-n.left
      const a = k.weights[i], b = n.weights[j]
      overlap += a*b
      if (overlap >= .08*rx*ry) return false
      if (!a && !b) continue
      const q = a/(a+b)
      if (x+1 < right) {
        const u = k.weights[i+1], v = n.weights[j+1]
        if (u || v) gx += u/(u+v) - q
      }
      if (y+1 < bottom) {
        const u = k.weights[i+k.stride], v = n.weights[j+n.stride]
        if (u || v) gy += u/(u+v) - q
      }
    }
  }
  gx *= rx
  gy *= ry
  return Math.abs(horizontal ? gy : gx) > .466307658155 * Math.abs(horizontal ? gx : gy)
}

function correct(k, grid, w, h, rx, ry, orientation) {
  let sx = 0, sy = 0, count = 0
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const x = Math.floor(k.cx) + dx, y = Math.floor(k.cy) + dy
      if (x < 0 || x >= w || y < 0 || y >= h || (!dx && !dy)) continue
      const n = grid[y*w + x]
      if (!dx || !dy) {
        sx += n.mx
        sy += n.my
        count++
      }
    }
  }
  k.x = clamp(count ? (k.mx + sx/count)/2 : k.mx, k.cx-.25, k.cx+.25)
  k.y = clamp(count ? (k.my + sy/count)/2 : k.my, k.cy-.25, k.cy+.25)
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const x = Math.floor(k.cx) + dx, y = Math.floor(k.cy) + dy
      if (x < 0 || x >= w || y < 0 || y >= h || (!dx && !dy)) continue
      const n = grid[y*w + x]
      let spread = 0, j = 0
      for (let v = k.top; v < k.bottom; v++) {
        const vertical = ((v+.5)/ry - k.y)*dy
        for (let u = k.left; u < k.right; u++) {
          const d = Math.max(0, ((u+.5)/rx - k.x)*dx + vertical)
          spread += k.weights[j++]*d*d
        }
      }
      // One increase per triggering directed pair, capped for stability.
      if (spread > .2*rx || (orientation && (!dx || !dy) && falseEdge(k, n, !!dx, rx, ry))) {
        k.sigma = Math.min(10, 1.1*k.sigma)
        n.sigma = Math.min(10, 1.1*n.sigma)
      }
    }
  }
}

export function adaptive({ width, height, data }, w, h, { orientation = false, passes = 24 } = {}) {
  if (![width, height, w, h, passes].every(v => Number.isSafeInteger(v) && v > 0) ||
      passes > 64 || w > width || h > height || width*height > 262144 || w*h > 16384 ||
      !(data instanceof Uint8Array || data instanceof Uint8ClampedArray) || data.length !== width*height*4)
    throw new RangeError('Expected small RGBA8 input and non-enlarging dimensions')
  const colors = readColors(data), rx = width/w, ry = height/h
  const grid = Array.from({ length: w*h }, (_, i) =>
    kernel(i%w + .5, Math.floor(i/w) + .5, width, height, rx, ry))
  const peak = new Float64Array(width*height), total = new Float64Array(width*height)
  for (let pass = 0; pass < passes; pass++) {
    peak.fill(-Infinity)
    total.fill(0)
    for (const k of grid) expectation(k, width, rx, ry, colors, peak, pass === 0)
    for (const k of grid) {
      let j = 0
      for (let y = k.top; y < k.bottom; y++) {
        for (let p = y*width + k.left; p < y*width + k.right; p++) {
          const weight = Math.exp(k.weights[j] - peak[p])
          k.weights[j++] = weight
          total[p] += weight
        }
      }
    }
    for (const k of grid) maximize(k, width, rx, ry, colors, total)
    for (const k of grid) correct(k, grid, w, h, rx, ry, orientation)
  }
  const out = new Uint8ClampedArray(4*w*h)
  grid.forEach((k, i) => writeColor(k, out, 4*i))
  return { width: w, height: h, data: out }
}

// Research probe. Run from prototype/ with Node 24.22.1:
// node scripts/adaptive-local.mjs --dev
// node scripts/adaptive-local.mjs --held-out
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { constants, setPriority } from 'node:os'
import { editorCandidates, ENGINE } from '../src/lib/core/pipeline.ts'
import { adaptive } from './adaptive-kernels.mjs'
import { labels } from './letter-probe.mjs'

const ring = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]]
const clamp = (v, min, max) => Math.max(min, Math.min(max, v))

function sourceInk(src) {
  const { width, height, data } = src
  const border = []
  for (let p = 0; p < width * height; p++) {
    const i = 4 * p, gray = data[i]
    if (gray !== data[i + 1] || gray !== data[i + 2] || data[i + 3] !== 255) return null
    const x = p % width, y = Math.floor(p / width)
    if (x === 0 || x === width - 1 || y === 0 || y === height - 1) border.push(gray)
  }
  border.sort((a, b) => a - b)
  const paper = border[border.length >> 1]
  const tone = paper >= 128 ? -1 : 1
  if (border.filter(v => Math.abs(v - paper) <= 12).length < .9 * border.length) return null
  const levels = new Uint32Array(256)
  for (let i = 0; i < data.length; i += 4) levels[Math.max(0, tone * (data[i] - paper))]++
  const foreground = levels.slice(32).reduce((a, b) => a + b, 0)
  if (foreground < .015 * width * height || foreground > .30 * width * height) return null
  let contrast = 255, mass = 0
  while ((mass += levels[contrast]) < .14 * foreground) contrast--
  if (contrast < 58 || (paper + tone * contrast >= 128) === (paper >= 128)) return null
  return { paper, tone, contrast }
}

const maskOf = (img, light) => Uint8Array.from({ length: img.width * img.height }, (_, p) => {
  const i = 4 * p
  return +((299 * img.data[i] + 587 * img.data[i + 1] + 114 * img.data[i + 2] >= 128000) === light)
})

function sampleInk(src, w, h, {paper, tone, contrast}) {
  return (x, y) => {
    const u = clamp(x * src.width / w - .5, 0, src.width - 1)
    const v = clamp(y * src.height / h - .5, 0, src.height - 1)
    const x0 = Math.floor(u), y0 = Math.floor(v), fx = u - x0, fy = v - y0
    const read = (i, j) => src.data[4 * (j * src.width + i)]
    const x1 = Math.min(x0 + 1, src.width - 1), y1 = Math.min(y0 + 1, src.height - 1)
    const top = read(x0, y0) * (1 - fx) + read(x1, y0) * fx
    const bottom = read(x0, y1) * (1 - fx) + read(x1, y1) * fx
    return clamp(tone * (top * (1 - fy) + bottom * fy - paper) / contrast, 0, 1)
  }
}

function neighbors(read, x, y) {
  return ring.filter(([dx, dy]) => read(x + dx, y + dy))
}

function simplePoint(arms) {
  // One local 8-connected ink component and one 4-connected paper component
  // incident on the center. A diagonal-only paper island cannot touch it.
  const touches = (a, b, eight) => {
    const dx = Math.abs(a[0] - b[0]), dy = Math.abs(a[1] - b[1])
    return eight ? Math.max(dx, dy) === 1 : dx + dy === 1
  }
  function components(points, eight) {
    const todo = new Set(points)
    let count = 0
    while (todo.size) {
      const first = todo.values().next().value, queue = [first]
      todo.delete(first)
      for (const p of queue) for (const q of todo) if (touches(p, q, eight)) {
        todo.delete(q)
        queue.push(q)
      }
      count += +(eight || queue.some(([x, y]) => !x || !y))
    }
    return count
  }
  return components(arms, true) === 1 && components(ring.filter(p => !arms.includes(p)), false) === 1
}

function editAt(read, sample, x, y) {
  const arms = neighbors(read, x, y)
  if (arms.length < 2 || arms.length > 4 || !simplePoint(arms)) return 0
  const center = sample(x + .5, y + .5)
  const adding = !read(x, y)
  if (adding ? center < .60 : center > .39) return 0
  // Removing a neighbor of a tip can strand it. Adding beside a tip can turn
  // it into an interior pixel or extend it via an unsupported side branch.
  if (arms.some(([dx, dy]) => neighbors(read, x + dx, y + dy).length <= (adding ? 1 : 2))) return 0

  const at = (dx, dy) => sample(x + .5 + dx, y + .5 + dy)
  for (const [i, [ax, ay]] of arms.entries()) for (const [bx, by] of arms.slice(i + 1)) {
    const angle = (ax * bx + ay * by) / Math.sqrt((ax * ax + ay * ay) * (bx * bx + by * by))
    if (angle > .01 || angle < -.80 || at(ax, ay) < .50 || at(bx, by) < .50) continue
    if (adding) {
      // Require two strong legs and a stronger ink ridge than the inner bend.
      // The ridge test also excludes wide, solid fields.
      if (at(ax * .5, ay * .5) < .52 || at(bx * .5, by * .5) < .52) continue
      if (at((ax + bx) * .60, (ay + by) * .60) > center - .15) continue
      const thick = ring.some(([dx, dy]) => dx && dy && read(x + dx, y) && read(x, y + dy) && read(x + dx, y + dy))
      if (!thick) return 1
    } else if (at((ax + bx) * .5, (ay + by) * .5) >= center + .18) {
      return -1
    }
  }
  return 0
}

// Smooth supplies the starting mask. Each isolated proposal must survive the
// topology and endpoint checks against that mask. No truth or Adaptive output
// is consulted. Adjacent simultaneous edits could invalidate those checks.
function localAdaptive(src, smooth, grid) {
  const skip = () => ({ image: smooth, edits: 0, eligible: false })
  // Native one-source-pixel factorization offers no downscale grid to protect.
  if (grid.class !== 'none' && grid.class !== 'weak' && grid.period.some(p => p > 1)) return skip()
  const { width: w, height: h } = smooth
  const ink = sourceInk(src)
  if (!ink || src.width < 3 * w || src.height < 3 * h) return skip()
  const mask = maskOf(smooth, ink.tone > 0)
  // Optional conservative variant. Leave closed contours untouched.
  if (process.argv.includes('--open-only') && topology(mask).holes) return skip()
  const read = (x, y) => x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x]
  const sample = sampleInk(src, w, h, ink)
  const proposals = new Int8Array(w * h)
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
    proposals[y * w + x] = editAt(read, sample, x, y)
  }
  let added = 0, removed = 0
  const data = smooth.data.slice()
  for (let p = 0; p < proposals.length; p++) {
    const change = proposals[p]
    if (!change || (change < 0 && process.argv.includes('--add-only'))) continue
    const x = p % w, y = Math.floor(p / w)
    if (ring.some(([dx, dy]) => proposals[(y + dy) * w + x + dx])) continue
    const gray = change > 0 ? ink.paper + ink.tone * ink.contrast : ink.paper
    data.fill(gray, 4 * p, 4 * p + 3)
    added += +(change > 0)
    removed += +(change < 0)
  }
  const edits = added + removed
  return { image: edits ? { width: w, height: h, data } : smooth, edits, added, removed, eligible: true }
}

const w = 15, h = 13

function drawing(name, paths, gaps = []) {
  const segments = paths.flatMap(path => path.slice(1).map((b, i) => [path[i], b]))
  const endpoints = paths.flatMap(path => {
    const a = path[0], b = path.at(-1)
    return a[0] === b[0] && a[1] === b[1] ? [] : [a, b]
  })
  function distance(x, y) {
    let min = Infinity
    for (const [[ax, ay], [bx, by]] of segments) {
      const dx = bx - ax, dy = by - ay
      const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0, 1)
      min = Math.min(min, (x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2)
    }
    return Math.sqrt(min)
  }
  const truth = Uint8Array.from({ length: w * h }, (_, p) => +(distance(p % w, Math.floor(p / w)) <= .51))
  return { name, truth, distance, endpoints, gaps }
}

function suite(split) {
  if (split === '--random') {
    // New multi-turn contours. Preserve intentional overlap and self-intersections.
    let state = 317
    function next(n) {
      state = (Math.imul(1664525, state) + 1013904223) >>> 0
      return Math.floor(state * n / 4294967296)
    }
    return Array.from({length: 48}, (_, i) => drawing('path-' + i,
      [[[2, 2 + next(9)], [4 + next(4), 2 + next(9)], [8 + next(3), 2 + next(9)], [12, 2 + next(9)]]]))
  }
  if (split === '--angles') {
    const shapes = []
    for (const y of [2, 4, 6, 8, 10]) for (const z of [2, 5, 8, 10])
      shapes.push(drawing('bend-' + y + '-' + z, [[[2,y],[7,6],[12,z]]]))
    return shapes
  }
  if (split === '--extra') return [
    drawing('chevron', [[[2,3],[7,9],[12,3]]]),
    drawing('arrow', [[[3,2],[10,6],[3,10]]]),
    drawing('stairs', [[[2,2],[6,2],[6,6],[10,6],[10,10]]]),
    drawing('counter', [[[3,2],[9,2],[11,5],[9,10],[3,10],[3,2]]]),
    drawing('cap', [[[3,9],[5,4],[9,4],[11,9]]]),
    drawing('open box', [[[6,2],[3,2],[3,9],[11,9],[11,2],[8,2]]], [[7,2]]),
  ]
  if (split === '--dev') return [
    drawing('elbow', [[[3, 2], [3, 8], [11, 8]]]),
    drawing('roof', [[[2, 8], [7, 4], [12, 8]]]),
    drawing('cut elbow', [[[3, 2], [3, 8], [6, 8]], [[8, 8], [11, 8]]], [[7, 8]]),
  ]
  return [
    drawing('shallow hook', [[[2, 8], [6, 7], [10, 6], [11, 3]]]),
    drawing('switchback', [[[2, 10], [5, 3], [8, 8], [12, 5]]]),
    drawing('open octagon', [[[9, 2], [11, 4], [11, 8], [9, 10], [5, 10], [3, 8], [3, 4], [5, 2], [7, 2]]], [[8, 2]]),
    drawing('closed kite', [[[7, 2], [11, 6], [7, 10], [3, 6], [7, 2]]]),
    drawing('facing hooks', [[[2, 3], [4, 7], [6, 7]], [[8, 7], [10, 7], [12, 3]]], [[7, 7]]),
    drawing('offset notch', [[[2, 3], [5, 3], [5, 5], [9, 5], [9, 8], [12, 8]]]),
  ]
}

const recipes = [
  { name: 'soft', scale: 4, phase: [.16, -.18], radius: .43, edge: .32 },
  { name: 'thin', scale: 5, phase: [-.13, .14], radius: .32, edge: .23 },
  { name: 'inverse', scale: 4, phase: [.21, .23], radius: .47, edge: .38, light: true },
  { name: 'wobble', scale: 4, phase: [-.23, .10], radius: .45, edge: .29, warp: .16 },
  { name: 'speckle', scale: 5, phase: [.12, -.25], radius: .44, edge: .34, noise: true, light: true },
  { name: 'halo', scale: 4, phase: [-.19, -.17], radius: .49, edge: .38, halo: true },
]

function render(fixture, recipe, seed, control) {
  const { scale, phase, radius, edge, warp = 0, noise, light, halo } = recipe
  const width = w * scale, height = h * scale, data = new Uint8ClampedArray(width * height * 4)
  const hash = (x, y) => (Math.imul(x + 53 * seed, 374761393) + Math.imul(y, 668265263)) >>> 0
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const u = (x + .5) / scale - .5, v = (y + .5) / scale - .5
    const d = fixture.distance(u - phase[0] + warp * Math.sin(v * 1.8 + seed),
      v - phase[1] + warp * Math.cos(u * 1.3 + seed))
    let alpha = clamp((radius + edge / 2 - d) / edge, 0, 1)
    if (halo && d > radius) alpha += .16 * clamp(1 - Math.abs(d - radius - .30) / .27, 0, 1)
    const mixed = Math.imul(hash(x, y) ^ (hash(x, y) >>> 13), 1274126177) >>> 0
    let gray = (light ? 27 : 228) + (light ? 190 : -190) * alpha
    if (noise) gray += mixed % 23 - 11 + (mixed % 51 === 0 ? (light ? 115 : -115) : 0)
    if (control === 'exact-grid') gray = fixture.truth[Math.floor(y / scale) * w + Math.floor(x / scale)] ? 38 : 228
    if (control === 'gradient') gray = 40 + 170 * x / (width - 1)
    if (control === 'flat') gray = 215
    if (control === 'isolated-noise') gray = mixed % 121 === 0 ? 35 : 225
    if (control === 'dense-texture') gray = Math.sin(u * 4) * Math.sin(v * 4) > 0 ? 40 : 220
    data.set([gray, control === 'colored' ? gray * .7 + 20 : gray, gray, 255], 4 * (y * width + x))
  }
  return { width, height, data }
}

function controls() {
  const straight = drawing('straight', [[[2, 4], [12, 4]]])
  const slant = drawing('straight diagonal', [[[2, 3], [10, 7]]])
  const step = drawing('control bend', [[[3, 3], [3, 7], [9, 7], [10, 9]]])
  return [
    ...[straight, slant].flatMap(f => recipes.map(r => ({ fixture: f, recipe: r, control: f.name, truth: true }))),
    ...['exact-grid', 'flat', 'gradient', 'colored', 'isolated-noise', 'dense-texture'].flatMap(control =>
      [recipes[0], recipes[3]].map(recipe => ({ fixture: step, recipe, control, truth: control === 'exact-grid' }))),
  ]
}

function topology(mask) {
  const ink = labels(mask, w, h)
  const paper = labels(Uint8Array.from(mask, v => 1 - v), w, h, 4)
  const outside = new Set()
  for (let p = 0; p < mask.length; p++) {
    const x = p % w, y = Math.floor(p / w)
    if (!mask[p] && (!x || x === w - 1 || !y || y === h - 1)) outside.add(paper.label[p])
  }
  return { ink, holes: paper.count - outside.size }
}

function quality(fixture, mask) {
  const truth = topology(fixture.truth), out = topology(mask)
  const byTruth = Array.from({ length: truth.ink.count }, () => new Set())
  const byOut = Array.from({ length: out.ink.count }, () => new Set())
  let pixels = 0, blocks = 0
  for (let p = 0; p < mask.length; p++) {
    pixels += +(mask[p] !== fixture.truth[p])
    if (mask[p] && p % w !== w - 1 && mask[p + 1] && mask[p + w] && mask[p + w + 1]) blocks++
    if (mask[p] && fixture.truth[p]) {
      const a = truth.ink.label[p], b = out.ink.label[p]
      byTruth[a].add(b)
      byOut[b].add(a)
    }
  }
  return { pixels, endpoints: fixture.endpoints.filter(([x, y]) => !mask[y * w + x]).length,
    gaps: fixture.gaps.filter(([x, y]) => mask[y * w + x]).length,
    lost: byTruth.filter(s => s.size === 0).length, split: byTruth.filter(s => s.size > 1).length,
    joined: byOut.filter(s => s.size > 1).length, stray: byOut.filter(s => s.size === 0).length,
    holeDelta: Math.abs(out.holes - truth.holes), blocks, inkCount: out.ink.count, holeCount: out.holes }
}

function tipChanges(before, after) {
  const hasTip = (mask, x, y) => mask[y * w + x] === 1 && neighbors((a, b) =>
    a >= 0 && b >= 0 && a < w && b < h && mask[b * w + a], x, y).length === 1
  return before.reduce((n, _, p) => n + +(hasTip(before, p % w, Math.floor(p / w)) !==
    hasTip(after, p % w, Math.floor(p / w))), 0)
}

function run(split) {
  setPriority(0, constants.priority.PRIORITY_BELOW_NORMAL)
  console.log({ split, node: process.version, engine: ENGINE, priority: 'below normal' })
  const seeds = split === '--dev' ? [2] : split === '--random' ? [997] : split === '--angles' ? [677, 929] : split === '--extra' ? [211, 359, 619] : [19, 73]
  const trials = suite(split).flatMap(fixture => recipes.map(recipe => ({ fixture, recipe, truth: true })))
  if (split === '--held-out') trials.push(...controls())
  const stats = {}, outcomes = {}, negatives = {}, bySeed = {}, changes = []
  const hash = createHash('sha256')
  for (const seed of seeds) for (const { fixture, recipe, control, truth } of trials) {
    const src = render(fixture, recipe, seed, control)
    const input = src.data.slice()
    const result = editorCandidates(src, { targetW: w, targetH: h, fit: 'stretch' })
    assert.deepEqual(result.failed, [])
    const get = id => result.candidates.find(c => c.id === id).image
    const smooth = get('smooth')
    const local = localAdaptive(src, smooth, result.analysis.grid)
    assert.deepEqual(local, localAdaptive(src, smooth, result.analysis.grid), 'repeatability')
    const images = { Nearest: get('nearest'), Faithful: get('grid'), Clean: get('clean'), Smooth: smooth, Raw: adaptive(src, w, h), Local: local.image }
    assert.deepEqual(src.data, input, 'input mutation')
    const scores = {}
    for (const [name, image] of Object.entries(images)) {
      assert.equal(image.width, w)
      assert.equal(image.height, h)
      assert(image.data.every((v, i) => i % 4 !== 3 || v === 255))
      hash.update(image.data)
      if (truth) scores[name] = quality(fixture, maskOf(image, !!recipe.light))
    }
    const tips = local.edits ? tipChanges(maskOf(smooth, !!recipe.light), maskOf(local.image, !!recipe.light)) : 0
    if (control) {
      const row = negatives[control] ??= { n: 0, eligible: 0, edited: 0, edits: 0,
        better: truth ? 0 : '-', worse: truth ? 0 : '-', pixelDelta: truth ? 0 : '-', tipsChanged: 0 }
      row.n++
      row.eligible += +local.eligible
      row.edited += +(local.edits > 0)
      row.edits += local.edits
      row.tipsChanged += tips
      if (truth) {
        const delta = scores.Local.pixels - scores.Smooth.pixels
        row.better += +(delta < 0)
        row.worse += +(delta > 0)
        row.pixelDelta += delta
      }
      if (control === 'exact-grid') {
        assert.equal(result.analysis.grid.class, 'exact')
        assert.equal(local.image, smooth)
      }
      continue
    }
    const base = scores.Smooth, next = scores.Local
    const tally = bySeed[seed] ??= { n: 0, eligible: 0, edited: 0, improved: 0, worsened: 0,
      smoothPixels: 0, localPixels: 0, tipsChanged: 0 }
    tally.n++
    tally.eligible += +local.eligible
    tally.edited += +(local.edits > 0)
    tally.improved += +(next.pixels < base.pixels)
    tally.worsened += +(next.pixels > base.pixels)
    tally.smoothPixels += base.pixels
    tally.localPixels += next.pixels
    tally.tipsChanged += tips
    assert.equal(next.inkCount, base.inkCount)
    assert.equal(next.holeCount, base.holeCount)
    if (local.edits) changes.push({ seed, shape: fixture.name, recipe: recipe.name, added: local.added,
      removed: local.removed, pixels: next.pixels - base.pixels,
      adverse: ['endpoints', 'gaps', 'lost', 'split', 'joined', 'stray', 'holeDelta', 'blocks']
        .filter(key => next[key] > base[key]).join(',') })
    for (const [name, q] of Object.entries(scores)) {
      const row = stats[name] ??= { n: 0, exact: 0, pixels: 0, endpoints: 0, gaps: 0, lost: 0,
        split: 0, joined: 0, stray: 0, holeDelta: 0, blocks: 0 }
      row.n++
      row.exact += +(q.pixels === 0)
      for (const key of Object.keys(row).slice(2)) row[key] += q[key]
      if (name === 'Local') continue
      const pair = outcomes[name] ??= { better: 0, tied: 0, worse: 0, gainedPixels: 0, lostPixels: 0 }
      const delta = q.pixels - next.pixels
      pair[delta > 0 ? 'better' : delta < 0 ? 'worse' : 'tied']++
      pair.gainedPixels += Math.max(0, delta)
      pair.lostPixels += Math.max(0, -delta)
    }
  }
  console.log('Shape scores (error counts except n and exact)')
  console.table(stats)
  console.log('Local paired pixel-error changes against each comparator')
  console.table(outcomes)
  console.log('Local coverage and pixel errors by seed')
  console.table(bySeed)
  console.log('Every Local edit on the shape set (pixels = Local minus Smooth errors)')
  console.table(changes)
  if (Object.keys(negatives).length) {
    console.log('Negative controls against Smooth (pixelDelta = Local minus Smooth errors)')
    console.table(negatives)
  }
  console.log(`SHA-256 of all RGBA outputs in trial order ${hash.digest('hex')}`)
}

const split = process.argv[2] ?? '--held-out'
assert(['--dev', '--held-out', '--extra', '--angles', '--random'].includes(split), 'Use --dev, --held-out, --angles, --random or --extra')
run(split)

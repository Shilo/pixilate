// Adversarial held-out challenge for the targeted Clean/Smooth/paired-eye changes in
// the working tree against 887e3e3. Runs the real engines (baseline read from git history, no
// checkout), one Node 24 process, low priority.
// Synthetic scenes only: OBSERVED, local-only, not rights-cleared.
// Run from prototype/: node scripts/style-challenge.mjs
import { previous as base } from './historical-engine.mjs'
import { convert as head, editorCandidates as headEditor, ENGINE } from '../src/lib/core/pipeline.ts'
import { degrade } from '../test/synth.js'
import { radio, CLEAR, SKY } from '../test/radio.ts'

const rows = []
const dotTotals = { recovered: 0, lost: 0, invented: 0, missed: 0, baseInvented: 0 }
const openingTally = { better: 0, worse: 0, same: 0 }

// ---------- A. paired dots on a smooth, gridless surface (raster route) ----------
// New targets, tones, rows, spacings and phases; never the committed 20x16 scene.
function scene(seed, xs, { W = 24, H = 18, row = 8, tone = 185, specks = false, dy = 0, ys = null } = {}) {
  const width = W * 10 + seed % 11, height = H * 10 + seed % 13
  const data = new Uint8ClampedArray(width * height * 4)
  let state = seed
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    const u = (x + 0.5) * W / width, v = (y + 0.5) * H / height
    let contrast = 0
    for (const [n, cx] of xs.entries()) {
      const dx = Math.abs(u - cx - 0.5 - (seed % 3 - 1) * 0.02), dyy = Math.abs(v - (ys ? ys[n] : row + dy) - 0.5)
      const edge = Math.max(dx, dyy)
      contrast = Math.max(contrast, specks ? (edge < 0.075 ? 150 : 0) : 62 * Math.max(0, Math.min(1, (0.30 - edge) / 0.11)))
    }
    const t = tone + 0.5 * u - 0.7 * v - contrast
    data.set([t + (state >>> 29) - 3.5, t - 9 + ((state >>> 24) & 7) - 3.5, t - 18 + ((state >>> 19) & 7) - 3.5, 255], (y * width + x) * 4)
  }
  return { width, height, data }
}
const dark = (image) => Array.from({ length: image.width * image.height }, (_, p) => p).filter(p => image.data[p * 4] < 155)
const dotCases = [
  ['gap2-24x18', [10, 12], { W: 24, H: 18, row: 8 }],
  ['gap3-24x18', [9, 12], { W: 24, H: 18, row: 6 }],
  ['gap4-28x14', [8, 12], { W: 28, H: 14, row: 5 }],
  ['gap6-28x14', [6, 12], { W: 28, H: 14, row: 9 }],
  ['gap2-18x12-dark', [7, 9], { W: 18, H: 12, row: 5, tone: 140 }],
  ['gap5-24x18-low', [8, 13], { W: 24, H: 18, row: 11, tone: 225 }],
  ['gap7-24x18', [6, 14], { W: 24, H: 18, row: 8 }],
  ['gap3-vertical-offset', [9, 12], { W: 24, H: 18, row: 7, dy: 1 }],
  ['vertical-pair', [10, 10], { W: 24, H: 18, row: 6, ys: [6, 9] }],
]
for (const [name, xs, opts] of dotCases) {
  const expected = opts.ys ? opts.ys.map((y, i) => y * opts.W + xs[i]) : xs.map(x => (opts.row + (opts.dy ?? 0)) * opts.W + x)
  let recovered = 0, lost = 0, invented = 0, baseInvented = 0, missed = 0
  for (const seed of [211, 307, 419, 523]) {
    const img = scene(seed, xs, opts)
    const o = { targetW: opts.W, targetH: opts.H, cleanup: false, route: 'raster', fit: 'stretch' }
    const a = dark(base.convert(img, o).image), b = dark(head(img, o).image)
    for (const p of expected) {
      if (b.includes(p) && !a.includes(p)) recovered++
      if (a.includes(p) && !b.includes(p)) lost++
      if (!b.includes(p)) missed++
    }
    for (const p of b) if (!expected.includes(p) && !a.includes(p)) invented++
    for (const p of a) if (!expected.includes(p) && !b.includes(p)) baseInvented++
  }
  const verdict = lost ? 'WORSE' : invented || baseInvented ? 'over-dark' : recovered ? 'recovers' : 'no change'
  dotTotals.recovered += recovered; dotTotals.lost += lost; dotTotals.invented += invented
  dotTotals.baseInvented += baseInvented; dotTotals.missed += missed
  rows.push({ section: 'dots', case: name, detail: `recovered ${recovered} lost ${lost} missed ${missed} invented ${invented} base-invented ${baseInvented} ${verdict}` })
}
for (const [name, xs, opts] of [
  ['single', [10], {}],
  ['triple', [7, 10, 13], {}],
  ['speck-pair', [9, 12], { specks: true }],
  ['texture-run', [6, 8, 10, 12], { W: 28, H: 14 }],
]) {
  let invented = 0, baseInvented = 0, where = []
  for (const seed of [211, 307, 419, 523]) {
    const img = scene(seed, xs, { W: 24, H: 18, row: 8, ...opts })
    const o = { targetW: opts.W ?? 24, targetH: opts.H ?? 18, cleanup: false, route: 'raster', fit: 'stretch' }
    const a = dark(base.convert(img, o).image), b = dark(head(img, o).image)
    invented += b.length; baseInvented += a.length
    if (b.length) where.push(`s${seed}:${b.map(p => `${p % o.targetW},${p / o.targetW | 0}`).join(' ')}`)
  }
  rows.push({ section: 'dots-control', case: name, detail: `HEAD dark cells ${invented} (${where.join('; ') || 'none'}), base ${baseInvented}` })
}

// ---------- B. transparent openings (Clean, grid route) ----------
const alpha = (im, x, y) => im.data[(y * im.width + x) * 4 + 3]
function opening(name, holes, tweak, { W = 13, H = 10, expect = 'open', size = 39, bg = CLEAR, setup = null } = {}) {
  const img = radio(size, Math.round(size * H / W), bg, 0, 2, false)
  if (setup) setup(img)
  for (const [x, y, w, h] of holes) for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) img.data.fill(0, (j * img.width + i) * 4, (j * img.width + i) * 4 + 4)
  if (tweak) tweak(img)
  // Expected alpha from source coverage: binary alpha means a cell is opaque at >= 50% coverage.
  const expected = new Map()
  for (const [x, y, w, h] of holes) {
    for (let ty = 0; ty < H; ty++) for (let tx = 0; tx < W; tx++) {
      const sx0 = tx * img.width / W, sx1 = (tx + 1) * img.width / W, sy0 = ty * img.height / H, sy1 = (ty + 1) * img.height / H
      const ox = Math.max(0, Math.min(sx1, x + w) - Math.max(sx0, x)), oy = Math.max(0, Math.min(sy1, y + h) - Math.max(sy0, y))
      if (ox > 0 && oy > 0) {
        const open = ox * oy / ((sx1 - sx0) * (sy1 - sy0)) >= 0.5
        expected.set(ty * W + tx, expect === 'open' ? (open ? 0 : 255) : 255)
      }
    }
  }
  const hits = { base: 0, head: 0 }
  for (const [engine, fn] of [['base', base.convert], ['head', head]]) {
    const out = fn(img, { targetW: W, targetH: H, fit: 'stretch', route: 'grid', cleanup: true }).image
    for (const [p, want] of expected) if (alpha(out, p % W, p / W | 0) === want) hits[engine]++
  }
  const verdict = hits.head < hits.base ? 'WORSE' : hits.head > hits.base ? 'better' : 'same'
  openingTally[verdict === 'same' ? 'same' : verdict]++
  rows.push({ section: 'opening', case: name, detail: `base ${hits.base}/${expected.size} head ${hits.head}/${expected.size} ${verdict}` })
}
const clearAt = (x, y, c) => (img) => img.data.set(c, (y * img.width + x) * 4)
opening('hole-3x3-new', [[9, 15, 3, 3]], null)
opening('hole-3x3-committed-pos', [[6, 15, 3, 3]], null)
opening('hole-3x3-pos-6-18', [[6, 18, 3, 3]], null)
opening('hole-3x3-pos-3-9', [[3, 9, 3, 3]], null)
opening('hole-3x3-body', [[6, 12, 3, 3]], null)
opening('hole-3x6', [[9, 12, 3, 6]], null)
opening('hole-6x3', [[6, 15, 6, 3]], null)
opening('hole-6x6', [[6, 15, 6, 6]], null)
opening('hole-3x3-sky-bg', [[9, 15, 3, 3]], null, { bg: SKY })
opening('hole-3x3-fractional', [[9, 15, 3, 3]], null, { size: 40 })
opening('hole-3x3-noise-inside', [[9, 15, 3, 3]], clearAt(10, 16, [30, 48, 67, 255]), { expect: 'closed' })
opening('hole-3x3-broken-rim', [[9, 15, 3, 3]], clearAt(8, 15, [0, 0, 0, 0]), { expect: 'closed' })
opening('hole-3x3-mixed-rim', [[9, 15, 3, 3]], clearAt(9, 14, [216, 128, 54, 255]), { expect: 'closed' })

// The committed handle repaints its clearance in one ink; reproduce that geometry at new positions.
const inkClearance = (img) => { for (let y = 12; y < 21; y++) for (let x = 3; x < 12; x++) img.data.set([30, 48, 67, 255], (y * img.width + x) * 4) }
opening('ink-cleared-3x3-pos-9-15', [[9, 15, 3, 3]], null, { setup: inkClearance })
opening('ink-cleared-3x3-committed', [[6, 15, 3, 3]], null, { setup: inkClearance })
opening('ink-cleared-3x3-pos-5-15', [[5, 15, 3, 3]], null, { setup: inkClearance })
opening('ink-cleared-3x3-pos-6-18', [[6, 18, 3, 3]], null, { setup: inkClearance })
opening('ink-cleared-3x3-noise', [[9, 15, 3, 3]], clearAt(10, 16, [30, 48, 67, 255]), { setup: inkClearance, expect: 'closed' })
opening('ink-cleared-committed-noise', [[6, 15, 3, 3]], clearAt(7, 16, [30, 48, 67, 255]), { setup: inkClearance, expect: 'closed' })
opening('ink-cleared-committed-rim', [[6, 15, 3, 3]], clearAt(5, 15, [0, 0, 0, 0]), { setup: inkClearance, expect: 'closed' })
opening('ink-cleared-committed-mixed', [[6, 15, 3, 3]], clearAt(7, 14, [216, 128, 54, 255]), { setup: inkClearance, expect: 'closed' })
opening('ink-cleared-3x3-broken-rim', [[9, 15, 3, 3]], clearAt(8, 15, [0, 0, 0, 0]), { setup: inkClearance, expect: 'closed' })
opening('ink-cleared-3x3-mixed-rim', [[9, 15, 3, 3]], clearAt(9, 14, [216, 128, 54, 255]), { setup: inkClearance, expect: 'closed' })

// ---------- C. letter corners and stems beside counters ----------
const W = 32, data = new Uint8ClampedArray(W * W * 4), sprite = { width: W, height: W, data }
const rect = (x, y, w, h, rgb) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) data.set([...rgb, 255], (W * j + i) * 4) }
const INK = [32, 30, 44], PAPER = [238, 238, 234]
rect(0, 0, W, W, [176, 198, 228])
rect(3, 2, 16, 13, PAPER)
rect(6, 5, 9, 1, INK) // nameplate rule
rect(19, 2, 10, 13, [56, 58, 72])
rect(21, 6, 6, 1, [250, 238, 140])
rect(2, 17, 29, 13, [244, 242, 236])
// lowercase e, g, a, S, G, B, 9, n in a 3x5 cell, new to this harness.
const glyphs = ['111101111100111', '111101111001111', '111001111101111', '111100111001111',
  '111100101001111', '110101110101110', '111101111001001', '110101101101101']
glyphs.forEach((bits, i) => {
  for (let y = 0; y < 5; y++) for (let x = 0; x < 3; x++) if (bits[y * 3 + x] === '1') rect(4 + 3.4 * i + x | 0, 20 + y, 1, 1, INK)
})
const isInk = (px, p) => px[p * 4] < 100
const presets = ['gpt-image-like', 'jpeg-heavy', 'nonint-nn', 'smooth-noisy-bilinear', 'mixel-detail']
let recovered = 0, lost = 0, shifted = 0
const lostAt = []
for (const seed of [211, 307, 419, 523]) for (const preset of presets) {
  const { img } = degrade(sprite, preset, seed)
  const render = (fn) => fn(img, { targetW: W, targetH: W }).candidates.find(c => c.id === 'clean').image
  const before = render(base.editorCandidates), after = render(headEditor)
  let shift = 0, best = Infinity
  // Estimate a single translation on the old output, then hold it fixed for both.
  // Include vertical drift. --horizontal reproduces the original probe.
  const offsets = process.argv.includes('--horizontal') ? [0, -1, 1] : [0, -1, 1, -W, W, -W-1, -W+1, W-1, W+1]
  for (const dx of offsets) {
    let errors = 0
    for (let y = 20; y <= 24; y++) for (let x = 4; x <= 26; x++) if (isInk(data, y * W + x) !== isInk(before.data, y * W + x + dx)) errors++
    if (errors < best) { best = errors; shift = dx }
  }
  if (shift) shifted++
  for (let y = 17; y <= 27; y++) for (let x = 2; x <= 30; x++) {
    const p = y * W + x
    if (isInk(before.data, p) === isInk(after.data, p)) continue
    if (isInk(after.data, p) === isInk(data, p - shift)) recovered++
    else { lost++; lostAt.push(`${preset}/${seed}@${x},${y} head=${isInk(after.data, p) ? 'ink' : 'empty'} truth=${isInk(data, p - shift) ? 'ink' : 'empty'}`) }
  }
}
rows.push({ section: 'letters', case: 'new glyph band', detail: `${presets.length * 4} cases, shift ${shifted}, HEAD recovered ${recovered}, HEAD lost ${lost}${lostAt.length ? ' :: ' + lostAt.slice(0, 6).join(' | ') : ''}` })


for (const r of rows) console.log(`${r.section.padEnd(12)} ${r.case.padEnd(22)} ${r.detail}`)
console.log({ head: ENGINE.version, base: base.ENGINE.version, dotTotals, openingTally, letters: { recovered, lost } })

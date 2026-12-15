// Multi-engine style judge (research harness; not a gate).
//
// Scores every editor style an engine returns (Original, Nearest, Faithful/grid, Clean, Smooth and any
// extra id such as `outline`) on one deterministic corpus, and compares engine versions
// side by side (per-case wins/ties/losses), with contact sheets of the worst losses.
//
// Usage (run from prototype/):
//   node scripts/style-judge.mjs --engine current=. --engine old=git:887e3e3 [--engine cand=PATH]
//        [--suite all|gt|raster] [--seeds N] [--seed-base N] [--holdout] [--jobs 8] [--out DIR] [--quick]
//        [--reference NAME] [--no-sheets] [--max-cases N]
//
//   --engine NAME=SPEC   SPEC is a path to another checkout's prototype/ directory (or its repo root)
//                        or `git:REV` (that revision's core modules via `git show`). Repeatable.
//   --reference NAME     engine the wins/ties/losses compare against (default: `old`, else the first).
//   --suite              all (default) = ground truth + raster; gt; raster.
//   --seeds N            tuning seeds (default 12) or holdout seeds (default 8) with --holdout.
//   --seed-base N        first seed (default 101, or 9001 with --holdout); another base gives unseen cases.
//   --jobs N             worker processes (capped at 8, run at below-normal priority).
//   --out DIR            default <repo>/.local/style-judge/ (gitignored).
//   --quick              small smoke corpus (3 seeds, few configs, fewer raster images/sizes).
//
// Corpus. Ground truth (gt): true low-res sprites (procedural fixtures plus seeded sprites authored
// here: lettering, thin lines with deliberate gaps, curves, dots/eyes, multicolour bands, shapes) are
// degraded with synth.js (integer and non-integer upscales 2x-12x, sub-cell phase shift, blur, JPEG
// block noise, colour noise, palette drift, soft alpha edges, mixels, drift) and converted back to the
// known target. Local-only GT sprites come from the gitignored `.local/fixtures/showcase` crops when
// present. Raster (no ground truth): every PNG under `$PIXILATE_LOCAL/style-study`, the showcase
// folder and app/public/samples, at 16/24/32/48/64 px (proportional). A `native` GT config keeps the
// input at its target size so Original (the unchanged source) is a real target-sized style.
// Local-only material is never copied or named in tracked files; set PIXILATE_LOCAL to its root.
//
// Outputs: results.json (aggregates), cases.jsonl (one compact row per case), summary.md and
// sheets/*.png (side-by-side, nearest-enlarged grids of the worst losses and a random sample) under
// --out. Deterministic seeds, no Math.random, at most 8 low-priority workers.
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, createWriteStream } from 'node:fs'
import { spawn } from 'node:child_process'
import { execFileSync } from 'node:child_process'
import { registerHooks } from 'node:module'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { basename, dirname, extname, join, relative, resolve } from 'node:path'
import { constants, setPriority } from 'node:os'
import { createHash } from 'node:crypto'

import { degrade, PRESETS, mulberry32 } from '../test/synth.js'
import { CANVAS_OPTS, normalizeGT, proceduralSprites, readPng, showcaseSprites, localSprites, writePng } from '../test/fixtures.js'
import { scoreCase, q3, indexImage, q4, shiftImg } from '../test/metrics.js'
import { components, TAU_DUP } from '../src/lib/core/orphans.ts'
import { srgbToOklab, toeL } from '../src/lib/core/color.ts'

setPriority(0, constants.priority.PRIORITY_BELOW_NORMAL)

const SCRIPT = fileURLToPath(import.meta.url)
const REPO_ROOT = fileURLToPath(new URL('../../', import.meta.url)) // <repo>/  (script lives in prototype/scripts/)
const CORE = 'src/lib/core/pipeline.ts'

const arg = (name, dflt = null) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : dflt }
const flag = (name) => process.argv.includes(`--${name}`)
const env = (name, dflt) => process.env[name] ?? dflt
const LOCAL = env('PIXILATE_LOCAL', REPO_ROOT + '.local/')
const OUT = resolve(arg('out', join(LOCAL, 'style-judge')))
const STYLE_DIR = resolve(arg('style-dir', join(LOCAL, 'style-study')))
const SHOWCASE_DIR = resolve(arg('showcase-dir', join(LOCAL, 'fixtures/showcase')))
const SAMPLES_DIR = resolve(arg('samples-dir', REPO_ROOT + 'app/public/samples/'))
const JOBS = Math.max(1, Math.min(8, Number(arg('jobs', 8)) | 0))
const SUITE = arg('suite', 'all')
const HOLDOUT = flag('holdout')
const QUICK = flag('quick')
const SEEDS = Math.max(1, Number(arg('seeds', QUICK ? 3 : HOLDOUT ? 8 : 12)) | 0)
const MAX_CASES = arg('max-cases', null) == null ? Infinity : Number(arg('max-cases'))
const NO_SHEETS = flag('no-sheets')
const WORKER_JOB = arg('worker', null) // internal: path to a worker job JSON

// Tuning and holdout seeds never overlap.
const SEED_BASE = Math.max(1, Number(arg('seed-base', HOLDOUT ? 9001 : 101)) | 0)
const seedList = () => Array.from({ length: SEEDS }, (_, k) => SEED_BASE + k)

const SUITES = SUITE === 'all' ? ['gt', 'raster'] : [SUITE]
if (!SUITES.every((s) => s === 'gt' || s === 'raster')) {
  console.error(`--suite must be all, gt or raster (got ${SUITE})`)
  process.exit(2)
}

const r5 = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 1e5) / 1e5 : null)
const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null)
const slug = (s) => s.replace(/[^a-z0-9._-]+/gi, '_').slice(0, 140)
const hashNum = (s) => parseInt(createHash('sha256').update(s).digest('hex').slice(0, 6), 16)
// Per-call runtime is CPU time (user+system) of the worker process: wall clock on a shared machine
// also counts stalls caused by other work, which made the same case read 0.2 s or 120 s.
const cpu = () => { const u = process.cpuUsage(); return (u.user + u.system) / 1000 }
const cpuMs = (since) => cpu() - since

// ---------------------------------------------------------------------------------------------
// Engines
// ---------------------------------------------------------------------------------------------

function resolveRoot(spec) {
  const p = resolve(process.cwd(), spec)
  for (const c of [p, join(p, 'prototype')]) if (existsSync(join(c, CORE))) return c
  throw new Error(`no ${CORE} under ${p} (pass the prototype/ directory of the checkout, or its repo root)`)
}

function gitRoot(root) {
  try { return execFileSync('git', ['-C', root, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() } catch { return null }
}

/** Load a git revision's core modules through a loader hook (same idea as historical-engine.mjs). */
async function loadGitEngine(rev) {
  const suffix = `?git=${rev}`
  const hook = registerHooks({
    resolve(spec, ctx, next) {
      // resolved without touching the disk: that revision's modules may no longer exist here
      const url = ctx.parentURL?.endsWith(suffix) && spec.startsWith('.') ? new URL(spec, ctx.parentURL) : null
      return url?.pathname.includes('/core/') ? { url: url.href + suffix, shortCircuit: true } : next(spec, ctx)
    },
    load(url, ctx, next) {
      if (!url.endsWith(suffix)) return next(url, ctx)
      const rel = decodeURIComponent(new URL(url).pathname).split('/core/')[1]
      if (!rel) throw new Error(`unexpected core module ${url}`)
      const source = execFileSync('git', ['show', `${rev}:prototype/src/lib/core/${rel}`], { cwd: REPO_ROOT + 'prototype', encoding: 'utf8', maxBuffer: 64 << 20 })
      return { format: 'module-typescript', source, shortCircuit: true }
    },
  })
  try { return await import(pathToFileURL(join(REPO_ROOT, 'prototype', CORE)).href + suffix) } finally { hook.deregister() }
}

/** Parse `NAME=SPEC` pairs; returns [{name, spec, git?, root?}]. */
function parseEngines() {
  const list = []
  for (let i = 0; i < process.argv.length; i++) {
    if (process.argv[i] !== '--engine') continue
    const raw = process.argv[++i]
    if (!raw) throw new Error('--engine needs NAME=SPEC')
    const eq = raw.indexOf('=')
    const name = eq > 0 ? raw.slice(0, eq) : raw.replace(/^git:/, '')
    const spec = eq > 0 ? raw.slice(eq + 1) : raw
    if (!/^[a-z0-9_-]+$/i.test(name)) throw new Error(`engine name must be alphanumeric: ${name}`)
    list.push(spec.startsWith('git:') ? { name, spec, git: spec.slice(4) } : { name, spec, root: resolveRoot(spec) })
  }
  if (!list.length) throw new Error('no --engine given (e.g. --engine current=. --engine old=git:887e3e3)')
  if (new Set(list.map((e) => e.name)).size !== list.length) throw new Error('engine names must be unique')
  return list
}

async function loadEngines(defs) {
  const out = []
  for (const d of defs) {
    const base = { name: d.name, spec: d.spec, git: d.git ?? null, root: d.root ?? null }
    try {
      const api = d.git ? await loadGitEngine(d.git) : await import(pathToFileURL(join(d.root, CORE)).href)
      if (typeof api.editorCandidates !== 'function') throw new Error('engine has no editorCandidates export')
      out.push({ ...base, api, version: api.ENGINE?.version ?? null, constants: api.ENGINE?.constants ?? null,
        rev: d.git ?? (d.root ? gitRoot(d.root) : null) })
    } catch (e) {
      out.push({ ...base, error: String(e?.message ?? e) })
    }
  }
  return out
}

// ---------------------------------------------------------------------------------------------
// Extra procedural GT sprites (project-authored, seeded; same convention as test/fixtures.js)
// ---------------------------------------------------------------------------------------------

const FONT = {
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
}

function canvas(w, h) { return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) } }
function put(img, x, y, c) {
  if (x < 0 || y < 0 || x >= img.width || y >= img.height) return
  const o = (y * img.width + x) * 4
  img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = 255
}
const pick = (r) => [40 + Math.floor(r() * 180), 40 + Math.floor(r() * 180), 40 + Math.floor(r() * 180)]
const shade = (c, f) => c.map((v) => Math.max(0, Math.min(255, Math.round(v * f))))

/** 5x7 lettering with one deliberate 1-px gap in a stroke (a break a converter must not close). */
function letters(seed) {
  const r = mulberry32(seed * 2654435761 + 17)
  const words = ['PIXEL', 'ART', 'GAME', 'PIXL', 'RAT', 'MIX', 'EXIT', 'RAGE']
  const word = words[Math.floor(r() * words.length)]
  const ink = pick(r), accent = shade(ink, 0.55), gapInk = [20, 18, 28]
  const w = word.length * 6 - 1, h = 7, img = canvas(w, h)
  let gapAt = null
  for (let i = 0; i < word.length; i++) {
    const rows = FONT[word[i]]
    for (let y = 0; y < 7; y++) for (let x = 0; x < 5; x++) {
      if (rows[y][x] !== '1') continue
      put(img, i * 6 + x, y, y === 6 ? accent : ink)
      // A deliberate gap: drop one interior stroke pixel of a random letter.
      if (gapAt === null && y > 0 && y < 6 && x > 0 && x < 4 && r() < 0.06) gapAt = [i * 6 + x, y]
    }
  }
  if (gapAt) { const [gx, gy] = gapAt; img.data[(gy * w + gx) * 4 + 3] = 0 }
  return normalizeGT(img)
}

/** 1-px rules, diagonals and posts, each with a 1-px gap and visible endpoints, on transparency. */
function lines(seed) {
  const r = mulberry32(seed * 40503 + 7)
  const w = 40, h = 24, img = canvas(w, h), a = pick(r), b = shade(a, 1.5)
  const rule = (y) => { const gap = 4 + Math.floor(r() * (w - 9)); for (let x = 2; x < w - 2; x++) if (x !== gap) put(img, x, y, a) }
  rule(3 + Math.floor(r() * 3)); rule(17 + Math.floor(r() * 4))
  for (const x of [4 + Math.floor(r() * 4), 33 + Math.floor(r() * 3)]) {
    const gap = 4 + Math.floor(r() * (h - 9))
    for (let y = 2; y < h - 2; y++) if (y !== gap) put(img, x, y, b)
  }
  const dx = 3 + Math.floor(r() * 3), dy = h - 6, len = 6 + Math.floor(r() * 5), g = 2 + Math.floor(r() * 3)
  for (let i = 0; i < len; i++) if (i !== g) put(img, dx + i, dy - i, a)
  for (const [x, y] of [[6, 9], [7, 9], [30, 12]]) put(img, x, y, b) // 2-px cluster + a stray dot
  return normalizeGT(img)
}

/** 1-px circles, an open arc and an ellipse (shapes and curves), on transparency. */
function curves(seed) {
  const r = mulberry32(seed * 2246822519 + 3)
  const w = 36, h = 36, img = canvas(w, h), a = pick(r), b = shade(a, 0.6), c = [250, 245, 220]
  const ring = (cx, cy, rad, col, skip) => {
    let last = null
    for (let y = -rad; y <= rad; y++) for (let x = -rad; x <= rad; x++) {
      const d = Math.sqrt(x * x + y * y) - rad
      if (Math.abs(d) > 0.5) continue
      const ang = Math.atan2(y, x)
      if (skip && ang > skip[0] && ang < skip[1]) continue
      if (last && last[0] !== x && last[1] !== y) { /* keep 8-connected */ }
      last = [x, y]
      put(img, cx + x, cy + y, col)
    }
  }
  ring(11, 13, 7 + Math.floor(r() * 2), a, [0.2, 1.9])
  ring(25, 22, 5 + Math.floor(r() * 2), b, null)
  for (let i = 0; i < 46; i++) {
    const t = (i / 46) * Math.PI * 2, x = Math.round(24 + 8 * Math.cos(t)), y = Math.round(9 + 4 * Math.sin(t))
    put(img, x, y, a)
  }
  put(img, 11, 13, c)
  return normalizeGT(img)
}

/** Sparse single pixels and 2-px clusters (dots/eyes) in five colours, on transparency. */
function dots(seed) {
  const r = mulberry32(seed * 374761393 + 11)
  const w = 32, h = 32, img = canvas(w, h), cols = [pick(r), pick(r), pick(r), [250, 250, 250], [255, 220, 90]]
  for (let i = 0; i < 18; i++) {
    const x = 1 + Math.floor(r() * (w - 3)), y = 1 + Math.floor(r() * (h - 3)), c = cols[i % cols.length]
    put(img, x, y, c)
    if (i % 4 === 0) put(img, x + 1, y, c) // 2-px cluster
    if (i % 7 === 0) put(img, x, y + 1, shade(c, 0.7)) // vertical pair
  }
  // An eye: a bright 1-px pupil inside a 3x3 dark block, so the dot has neighbours.
  const ex = 6 + Math.floor(r() * 18), ey = 6 + Math.floor(r() * 18), dark = [24, 22, 30]
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) put(img, ex + dx, ey + dy, dark)
  put(img, ex, ey, [255, 255, 255])
  return normalizeGT(img)
}

/** Opaque multicolour sprite: 7-10 colour bands, a checker dither band and a 1-px dark border. */
function bands(seed) {
  const r = mulberry32(seed * 1103515245 + 5)
  const w = 24, h = 24, img = canvas(w, h)
  const base = pick(r), k = 7 + Math.floor(r() * 4), cols = Array.from({ length: k }, (_, i) => shade(base, 0.45 + (1.3 * i) / (k - 1)))
  const dark = [16, 14, 22]
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const band = Math.floor((y - 1) / ((h - 2) / k))
    put(img, x, y, y > 15 && y < 21 ? ((x + y) & 1 ? cols[band % k] : cols[(band + 2) % k]) : cols[band % k])
  }
  for (let x = 0; x < w; x++) { put(img, x, 0, dark); put(img, x, h - 1, dark) }
  for (let y = 0; y < h; y++) { put(img, 0, y, dark); put(img, w - 1, y, dark) }
  for (const [x, y] of [[5, 4], [18, 9], [9, 19]]) put(img, x, y, [252, 252, 240])
  return normalizeGT(img)
}

/** Opaque flat shapes with 1-px outlines and a 4-colour palette. */
function shapes(seed) {
  const r = mulberry32(seed * 69069 + 23)
  const w = 30, h = 22, img = canvas(w, h)
  const a = pick(r), b = pick(r), bg = shade(a, 0.3), ink = [18, 18, 24]
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) put(img, x, y, bg)
  const fill = (pred, col) => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (pred(x, y)) {
      const edge = !pred(x - 1, y) || !pred(x + 1, y) || !pred(x, y - 1) || !pred(x, y + 1)
      put(img, x, y, edge ? ink : col)
    }
  }
  const cx = 8 + Math.floor(r() * 5), cy = 9 + Math.floor(r() * 4), rad = 4 + Math.floor(r() * 3)
  fill((x, y) => (x - cx) ** 2 + (y - cy) ** 2 <= rad * rad, a)
  const x0 = 16 + Math.floor(r() * 4), y0 = 4 + Math.floor(r() * 4), x1 = x0 + 8 + Math.floor(r() * 3), y1 = y0 + 7 + Math.floor(r() * 3)
  fill((x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1, b)
  fill((x, y) => y >= 15 && Math.abs(x - 20) <= (21 - y), shade(b, 1.3))
  return normalizeGT(img)
}

const EXTRA_SPRITES = [
  ['gen-letters', letters, 'lettering'],
  ['gen-lines', lines, 'thin-lines'],
  ['gen-curves', curves, 'curves'],
  ['gen-dots', dots, 'dots-eyes'],
  ['gen-bands', bands, 'multicolour'],
  ['gen-shapes', shapes, 'shapes'],
]

// ---------------------------------------------------------------------------------------------
// Degradation configs (one row per case; windows per sprite/seed keep totals bounded)
// ---------------------------------------------------------------------------------------------

const CONFIGS = [
  // Native-size input (no upscale): the source is already at the target size but degraded, so Original
  // is a real target-sized style and the case checks de-noising rather than resampling.
  { id: 'native', cell: 1, params: { ...PRESETS['gpt-image-like'], cellSize: 1, supersample: 1, internalScale: 1, aniso: 0, phaseX: 0, phaseY: 0, driftAmp: 0, maxLocalScaleVar: 0, rotationDeg: 0, mixelRegions: 0, edgeBlurSigma: 0.3, noiseSigma: 0.7, paletteDrift: 1.5, cellJitter: 1, cellGradient: 2, textureAmp: 2, bgMode: 'keep-alpha' } },
  { id: 'nn2', cell: 2, params: { ...PRESETS['clean-nn-integer'], cellSize: 2 } },
  { id: 'nn3', cell: 3, params: { ...PRESETS['clean-nn-integer'], cellSize: 3 } },
  { id: 'nn4', cell: 4, params: { ...PRESETS['clean-nn-integer'], cellSize: 4 } },
  { id: 'nn6', cell: 6, params: { ...PRESETS['clean-nn-integer'], cellSize: 6 } },
  { id: 'nn8', cell: 8, params: { ...PRESETS['clean-nn-integer'], cellSize: 8 } },
  { id: 'nn12', cell: 12, params: { ...PRESETS['clean-nn-integer'], cellSize: 12 } },
  { id: 'nonint237', cell: 2.37, params: { ...PRESETS['nonint-nn'], cellSize: 2.37 } },
  { id: 'nonint35', cell: 3.5, params: { ...PRESETS['nonint-nn'], cellSize: 3.5 } },
  { id: 'nonint56', cell: 5.6, params: { ...PRESETS['nonint-nn'], cellSize: 5.6 } },
  { id: 'phase', cell: 4, params: { ...PRESETS['clean-nn-integer'], cellSize: 4, supersample: 4, phaseX: 0.37, phaseY: -0.42 } },
  { id: 'blur-light', cell: 8, params: { ...PRESETS['gpt-image-like'], cellSize: 8, edgeBlurSigma: 0.55 } },
  { id: 'blur-heavy', cell: 6, params: { ...PRESETS['gpt-image-like'], cellSize: 6, edgeBlurSigma: 1.1, noiseSigma: 0.8 } },
  { id: 'jpeg-heavy', cell: 6, params: { ...PRESETS['jpeg-heavy'], cellSize: 6 } },
  { id: 'colour-noise', cell: 8, params: { ...PRESETS['clean-nn-integer'], cellSize: 8, paletteDrift: 3, noiseSigma: 1.4, cellJitter: 3, textureAmp: 3 } },
  { id: 'drift', cell: 6, params: { ...PRESETS['drift-heavy'], cellSize: 6 } },
  { id: 'mixel-detail', cell: 6, params: { ...PRESETS['mixel-detail'], cellSize: 6 } },
  { id: 'soft-alpha', cell: 6, need: 'transparent', params: { ...PRESETS['soft-alpha'], cellSize: 6 } },
  { id: 'soft-erode', cell: 6, need: 'transparent', params: { ...PRESETS['soft-alpha-erode'], cellSize: 6 } },
  { id: 'bilinear8', cell: 8, params: { ...PRESETS['bilinear-x8'] } },
  { id: 'smooth-noisy', cell: 8.3, params: { ...PRESETS['smooth-noisy-bilinear'] } },
  { id: 'gpt-scene', cell: 8, need: 'opaque', params: { ...PRESETS['gpt-image-like'], cellSize: 8 } },
  { id: 'gpt-alpha', cell: 8, need: 'transparent', params: { ...PRESETS['gpt-image-like'], cellSize: 8, bgMode: 'keep-alpha' } },
]

const hasAlpha = (img) => { for (let i = 3; i < img.data.length; i += 4) if (img.data[i] < 128) return true; return false }
// Keeps the degraded canvas near <= `max` px on its long side (degrade cost grows with area x supersample).
const cellCap = (img, max = 480) => Math.max(2, Math.min(12, Math.floor(max / Math.max(img.width, img.height))))

// ---------------------------------------------------------------------------------------------
// Corpus
// ---------------------------------------------------------------------------------------------

function gtSprites(seed) {
  const list = proceduralSprites(seed).map((s) => ({ id: s.id, category: s.category, img: s.img }))
  for (const [id, f, category] of EXTRA_SPRITES) list.push({ id, category, img: f(seed) })
  return list
}

function walkPngs(dir, skipThumbs = true) {
  if (!existsSync(dir)) return []
  const files = []
  const visit = (d) => {
    for (const name of readdirSync(d).sort()) {
      const p = join(d, name)
      if (statSync(p).isDirectory()) { visit(p); continue }
      if (!name.toLowerCase().endsWith('.png')) continue
      if (skipThumbs && /-thumb\.png$/i.test(name)) continue
      files.push(p)
    }
  }
  visit(dir)
  return files
}

function buildCorpus() {
  const cases = []
  const seeds = seedList()
  const windowK = QUICK ? 6 : 14

  if (SUITES.includes('gt')) {
    const showcase = showcaseSprites().map((s) => ({ id: s.id, category: s.category, img: s.img }))
    const priv = localSprites().map((s) => ({ id: s.id, category: s.category, img: s.img }))
    const localK = QUICK ? 3 : 6
    for (const seed of seeds) {
      const sprites = gtSprites(seed)
      for (const [si, s] of sprites.entries()) {
        const cap = cellCap(s.img), transparent = hasAlpha(s.img)
        const compat = CONFIGS.filter((c) => c.cell <= cap && (!c.need || (c.need === 'transparent') === transparent))
        const want = Math.min(windowK, compat.length)
        const order = compat.map((c, i) => i), r = mulberry32(seed * 7919 + si * 104729 + 13)
        for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j], order[i]] }
        for (const ci of order.slice(0, want)) {
          const cfg = compat[ci]
          cases.push({ id: `${s.id}/${cfg.id}/s${seed}`, suite: 'gt', group: cfg.id, kind: s.category,
            spriteId: s.id, seed, params: cfg.params, sprite: s.img, t: 'gen' })
        }
        // Native-size trial: input dims equal the target, so Original is a real target-sized style.
        if (!order.slice(0, want).some((ci) => compat[ci].id === 'native')) {
          const ci = compat.findIndex((c) => c.id === 'native')
          if (ci >= 0) cases.push({ id: `${s.id}/native/s${seed}`, suite: 'gt', group: 'native', kind: s.category,
            spriteId: s.id, seed, params: compat[ci].params, sprite: s.img, t: 'gen' })
        }
      }
      // Local-only GT (curated true low-res crops), thinner matrix and a smaller canvas budget.
      for (const s of [...showcase, ...priv]) {
        const cap = cellCap(s.img, 300), transparent = hasAlpha(s.img)
        const compat = CONFIGS.filter((c) => c.cell <= cap && (!c.need || (c.need === 'transparent') === transparent))
        const want = Math.min(localK, compat.length)
        const order = compat.map((c, i) => i), r = mulberry32(seed * 1543 + hashNum(s.id))
        for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j], order[i]] }
        for (const ci of order.slice(0, want)) {
          const cfg = compat[ci]
          cases.push({ id: `${s.id}/${cfg.id}/s${seed}`, suite: 'gt', group: cfg.id, kind: s.category,
            spriteId: s.id, seed, params: cfg.params, sprite: s.img, t: 'local' })
        }
      }
    }
  }

  if (SUITES.includes('raster')) {
    const sizes = QUICK ? [16, 32, 64] : [16, 24, 32, 48, 64]
    const push = (id, img, source) => {
      const targets = new Set()
      for (const w of sizes) {
        if (w > Math.max(img.width, img.height)) continue
        targets.add(`${w}x${Math.max(1, Math.round((w * img.height) / img.width))}`)
      }
      for (const t of [...targets].sort((a, b) => {
        const [aw, ah] = a.split('x').map(Number), [bw, bh] = b.split('x').map(Number)
        return aw * ah - bw * bh
      })) {
        const [tw, th] = t.split('x').map(Number)
        cases.push({ id: `${id}/${t}`, suite: 'raster', group: source, kind: 'raster', img, tw, th, t: 'raster' })
      }
    }
    const study = walkPngs(STYLE_DIR)
    const studyFiles = QUICK ? study.slice(0, 12) : study
    for (const p of studyFiles) push(`study/${basename(p, extname(p))}`, readPng(p), 'style-study')
    for (const p of walkPngs(SHOWCASE_DIR)) push(`showcase/${relative(SHOWCASE_DIR, p).replace(/\\/g, '/').replace(/\.png$/i, '')}`, readPng(p), 'showcase')
    for (const p of walkPngs(SAMPLES_DIR)) push(`sample/${basename(p, extname(p))}`, readPng(p), 'samples')
    for (const s of localSprites()) push(`local/${s.id}`, s.img, 'local')
  }

  return cases.slice(0, MAX_CASES)
}

// ---------------------------------------------------------------------------------------------
// Image helpers
// ---------------------------------------------------------------------------------------------

/** Area-average downsample with binary alpha at coverage >= 0.5 (the raster reference, no engine). */
function areaDown(img, tw, th) {
  const { width: W, height: H, data: d } = img, out = new Uint8ClampedArray(tw * th * 4), sx = W / tw, sy = H / th
  for (let ty = 0; ty < th; ty++) for (let tx = 0; tx < tw; tx++) {
    const x0 = tx * sx, x1 = x0 + sx, y0 = ty * sy, y1 = y0 + sy
    let r = 0, g = 0, b = 0, a = 0, ws = 0
    for (let y = Math.floor(y0); y < Math.min(H, Math.ceil(y1)); y++) for (let x = Math.floor(x0); x < Math.min(W, Math.ceil(x1)); x++) {
      const w = (Math.min(y + 1, y1) - Math.max(y, y0)) * (Math.min(x + 1, x1) - Math.max(x, x0)), o = (y * W + x) * 4, al = (d[o + 3] / 255) * w
      r += d[o] * al; g += d[o + 1] * al; b += d[o + 2] * al; a += al; ws += w
    }
    const o = (ty * tw + tx) * 4
    if (a >= 0.5 * ws) { out[o] = r / a; out[o + 1] = g / a; out[o + 2] = b / a; out[o + 3] = 255 }
  }
  return { width: tw, height: th, data: out }
}

function thumb(img, max = 512) {
  const f = Math.min(1, max / Math.max(img.width, img.height))
  return f === 1 ? img : areaDown(img, Math.max(1, Math.round(img.width * f)), Math.max(1, Math.round(img.height * f)))
}

// ---------------------------------------------------------------------------------------------
// Metrics
// ---------------------------------------------------------------------------------------------

const keyAt = (d, p) => (d[p * 4 + 3] < 128 ? -1 : (d[p * 4] << 16) | (d[p * 4 + 1] << 8) | d[p * 4 + 2])
const sameLab = (labA, i, labB, j) => {
  const a = labA[i], b = labB[j]
  return (toeL(a[0]) - toeL(b[0])) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2 < TAU_DUP * TAU_DUP
}

/** GT features: 1-px stroke endpoints, deliberate gaps, and high-contrast single pixels (eyes/dots). */
function truthFeatures(truth) {
  const ix = indexImage(truth), { w, h, idx, lab } = ix
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? -2 : idx[y * w + x])
  const thin = new Uint8Array(w * h)
  for (let p = 0; p < w * h; p++) {
    const a = idx[p]
    if (a < 0) continue
    const x = p % w, y = (p / w) | 0
    let full = false
    for (const [ox, oy] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) {
      if (at(x + ox, y + oy) === a && at(x + ox + 1, y + oy) === a && at(x + ox, y + oy + 1) === a && at(x + ox + 1, y + oy + 1) === a) { full = true; break }
    }
    if (!full) thin[p] = 1
  }
  const endpoints = [], gaps = [], dots = []
  for (let p = 0; p < w * h; p++) {
    const a = idx[p], x = p % w, y = (p / w) | 0
    if (a >= 0 && thin[p]) {
      let n = 0
      for (const [dx, dy] of [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]) if (at(x + dx, y + dy) === a) n++
      if (n === 1) endpoints.push([p, a])
      // High contrast single: every opaque 8-neighbour is a clearly different colour.
      let contrast = true
      for (const [dx, dy] of [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]) {
        const q = at(x + dx, y + dy)
        if (q >= 0 && !(q !== a && Math.sqrt((lab[q][0] - lab[a][0]) ** 2 + (lab[q][1] - lab[a][1]) ** 2 + (lab[q][2] - lab[a][2]) ** 2) > 0.08)) { contrast = false; break }
      }
      if (contrast) dots.push([p, a])
    }
    if (a >= 0) continue
    const l = at(x - 1, y), r2 = at(x + 1, y)
    if (l >= 0 && l === r2) { gaps.push([p, l]); continue }
    const u = at(x, y - 1), dn = at(x, y + 1)
    if (u >= 0 && u === dn) gaps.push([p, u])
  }
  return { ix, endpoints, gaps, dots }
}

function featureSurvival(feat, ixO) {
  const ixG = feat.ix
  const hit = (p, a) => { const o = ixO.idx[p]; return o >= 0 && sameLab(ixO.lab, o, ixG.lab, a) ? 1 : 0 }
  const ep = feat.endpoints.length ? mean(feat.endpoints.map(([p, a]) => hit(p, a))) : null
  const dot = feat.dots.length ? mean(feat.dots.map(([p, a]) => hit(p, a))) : null
  const gap = feat.gaps.length ? mean(feat.gaps.map(([p, a]) => {
    const o = ixO.idx[p]
    return o < 0 || !sameLab(ixO.lab, o, ixG.lab, a) ? 1 : 0
  })) : null
  return { ep: ep, gap, dot, epN: feat.endpoints.length, gapN: feat.gaps.length, dotN: feat.dots.length }
}

function opaqueComponents(img, ix = indexImage(img)) {
  return components(ix.w, ix.h, (p) => ix.idx[p] >= 0, () => true).sizes.length
}

function gtStyle(out, truth, truthImg, feat) {
  if (!out || out.width !== truthImg.width || out.height !== truthImg.height) return { sizeMismatch: 1 }
  // The bench's phase tolerance (metrics.js scoreCase): where synth.js put an axis's lattice phase within 0.05 of half a
  // cell, a whole-axis one-cell shift is an equally valid reading, so every metric uses the better-aligned truth.
  const rec = scoreCase(out, truthImg, { targetW: truthImg.width, targetH: truthImg.height, truth })
  const shift = rec.phaseShift && (rec.phaseShift[0] || rec.phaseShift[1]) ? rec.phaseShift : null
  if (shift) { truthImg = shiftImg(truthImg, shift[0], shift[1]); feat = (feat.shifted ??= {})[shift] ??= truthFeatures(truthImg) }
  const ixO = indexImage(out)
  let union = 0, wrong = 0
  for (let p = 0; p < truthImg.width * truthImg.height; p++) {
    const a = keyAt(out.data, p), b = keyAt(truthImg.data, p)
    if (a < 0 && b < 0) continue
    union++
    if (a !== b) wrong++
  }
  const surv = featureSurvival(feat, ixO)
  const q = q3(ixO)
  return {
    em: r5(rec.emOpaque), emAll: r5(rec.emAll), snap: r5(rec.emSnap), de: r5(rec.deMean), deP95: r5(rec.deP95),
    iou: r5(rec.iou), f1: r5(rec.f1T1), g8: r5(rec.g8Recall), k: q.kOut,
    cc: opaqueComponents(out, ixO) - truth.cc, wrong, union,
    blank: ixO.opaque === 0 || (q.kOut <= 1 && truth.kGT > 1) ? 1 : 0,
    orph: r5(rec.noiseDelta), ep: r5(surv.ep), gap: r5(surv.gap), dot: r5(surv.dot),
    epN: surv.epN, gapN: surv.gapN, dotN: surv.dotN, nonBinary: rec.nonBinary ?? null, ...(shift && { shift }),
  }
}

/** OKLab local contrast (distance from the mean of opaque 8-neighbours). */
function contrastMap(img) {
  const { width: w, height: h, data: d } = img
  const lab = new Float32Array(w * h * 3), t = new Float64Array(3), out = new Float32Array(w * h)
  for (let p = 0; p < w * h; p++) {
    srgbToOklab(d[p * 4], d[p * 4 + 1], d[p * 4 + 2], t, 0)
    lab[p * 3] = t[0]; lab[p * 3 + 1] = t[1]; lab[p * 3 + 2] = t[2]
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y * w + x
    if (d[p * 4 + 3] < 128) continue
    let n = 0, sl = 0, sa = 0, sb = 0
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue
      const nx = x + dx, ny = y + dy
      if (nx < 0 || ny < 0 || nx >= w || ny >= h || d[(ny * w + nx) * 4 + 3] < 128) continue
      const q = (ny * w + nx) * 3
      sl += lab[q]; sa += lab[q + 1]; sb += lab[q + 2]; n++
    }
    if (!n) continue
    out[p] = Math.sqrt((lab[p * 3] - sl / n) ** 2 + (lab[p * 3 + 1] - sa / n) ** 2 + (lab[p * 3 + 2] - sb / n) ** 2)
  }
  return out
}

/** Small high-contrast source blobs (<= 4 px) in the area-average reference. */
function refFeatures(ref) {
  const c = contrastMap(ref), { width: w, height: h } = ref
  const mask = new Uint8Array(w * h)
  for (let p = 0; p < w * h; p++) if (c[p] > 0.06) mask[p] = 1
  const comp = components(w, h, (p) => mask[p] === 1, () => true)
  const keep = new Uint8Array(w * h)
  let n = 0
  for (let p = 0; p < w * h; p++) if (mask[p] && comp.sizes[comp.lab[p]] <= 4) { keep[p] = 1; n++ }
  return { mask: keep, n, contrast: c }
}

function rasterStyle(out, ref, rf) {
  if (!out || out.width !== ref.width || out.height !== ref.height) return { sizeMismatch: 1 }
  const ix = indexImage(out)
  let union = 0, err = 0, inter = 0, uni = 0, flat = 0, pairs = 0
  const t = new Float64Array(3), u = new Float64Array(3)
  for (let p = 0; p < ref.width * ref.height; p++) {
    const ao = out.data[p * 4 + 3] >= 128, ar = ref.data[p * 4 + 3] >= 128
    if (ao && ar) { inter++; uni++ } else if (ao || ar) uni++
    if (!ao && !ar) continue
    union++
    if (ao !== ar) { err += 1; continue }
    srgbToOklab(out.data[p * 4], out.data[p * 4 + 1], out.data[p * 4 + 2], t, 0)
    srgbToOklab(ref.data[p * 4], ref.data[p * 4 + 1], ref.data[p * 4 + 2], u, 0)
    err += Math.sqrt((t[0] - u[0]) ** 2 + (t[1] - u[1]) ** 2 + (t[2] - u[2]) ** 2)
  }
  const x = 0, y = 0 // flatness: share of opaque 4-neighbour pairs with identical RGBA
  for (let yy = 0; yy < ref.height; yy++) for (let xx = 0; xx < ref.width; xx++) {
    const p = (yy * ref.width + xx) * 4
    if (out.data[p + 3] < 128) continue
    for (const [nx, ny] of [[xx + 1, yy], [xx, yy + 1]]) {
      if (nx >= ref.width || ny >= ref.height) continue
      const q = (ny * ref.width + nx) * 4
      if (out.data[q + 3] < 128) continue
      pairs++
      if (out.data[p] === out.data[q] && out.data[p + 1] === out.data[q + 1] && out.data[p + 2] === out.data[q + 2] && out.data[p + 3] === out.data[q + 3]) flat++
    }
  }
  const co = contrastMap(out)
  let hit = 0
  for (let p = 0; p < ref.width * ref.height; p++) if (rf.mask[p] && out.data[p * 4 + 3] >= 128 && co[p] > 0.03) hit++
  const o4 = q4(ix)
  return {
    de: r5(union ? err / union : null), iou: r5(uni ? inter / uni : null), surv: r5(rf.n ? hit / rf.n : null), feats: rf.n,
    pal: ix.lab.length, orph: o4.noise, crisp: r5(pairs ? flat / pairs : null),
    blank: ix.opaque === 0 ? 1 : 0, partial: ix.partial,
  }
}

/** Pairwise style distances (> 0.05 OKLab per union-opaque pixel) and all-distinct flags. */
function pairwiseStyles(styles) {
  const ids = Object.keys(styles).filter((id) => styles[id] && !styles[id].sizeMismatch && styles[id].img)
  const pairs = {}
  let all = 1, exact = 1
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
    const A = styles[ids[i]].img, B = styles[ids[j]].img
    const key = [ids[i], ids[j]].sort().join('|')
    let union = 0, diff = 0
    const a = new Float64Array(3), b = new Float64Array(3)
    for (let p = 0; p < A.width * A.height; p++) {
      const ao = A.data[p * 4 + 3] >= 128, bo = B.data[p * 4 + 3] >= 128
      if (!ao && !bo) continue
      union++
      if (ao !== bo) { diff++; continue }
      srgbToOklab(A.data[p * 4], A.data[p * 4 + 1], A.data[p * 4 + 2], a, 0)
      srgbToOklab(B.data[p * 4], B.data[p * 4 + 1], B.data[p * 4 + 2], b, 0)
      if ((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2 > 0.05 * 0.05) diff++
    }
    const pct = union ? (100 * diff) / union : 0
    pairs[key] = r5(pct)
    if (pct < 1) exact = 0
    if (pct <= 0) all = 0
  }
  return { pairs, distinct: ids.length >= 2 && all, distinctExact: ids.length >= 2 && exact }
}

// ---------------------------------------------------------------------------------------------
// Case execution
// ---------------------------------------------------------------------------------------------

const styleImages = (r) => Object.fromEntries(r.candidates.map((c) => [c.id, c.image]))
const hash8 = (img) => createHash('sha256').update(Buffer.from(img.data.buffer, img.data.byteOffset, img.data.length)).digest('hex').slice(0, 8)

/** Percent of union-opaque pixels whose OKLab distance exceeds 0.05. */
function diffPct(A, B) {
  let union = 0, diff = 0
  const a = new Float64Array(3), b = new Float64Array(3)
  for (let p = 0; p < A.width * A.height; p++) {
    const ao = A.data[p * 4 + 3] >= 128, bo = B.data[p * 4 + 3] >= 128
    if (!ao && !bo) continue
    union++
    if (ao !== bo) { diff++; continue }
    srgbToOklab(A.data[p * 4], A.data[p * 4 + 1], A.data[p * 4 + 2], a, 0)
    srgbToOklab(B.data[p * 4], B.data[p * 4 + 1], B.data[p * 4 + 2], b, 0)
    if ((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2 > 0.05 * 0.05) diff++
  }
  return union ? (100 * diff) / union : 0
}

/** Run every engine once for a case; returns {name: {r, images, ms, error?}} and drops failures. */
function runEngines(engines, img, opts, targetW, targetH, addOriginal) {
  const runs = {}
  for (const e of engines) {
    if (e.error) { runs[e.name] = { error: e.error }; continue }
    const t0 = cpu()
    let r
    try { r = e.api.editorCandidates(img, opts) } catch (err) { runs[e.name] = { error: String(err?.message ?? err) }; continue }
    const ms = cpuMs(t0)
    const images = styleImages(r)
    if (!images.original && addOriginal && typeof e.api.originalStyle === 'function') {
      try { const o = e.api.originalStyle(img).image; if (o.width === targetW && o.height === targetH) images.original = o } catch { /* ignore */ }
    }
    runs[e.name] = { r, images, ms }
  }
  return runs
}

/** Score the runs of one case: metrics per style, cross-style distinctness and diff vs the reference engine. */
function scoreRuns(runs, engineList, reference, styleFn) {
  const refImages = runs[reference]?.images
  const scored = {}
  for (const e of engineList) {
    const run = runs[e.name]
    if (!run || run.error) { scored[e.name] = { error: run?.error ?? 'not run' }; continue }
    const styles = {}
    for (const [id, image] of Object.entries(run.images)) {
      try {
        const m = styleFn(image)
        m.h = hash8(image)
        if (refImages?.[id] && refImages[id].width === image.width && refImages[id].height === image.height) m.vd = r5(diffPct(image, refImages[id]))
        m.img = image
        styles[id] = m
      } catch (err) { styles[id] = { error: String(err?.message ?? err) } }
    }
    const pw = pairwiseStyles(styles)
    for (const id of Object.keys(styles)) delete styles[id].img
    scored[e.name] = { ms: r5(run.ms), recommended: run.r.recommended, ids: Object.keys(styles),
      failed: (run.r.failed ?? []).map((f) => f.id), styles, pairs: pw.pairs, distinct: pw.distinct ? 1 : 0, distinctExact: pw.distinctExact ? 1 : 0 }
  }
  return scored
}

function runGtCase(def, engines, reference) {
  const { img, truth } = degrade(def.sprite, def.params, def.seed)
  const T = truth.sprite
  const opts = { ...CANVAS_OPTS, targetW: T.width, targetH: T.height }
  const feat = truthFeatures(T)
  truth.cc = opaqueComponents(T, feat.ix); truth.kGT = feat.ix.lab.length
  const runs = runEngines(engines, img, opts, T.width, T.height, true)
  // pairwiseStyles needs the images, so keep them during scoring and drop them after.
  const scored = scoreRuns(runs, engines, reference, (image) => gtStyle(image, truth, T, feat))
  return { id: def.id, suite: 'gt', group: def.group, kind: def.kind, seed: def.seed,
    inW: img.width, inH: img.height, tw: T.width, th: T.height, cells: [truth.cellsX, truth.cellsY], engines: scored }
}

function runRasterCase(def, engines, reference) {
  const ref = areaDown(def.img, def.tw, def.th)
  const rf = refFeatures(ref)
  const opts = { ...CANVAS_OPTS, targetW: def.tw, targetH: def.th }
  const runs = runEngines(engines, def.img, opts, def.tw, def.th, false)
  const scored = scoreRuns(runs, engines, reference, (image) => rasterStyle(image, ref, rf))
  return { id: def.id, suite: 'raster', group: def.group, kind: def.kind, inW: def.img.width, inH: def.img.height, tw: def.tw, th: def.th, engines: scored }
}

// ---------------------------------------------------------------------------------------------
// Worker process
// ---------------------------------------------------------------------------------------------

async function workerMain(jobPath) {
  const job = JSON.parse(readFileSync(jobPath, 'utf8'))
  const engines = await loadEngines(job.engines)
  const fatal = engines.filter((e) => e.error)
  if (fatal.length) { console.error(`engine load failed: ${fatal.map((e) => `${e.name}: ${e.error}`).join('; ')}`); process.exit(3) }
  const want = new Set(job.indices)
  const cases = buildCorpus().filter((_, i) => want.has(i))
  const out = join(job.out, '.tmp', job.file ?? `w${job.i}.jsonl`)
  mkdirSync(dirname(out), { recursive: true })
  const stream = createWriteStream(out)
  const t0 = performance.now()
  for (const [k, c] of cases.entries()) {
    let row
    try { row = c.suite === 'gt' ? runGtCase(c, engines, job.reference) : runRasterCase(c, engines, job.reference) } catch (e) {
      row = { id: c.id, suite: c.suite, group: c.group, kind: c.kind, error: String(e?.stack ?? e) }
    }
    stream.write(JSON.stringify(row) + '\n')
    if (k % 100 === 0) process.stderr.write(`\rworker ${job.i}: ${k + 1}/${cases.length}   `)
  }
  await new Promise((r) => stream.end(r))
  process.stderr.write(`\rworker ${job.i}: ${cases.length}/${cases.length} in ${((performance.now() - t0) / 1000).toFixed(1)} s\n`)
}

if (WORKER_JOB) {
  await workerMain(WORKER_JOB)
  process.exit(0)
}

// ---------------------------------------------------------------------------------------------
// Aggregation
// ---------------------------------------------------------------------------------------------

const GT_KEYS = [['em', 1], ['emAll', 1], ['snap', 1], ['de', -1], ['iou', 1], ['f1', 1], ['g8', 1], ['k', -1],
  ['cc', -1], ['wrong', -1], ['blank', -1], ['orph', -1], ['ep', 1], ['gap', 1], ['dot', 1], ['vd', -1]]
const RASTER_KEYS = [['de', -1], ['iou', 1], ['surv', 1], ['orph', -1], ['pal', -1], ['crisp', 1], ['blank', -1], ['vd', -1]]

// W/T/L decision rule: structural fidelity first, then colour, then edges. Orphans are reported but not
// a tie-breaker (a 1-count difference is not a quality decision).
const gtScore = (m) => m && m.em != null ? [m.em, m.iou, -m.de] : null
const rasterScore = (m) => m && m.de != null ? [0.5 * (1 - Math.min(1, m.de / 0.15)) + 0.5 * (m.surv ?? 0), -m.de] : null
const SCORE_KEYS = { gt: ['em', 'iou', 'de'], raster: ['score', 'de'] }
const EPS = [0.002, 0.002, 0.002]
/** Lexicographic compare; returns the deciding key and the signed gap on it (negative = first is worse). */
function decide(a, b, eps = EPS) {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    if (a[i] == null || b[i] == null) continue
    const e = eps[i] ?? 0
    if (a[i] - b[i] > e) return { c: 1, i, delta: a[i] - b[i] }
    if (b[i] - a[i] > e) return { c: -1, i, delta: a[i] - b[i] }
  }
  return { c: 0, i: -1, delta: 0 }
}

function aggregate(rows, engines, reference) {
  const names = engines.map((e) => e.name)
  const styles = new Set()
  for (const r of rows) for (const n of Object.keys(r.engines ?? {})) for (const s of r.engines[n].ids ?? []) styles.add(s)
  const styleList = [...styles].sort((a, b) => {
    const order = ['original', 'nearest', 'grid', 'clean', 'smooth']
    const ia = order.indexOf(a), ib = order.indexOf(b)
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b)
  })
  const scores = { gt: {}, raster: {} }
  for (const suite of ['gt', 'raster']) for (const n of names) {
    scores[suite][n] = {}
    for (const s of styleList) scores[suite][n][s] = { n: 0, values: {} }
  }
  const keys = { gt: GT_KEYS.map((k) => k[0]), raster: RASTER_KEYS.map((k) => k[0]) }
  const comparison = {}
  for (const suite of ['gt', 'raster']) {
    comparison[suite] = {}
    for (const n of names) {
      comparison[suite][n] = {}
      for (const s of styleList) comparison[suite][n][s] = { wins: 0, ties: 0, losses: 0, changed: 0, same: 0, lossesList: [] }
    }
  }
  let trials = 0, distinct = 0, distinctExact = 0
  const pairAgg = {}
  const engineTrials = Object.fromEntries(names.map((n) => [n, { n: 0, distinct: 0, distinctExact: 0, pairs: {} }]))

  for (const r of rows) {
    if (!r.engines) continue
    for (const n of names) {
      const e = r.engines[n]
      if (!e || e.error) continue
      engineTrials[n].n++
      if (e.distinct) engineTrials[n].distinct++
      if (e.distinctExact) engineTrials[n].distinctExact++
      for (const [k, v] of Object.entries(e.pairs ?? {})) {
        const p = (engineTrials[n].pairs[k] ??= { n: 0, sum: 0 })
        p.n++; p.sum += v
        const g = (pairAgg[k] ??= { n: 0, sum: 0 })
        g.n++; g.sum += v
      }
      for (const [sid, m] of Object.entries(e.styles ?? {})) {
        if (!m || m.sizeMismatch) continue
        const bucket = scores[r.suite][n][sid]
        if (!bucket) continue
        bucket.n++
        for (const k of keys[r.suite]) if (typeof m[k] === 'number' && Number.isFinite(m[k])) (bucket.values[k] ??= []).push(m[k])
      }
      // pairwise comparison against the reference engine, per style
      const ref = r.engines[reference]
      if (ref && !ref.error) {
        for (const [sid, m] of Object.entries(e.styles ?? {})) {
          const b = ref.styles?.[sid]
          if (!b || m?.sizeMismatch || b?.sizeMismatch) continue
          const sa = r.suite === 'gt' ? gtScore(m) : rasterScore(m)
          const sb = r.suite === 'gt' ? gtScore(b) : rasterScore(b)
          if (!sa || !sb) continue
          const { c, i, delta } = decide(sa, sb)
          const rec = comparison[r.suite][n][sid]
          const key = SCORE_KEYS[r.suite][i] ?? 'score'
          if (m.h && b.h) { rec.same += m.h === b.h ? 1 : 0; rec.changed += m.h === b.h ? 0 : 1 }
          if (c > 0) rec.wins++
          else if (c < 0) { rec.losses++; rec.lossesList.push({ id: r.id, suite: r.suite, delta, key }) }
          else rec.ties++
        }
      }
    }
    trials++
  }
  const fmt = (bucket) => {
    const out = { n: bucket.n }
    for (const [k, arr] of Object.entries(bucket.values)) out[k] = r5(mean(arr))
    return out
  }
  for (const suite of ['gt', 'raster']) for (const n of names) for (const s of styleList) scores[suite][n][s] = fmt(scores[suite][n][s])
  for (const suite of ['gt', 'raster']) for (const n of names) for (const s of styleList) comparison[suite][n][s].lossesList.sort((a, b) => a.delta - b.delta)
  for (const n of names) {
    const t = engineTrials[n]
    t.pairMean = Object.fromEntries(Object.entries(t.pairs).map(([k, v]) => [k, r5(v.sum / v.n)]))
    delete t.pairs
  }
  const pairs = Object.fromEntries(Object.entries(pairAgg).map(([k, v]) => [k, r5(v.sum / v.n)]))
  return { styleList, scores, comparison, trials, distinct, distinctExact, engineTrials, pairs }
}

// ---------------------------------------------------------------------------------------------
// Sheets
// ---------------------------------------------------------------------------------------------

const CELL = QUICK ? 96 : 128
const PAD = 6

function composeSheet(rows, cell = CELL, pad = PAD) {
  const cols = Math.max(...rows.map((r) => r.length)), W = cols * (cell + pad) + pad, H = rows.length * (cell + pad) + pad
  const s = { width: W, height: H, data: new Uint8ClampedArray(W * H * 4) }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = (((x >> 3) + (y >> 3)) & 1) ? 62 : 84
    s.data.set([v, v, v + 8, 255], (y * W + x) * 4)
  }
  rows.forEach((row, ry) => row.forEach((im, cx) => {
    if (!im) return
    // Fit any image into the cell: downscale with the area average when it is larger, then NN-scale.
    const f = Math.min(1, (cell - 2) / Math.max(im.width, im.height))
    const fit = f < 1 ? areaDown(im, Math.max(1, Math.round(im.width * f)), Math.max(1, Math.round(im.height * f))) : im
    const z = Math.max(1, Math.min(Math.floor(cell / Math.max(fit.width, fit.height)), 16))
    const ox = pad + cx * (cell + pad) + Math.floor((cell - fit.width * z) / 2)
    const oy = pad + ry * (cell + pad) + Math.floor((cell - fit.height * z) / 2)
    for (let y = 0; y < Math.min(cell, fit.height * z); y++) for (let x = 0; x < Math.min(cell, fit.width * z); x++) {
      const p = (((y / z) | 0) * fit.width + ((x / z) | 0)) * 4
      if (fit.data[p + 3] < 128) continue
      s.data.set(fit.data.subarray(p, p + 3), ((oy + y) * W + ox + x) * 4)
    }
  }))
  return s
}

/** Render one (case, style) sheet: input, truth/reference, then one row per engine. */
function renderSheet(item, engines, caseDef) {
  let input, ref, opts, truth = null
  if (caseDef.suite === 'gt') {
    const d = degrade(caseDef.sprite, caseDef.params, caseDef.seed)
    input = d.img; truth = d.truth.sprite
    opts = { ...CANVAS_OPTS, targetW: truth.width, targetH: truth.height }
    ref = truth
  } else {
    input = caseDef.img
    ref = areaDown(caseDef.img, caseDef.tw, caseDef.th)
    opts = { ...CANVAS_OPTS, targetW: caseDef.tw, targetH: caseDef.th }
  }
  const rows = [[thumb(input)], [ref]]
  const legend = [{ row: 0, engine: 'input', style: null }, { row: 1, engine: 'truth/reference', style: null }]
  for (const e of engines) {
    if (e.error) { rows.push([null]); legend.push({ row: rows.length - 1, engine: e.name, style: 'LOAD ERROR' }); continue }
    let im = null
    try {
      const r = e.api.editorCandidates(input, opts)
      im = styleImages(r)[item.style] ?? null
      if (!im && item.style === 'original' && typeof e.api.originalStyle === 'function') im = e.api.originalStyle(input).image
    } catch { im = null }
    rows.push([im])
    legend.push({ row: rows.length - 1, engine: e.name, style: im ? item.style : 'MISSING' })
  }
  return { sheet: composeSheet(rows), legend, tw: ref.width, th: ref.height }
}

// ---------------------------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------------------------

const f2 = (v) => (v == null ? '–' : v.toFixed(2))
const f3 = (v) => (v == null ? '–' : v.toFixed(3))
const f4 = (v) => (v == null ? '–' : v.toFixed(4))
const pct = (v) => (v == null ? '–' : (100 * v).toFixed(1) + '%')

function markdown(meta, agg, rows, refName) {
  const L = []
  const names = meta.engines.map((e) => e.name)
  L.push(`# Style judge — ${meta.date}`, '')
  L.push(`Engines: ${meta.engines.map((e) => `${e.name} (${e.git ? 'git ' + e.git : e.root}, ${e.version ?? '?'})`).join(', ')}.`)
  L.push(`Reference for wins/ties/losses: **${refName}**. Seeds: ${meta.holdout ? 'holdout' : 'tuning'} ${meta.seeds[0]}–${meta.seeds.at(-1)} (${meta.seeds.length}). Jobs: ${meta.jobs}. Node ${meta.node}.`)
  L.push('')
  L.push('Evidence: engine behaviour and corpus are deterministic (CODE-DERIVED); every number below was measured by this run (OBSERVED, local-only, not rights-cleared when the corpus includes local-only images).',
    '')
  L.push('## Corpus', '')
  const counts = {}
  for (const r of rows) {
    const k = `${r.suite}/${r.group ?? '?'}`
    counts[k] = (counts[k] ?? 0) + 1
  }
  const bySuite = { gt: rows.filter((r) => r.suite === 'gt').length, raster: rows.filter((r) => r.suite === 'raster').length }
  L.push(`Cases: ${rows.length} (gt ${bySuite.gt}, raster ${bySuite.raster}); engine runs: ${names.length}; full matrix per engine.`)
  L.push('')
  L.push('| suite/group | cases |', '|---|---|')
  for (const [k, v] of Object.entries(counts).sort((a, b) => b[1] - a[1])) L.push(`| ${k} | ${v} |`)
  L.push('')
  const styleRow = (suite, s, name) => {
    const m = agg.scores[suite][name][s]
    if (!m || !m.n) return null
    return m
  }
  const cmpText = (suite, name, s) => {
    if (name === refName) return 'ref'
    const c = agg.comparison[suite]?.[name]?.[s]
    return c ? `${c.wins}/${c.ties}/${c.losses}` : '–'
  }
  for (const suite of ['gt', 'raster']) {
    if (!bySuite[suite]) continue
    L.push(`## ${suite === 'gt' ? 'Ground-truth fidelity (converted back to the known sprite)' : 'Raster reduction (no ground truth; reference = area average)'}`, '')
    if (suite === 'gt') {
      L.push('| style | engine | n | emSnap | emOpaque | mean ΔE | IoU | edgeF1 | g8 | blank | ccΔ | endpoint | gap | dot | Δ vs ref % | ms/call | W/T/L vs ref | changed |')
      L.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|')
    } else {
      L.push('| style | engine | n | ΔE vs ref | feature survival | IoU | noise orphans | palette | crispness | blank | Δ vs ref % | ms/call | W/T/L vs ref | changed |')
      L.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|')
    }
    for (const s of agg.styleList) for (const name of names) {
      const m = styleRow(suite, s, name)
      if (!m) continue
      const ms = (() => {
        const v = rows.filter((r) => r.suite === suite && r.engines?.[name] && !r.engines[name].error && r.engines[name].styles?.[s]).map((r) => r.engines[name].ms)
        return mean(v)
      })()
      const cmp = agg.comparison[suite]?.[name]?.[s]
      const changed = name === refName ? 'ref' : cmp ? `${cmp.changed}/${cmp.changed + cmp.same}` : '–'
      if (suite === 'gt') L.push(`| ${s} | ${name} | ${m.n} | ${f3(m.snap)} | ${f3(m.em)} | ${f4(m.de)} | ${f3(m.iou)} | ${f3(m.f1)} | ${f3(m.g8)} | ${pct(m.blank)} | ${f2(m.cc)} | ${pct(m.ep)} | ${pct(m.gap)} | ${pct(m.dot)} | ${f2(m.vd)} | ${f1ms(ms)} | ${cmpText(suite, name, s)} | ${changed} |`)
      else L.push(`| ${s} | ${name} | ${m.n} | ${f4(m.de)} | ${pct(m.surv)} | ${f3(m.iou)} | ${f2(m.orph)} | ${f2(m.pal)} | ${f2(m.crisp)} | ${pct(m.blank)} | ${f2(m.vd)} | ${f1ms(ms)} | ${cmpText(suite, name, s)} | ${changed} |`)
    }
    L.push('')
  }
  L.push('## Distinctness (per trial, across the styles the engine returns)', '')
  L.push('| engine | trials | mean pairwise % pixels differing | all pairs differ somewhere | all pairs differ ≥ 1% |')
  L.push('|---|---|---|---|---|')
  for (const name of names) {
    const t = agg.engineTrials[name]
    const pm = mean(Object.values(t.pairMean))
    L.push(`| ${name} | ${t.n} | ${f2(pm)} | ${pct(t.n ? t.distinct / t.n : null)} | ${pct(t.n ? t.distinctExact / t.n : null)} |`)
  }
  if (Object.keys(agg.pairs).length) {
    L.push('', 'Pairwise difference (%) by style pair, averaged over trials:', '', '| pair | % |', '|---|---|')
    for (const [k, v] of Object.entries(agg.pairs).sort((a, b) => b[1] - a[1])) L.push(`| ${k} | ${f2(v)} |`)
  }
  L.push('')
  L.push('## Worst losses vs the reference', '')
  let anyLoss = false
  for (const suite of ['gt', 'raster']) for (const name of names) {
    if (name === refName) continue
    for (const s of agg.styleList) {
      const c = agg.comparison[suite]?.[name]?.[s]
      if (!c || !c.lossesList.length) continue
      anyLoss = true
      L.push(`### ${suite} · ${name} / ${s} (${c.wins} wins, ${c.ties} ties, ${c.losses} losses)`, '')
      for (const loss of c.lossesList.slice(0, 20)) L.push(`- ${loss.id}: Δ ${loss.delta.toFixed(3)} on ${loss.key}`)
      L.push('')
    }
  }
  if (!anyLoss) L.push('No case was worse than the reference under the decision rule.', '')
  L.push('## Method notes', '')
  L.push('- GT score for W/T/L: emSnap (palette-snapped exact match), then IoU, then mean OKLab ΔE; ties within 0.002.', '')
  L.push('- Raster score for W/T/L: 0.5·(1 − min(1, ΔE/0.15)) + 0.5·feature survival, then ΔE; ties within 0.002. The raster score is a heuristic proxy, not ground truth.', '')
  L.push('- Original is the unchanged source, not a target-sized conversion, so it is scored only on the `native` GT configs, where the degraded input is already at the target size (an identity control, not a candidate to win).', '')
  L.push('- ms/call is the CPU time (user+system) of one editorCandidates call (shared analysis for every style); per-style times are not separable. Wall time is not used because the machine can be shared.', '')
  L.push('- `changed` counts cases where the style\'s output bytes differ from the reference engine\'s (8-hex SHA-256 of the RGBA pixels) on the same case; it is stricter than the tie band.', '')
  L.push('- Sheets cover the largest losses per engine/style, then the biggest visual differences, plus a fixed random sample; sheets/index.md maps files to cases and rows.', '')
  return L.join('\n')
}
const f1ms = (v) => (v == null ? '–' : v.toFixed(0))

// ---------------------------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------------------------

async function main() {
  const engineDefs = parseEngines()
  const reference = arg('reference', engineDefs.some((e) => e.name === 'old') ? 'old' : engineDefs[0].name)
  if (!engineDefs.some((e) => e.name === reference)) throw new Error(`--reference ${reference} is not a --engine`)
  const created = new Date().toISOString()
  const meta = {
    date: created, node: process.version, engines: engineDefs.map((e) => ({ name: e.name, spec: e.spec, git: e.git ?? null, root: e.root ?? null })),
    reference, suite: SUITE, holdout: HOLDOUT, seeds: seedList(), jobs: JOBS, quick: QUICK,
    dirs: { style: STYLE_DIR, showcase: SHOWCASE_DIR, samples: SAMPLES_DIR },
  }
  const cases = buildCorpus()
  console.log(`${cases.length} cases (gt ${cases.filter((c) => c.suite === 'gt').length}, raster ${cases.filter((c) => c.suite === 'raster').length}); engines ${engineDefs.map((e) => e.name).join(', ')}; ${JOBS} jobs`)
  if (!cases.length) throw new Error('empty corpus (check --suite, --seeds and the local directories)')

  rmSync(OUT, { recursive: true, force: true })
  mkdirSync(join(OUT, '.tmp'), { recursive: true })
  const jobs = Math.min(JOBS, cases.length)
  const t0 = performance.now()
  const rawArgs = process.argv.slice(2), passthrough = []
  for (let i = 0; i < rawArgs.length; i++) { if (rawArgs[i] === '--worker') { i++; continue } passthrough.push(rawArgs[i]) }
  // Chunked pool: cost-balanced chunks, at most `jobs` children alive; a slow case cannot leave one
  // worker idle at the end of a static slice (the machine may be shared with other work).
  const weight = (c) => c.suite === 'raster'
    ? 30 + (c.img.width * c.img.height) / 2000 + (c.tw * c.th) / 3000
    : 25 + (c.sprite.width * c.sprite.height) / 40 + (c.sprite.width * c.sprite.height * Math.min(12, Math.floor(480 / Math.max(c.sprite.width, c.sprite.height))) ** 2) / 3000
  const order = cases.map((_, i) => i).sort((a, b) => weight(cases[b]) - weight(cases[a]) || a - b)
  const nChunks = Math.max(jobs, Math.min(jobs * 4, Math.ceil(cases.length / 250)))
  const chunks = Array.from({ length: nChunks }, (_, k) => ({ i: k, indices: [], w: 0 }))
  for (const i of order) {
    let b = 0
    for (let j = 1; j < chunks.length; j++) if (chunks[j].w < chunks[b].w) b = j
    chunks[b].indices.push(i); chunks[b].w += weight(cases[i])
  }
  const queue = chunks.filter((c) => c.indices.length).sort((a, b) => b.w - a.w)
  const written = []
  await new Promise((resolve, reject) => {
    let next = 0, running = 0
    const launch = () => {
      while (running < jobs && next < queue.length) {
        const chunk = queue[next++]
        const file = `c${chunk.i}.jsonl`
        const jobFile = join(OUT, '.tmp', `job-${chunk.i}.json`)
        writeFileSync(jobFile, JSON.stringify({ i: chunk.i, file, out: OUT, engines: engineDefs, indices: chunk.indices, reference }))
        running++
        const p = spawn(process.execPath, [SCRIPT, ...passthrough, '--worker', jobFile], { stdio: ['ignore', 'ignore', 'inherit'], env: process.env })
        p.on('exit', (code) => {
          running--
          if (code !== 0) return reject(new Error(`worker chunk ${chunk.i} exited ${code}`))
          written.push(file)
          if (next >= queue.length && running === 0) resolve()
          else launch()
        })
        p.on('error', reject)
      }
      if (!queue.length) resolve()
    }
    launch()
  })
  const runtime = (performance.now() - t0) / 1000

  const rows = []
  for (const file of written) {
    const f = join(OUT, '.tmp', file)
    if (!existsSync(f)) throw new Error(`worker wrote no results (${file})`)
    for (const line of readFileSync(f, 'utf8').split('\n')) if (line.trim()) rows.push(JSON.parse(line))
  }
  rows.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))

  const engines = await loadEngines(engineDefs)
  const errs = engines.filter((e) => e.error)
  const agg = aggregate(rows, engines, reference)
  const caseIndex = new Map(cases.map((c) => [c.id, c]))

  // Sheets: largest losses per engine/style (capped) plus a fixed random sample.
  const sheets = []
  if (!NO_SHEETS) {
    const lossItems = new Map()
    for (const e of engines) {
      if (e.name === reference || e.error) continue
      for (const suite of ['gt', 'raster']) for (const s of agg.styleList) {
        const c = agg.comparison[suite]?.[e.name]?.[s]
        if (!c) continue
        for (const loss of c.lossesList.slice(0, 2)) lossItems.set(`${loss.id}|${s}`, { caseId: loss.id, style: s, delta: -loss.delta, key: loss.key, vd: null })
      }
    }
    // Where the versions differ but the metric is inside the tie band, show the biggest visual diffs.
    const vdItems = []
    for (const r of rows) for (const [name, e] of Object.entries(r.engines ?? {})) {
      if (name === reference || e.error) continue
      for (const [s, m] of Object.entries(e.styles ?? {})) if (m?.vd > 0.5) vdItems.push({ caseId: r.id, style: s, delta: null, vd: m.vd })
    }
    vdItems.sort((a, b) => b.vd - a.vd)
    const picked = [...[...lossItems.values()].sort((a, b) => b.delta - a.delta).slice(0, QUICK ? 6 : 18)]
    for (const it of vdItems) {
      if (picked.length >= (QUICK ? 6 : 18)) break
      if (!picked.some((p) => p.caseId === it.caseId && p.style === it.style)) picked.push(it)
    }
    const rnd = mulberry32(20261213)
    const pool = rows.filter((r) => {
      const names = Object.keys(r.engines ?? {}).filter((n) => !r.engines[n].error)
      return names.length >= 2 && r.suite === 'raster'
    })
    for (let k = 0; k < Math.min(3, pool.length); k++) picked.push({ caseId: pool[Math.floor(rnd() * pool.length)].id, style: 'smooth', delta: null, vd: null })
    const gtPool = rows.filter((r) => r.suite === 'gt' && Object.keys(r.engines ?? {}).filter((n) => !r.engines[n].error).length >= 2)
    for (let k = 0; k < Math.min(3, gtPool.length); k++) {
      const r = gtPool[Math.floor(rnd() * gtPool.length)]
      picked.push({ caseId: r.id, style: ['grid', 'clean', 'nearest'][k % 3], delta: null, vd: null })
    }
    const index = ['# Sheets', '', `Rows: 0 input; 1 truth or area-average reference; then one row per engine (${engines.map((e) => e.name).join(', ')}).`, '', '| file | case | style | why |', '|---|---|---|---|']
    mkdirSync(join(OUT, 'sheets'), { recursive: true })
    for (const [k, item] of picked.entries()) {
      const c = caseIndex.get(item.caseId)
      if (!c) continue
      try {
        const { sheet, legend } = renderSheet(item, engines, c)
        const file = `sheets/${String(k).padStart(2, '0')}-${slug(item.caseId)}--${slug(item.style)}.png`
        writePng(join(OUT, file), sheet)
        sheets.push({ file, ...item })
        index.push(`| ${basename(file)} | ${item.caseId} | ${item.style} | ${item.delta != null ? `loss Δ ${item.delta.toFixed(3)} (${item.key})` : item.vd != null ? `output diff ${item.vd.toFixed(1)}%` : 'random sample'} |`)
        index.push('', legend.map((l) => `row ${l.row}: ${l.engine}${l.style ? ' / ' + l.style : ''}`).join('; '), '')
      } catch (e) { console.log(`sheet ${item.caseId}/${item.style} failed: ${e.message}`) }
    }
    writeFileSync(join(OUT, 'sheets', 'index.md'), index.join('\n'))
  }

  // JSON
  const results = {
    meta: { ...meta, engines, runtimeSec: r5(runtime), corpus: { total: rows.length, gt: rows.filter((r) => r.suite === 'gt').length, raster: rows.filter((r) => r.suite === 'raster').length } },
    scores: agg.scores, comparison: Object.fromEntries(Object.entries(agg.comparison).map(([suite, engines2]) => [suite, Object.fromEntries(Object.entries(engines2).map(([n, styles]) => [n, Object.fromEntries(Object.entries(styles).map(([s, c]) => [s, { wins: c.wins, ties: c.ties, losses: c.losses, changed: c.changed, same: c.same, worst: c.lossesList.slice(0, 20) }]))]))])),
    distinctness: { trials: agg.trials, perEngine: agg.engineTrials, pairs: agg.pairs },
    sheets,
  }
  results.meta.engines = engines.map((e) => ({ name: e.name, spec: e.spec, git: e.git, root: e.root, version: e.version, constants: e.constants, rev: e.rev, error: e.error ?? null }))
  writeFileSync(join(OUT, 'results.json'), JSON.stringify(results, null, 2))
  const stream = createWriteStream(join(OUT, 'cases.jsonl'))
  for (const r of rows) stream.write(JSON.stringify(r) + '\n')
  await new Promise((r) => stream.end(r))
  writeFileSync(join(OUT, 'summary.md'), markdown({ ...meta, engines: results.meta.engines }, agg, rows, reference))

  console.log(`\n${rows.length} cases x ${engines.length} engines in ${runtime.toFixed(1)} s`)
  for (const e of engines) if (e.error) console.log(`  engine ${e.name}: LOAD ERROR ${e.error}`)
  for (const suite of ['gt', 'raster']) {
    if (!rows.some((r) => r.suite === suite)) continue
    for (const s of agg.styleList) {
      const cells = engines.map((e) => {
        const m = agg.scores[suite][e.name][s]
        return `${e.name}:${m?.n ? (suite === 'gt' ? f3(m.snap) : f4(m.de)) : '–'}`
      })
      if (engines.some((e) => agg.scores[suite][e.name][s]?.n)) console.log(`  ${suite} ${s.padEnd(9)} ${cells.join('  ')}`)
    }
  }
  console.log(`\nWrote ${join(OUT, "results.json")}, cases.jsonl, summary.md${NO_SHEETS ? '' : ', sheets/'}`)
  if (errs.length) process.exitCode = 4
}

await main()




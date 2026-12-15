// Generate blinded editor A/B sheets and separately keyed style lineups.
// Run from the repository root. PIXILATE_LOCAL can point to a shared corpus directory.
import { createHash } from 'node:crypto'
import { execFileSync, fork } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { constants, setPriority } from 'node:os'
import { extname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { decodeImage, encodePng } from '../src/lib/decode.ts'
import { roundHalfEven } from '../src/lib/core/canonical.ts'
import { srgbToOklab } from '../src/lib/core/color.ts'
import { showcaseSprites } from '../test/fixtures.js'
import { loadEngine } from './historical-engine.mjs'

const script = fileURLToPath(import.meta.url)
const root = fileURLToPath(new URL('../../', import.meta.url))
const local = process.env.PIXILATE_LOCAL ?? join(root, '.local')
const option = (name, fallback) => process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : fallback
const out = resolve(option('--out', join(root, '.local/style-lineup')))
const styles = ['original', 'nearest', 'grid', 'clean', 'smooth']
const names = ['Original', 'Nearest', 'Faithful', 'Clean', 'Smooth']
const engine = option('--engine', 'current=git:284d3df')
if (!engine.startsWith('current=')) throw Error('Use --engine current=<path or git:REV>')
const spec = engine.slice('current='.length)
const prototype = [resolve(spec), resolve(spec, 'prototype')].find(dir => existsSync(join(dir, 'src/lib/core/pipeline.ts')))
if (!spec.startsWith('git:') && !prototype) throw Error('Pass a Pixilate repository root or prototype directory')
const blindSeed = option('--blind-seed', 'pixilate-style-lineup-v1')
const blindPicks = process.argv.includes('--blind-picks')
const hash = (value) => createHash('sha256').update(value).digest()
const old = await loadEngine('887e3e3')
const current = spec.startsWith('git:') ? await loadEngine(spec.slice(4))
  : await import(pathToFileURL(join(prototype, 'src/lib/core/pipeline.ts')).href)
setPriority(0, constants.priority.PRIORITY_BELOW_NORMAL)

function corpusFiles(folder) {
  return readdirSync(folder).filter(name => /\.(png|jpe?g|webp)$/i.test(name)).sort().map(name => join(folder, name))
}

function catalog() {
  const codex = corpusFiles(join(local, 'codex-live'))
  // These are the two source positions in the original sorted snapshot. Exclude derived crops and sheets.
  const positions = option('--codex-indices', '8,13').split(',').map(Number)
  const published = join(root, 'app/public')
  const groups = {
    L: corpusFiles(join(local, 'live')),
    M: corpusFiles(join(local, 'live2')),
    V: existsSync(join(local, 'live3')) ? corpusFiles(join(local, 'live3')) : [],
    X: positions.map(index => codex[index - 1]),
    G: [...corpusFiles(join(published, 'samples')).filter(path => !path.endsWith('-thumb.png')), join(published, 'lake-day.webp')],
    S: showcaseSprites().map(({ img }) => img),
  }
  return Object.entries(groups).flatMap(([corpus, inputs]) => inputs.map((input, index) => ({
    id: `${corpus}${String(index + 1).padStart(2, '0')}`, corpus, input,
  })))
}

async function inputImage(input) {
  if (typeof input !== 'string') return { img: input, bytes: null }
  const bytes = readFileSync(input)
  if (extname(input).toLowerCase() === '.webp') {
    const png = execFileSync('magick', ['-limit', 'thread', '1', 'webp:-', '-auto-orient', 'PNG32:-'], { input: bytes, maxBuffer: 64 << 20 })
    return { img: (await decodeImage(png)).img, bytes }
  }
  return { img: (await decodeImage(bytes)).img, bytes }
}

function same(a, b) {
  return a.width === b.width && a.height === b.height && Buffer.from(a.data.buffer, a.data.byteOffset, a.data.byteLength)
    .equals(Buffer.from(b.data.buffer, b.data.byteOffset, b.data.byteLength))
}

function difference(a, b) {
  if (a.width !== b.width || a.height !== b.height) throw Error('Different dimensions in distinctness comparison')
  let changed = 0
  const lab = new Float64Array(6)
  const matte = 224
  const composite = (channel, alpha) => Math.round((channel * alpha + matte * (255 - alpha)) / 255)
  for (let i = 0; i < a.data.length; i += 4) {
    const p = a.data, q = b.data
    const pa = p[i + 3], qa = q[i + 3]
    if (pa === qa && (!pa || (p[i] === q[i] && p[i + 1] === q[i + 1] && p[i + 2] === q[i + 2]))) continue
    srgbToOklab(composite(p[i], pa), composite(p[i + 1], pa), composite(p[i + 2], pa), lab)
    srgbToOklab(composite(q[i], qa), composite(q[i + 1], qa), composite(q[i + 2], qa), lab, 3)
    const [l, u, v, m, x, y] = lab
    if ((l - m) ** 2 + (u - x) ** 2 + (v - y) ** 2 > 0.05 ** 2) changed++
  }
  return changed / (a.width * a.height)
}

const pairs = styles.flatMap((a, i) => styles.slice(i + 1).map(b => [a, b]))
const sources = new Set(option('--representatives', 'L01,L05,L08,L14,L20,M01,M08,M16,M24,M35,X01,X02').split(','))
const tile = 144

function canvas(width, height) {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < data.length; i += 4) data.set([34, 39, 48, 255], i)
  return { width, height, data }
}

function paint(dst, img, x, y) {
  const potential = tile / Math.max(img.width, img.height)
  const scale = potential >= 1 ? Math.floor(potential) : potential
  const w = Math.max(1, Math.round(img.width * scale)), h = Math.max(1, Math.round(img.height * scale))
  const dx = x + Math.floor((tile - w) / 2), dy = y + Math.floor((tile - h) / 2)
  for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) {
    const sx = Math.floor((u + 0.5) * img.width / w), sy = Math.floor((v + 0.5) * img.height / h)
    const from = (sy * img.width + sx) * 4, to = ((dy + v) * dst.width + dx + u) * 4
    const alpha = img.data[from + 3] / 255
    const bg = ((u >> 3) + (v >> 3)) % 2 ? 208 : 236
    for (let k = 0; k < 3; k++) dst.data[to + k] = img.data[from + k] * alpha + bg * (1 - alpha)
  }
}

function strip(images) {
  const dst = canvas(images.length * (tile + 4) - 4, tile)
  images.forEach((img, i) => { if (img) paint(dst, img, i * (tile + 4), 0) })
  return dst
}

function png(path, img) { writeFileSync(path, encodePng(img)) }
function json(path, data) { writeFileSync(path, JSON.stringify(data, null, 2) + '\n') }
function readJson(path) { return JSON.parse(readFileSync(path, 'utf8')) }

async function reviewCase({ id, corpus, input }) {
  const { img, bytes } = await inputImage(input)
  const analysis = current.analyze(img, {}, bytes)
  const suggested = analysis.suggestedSize?.every(side => side <= 1024) ? analysis.suggestedSize : null
  const long = corpus === 'X' || Math.max(img.width, img.height) <= 32 ? 32 : 64
  const longest = Math.max(img.width, img.height)
  const requested = [Math.max(1, roundHalfEven(img.width * long, longest)), Math.max(1, roundHalfEven(img.height * long, longest))]
  const sizes = [['preset', requested]]
  if (suggested) sizes.push(['suggested', suggested])
  let clear = 0
  for (let i = 3; i < img.data.length; i += 4) if (img.data[i] < 128) clear++
  const result = { id, corpus, suggested, rows: [] }
  for (const [mode, [targetW, targetH]] of sizes) {
    const key = `${id}-${mode}`
    const opts = { targetW, targetH, fit: 'contain', colors: 'auto', background: false, trim: false }
    const now = current.editorCandidates(img, opts, bytes)
    const before = old.editorCandidates(img, opts, bytes)
    const a = Object.fromEntries(now.candidates.map(c => [c.id, c.image]))
    const b = Object.fromEntries(before.candidates.map(c => [c.id, c.image]))
    const clean = now.candidates.find(c => c.id === 'clean')
    const row = { key, targetW, targetH, cleanRoute: clean?.report.route, clearFraction: clear / (img.width * img.height),
      recommendation: now.recommendation.id, rule: now.recommendation.rule, gridClass: now.analysis.grid.class,
      metrics: pairs.map(([x, y]) => a[x] && a[y] ? difference(a[x], a[y]) : null),
      equivalent: styles.filter(style => a[style] && a[now.recommendation.id] && same(a[style], a[now.recommendation.id])), ab: {} }
    for (const style of styles) {
      const flip = hash(`${blindSeed}:${style}:${key}`)[0] & 1
      const sides = flip ? [b[style], a[style]] : [a[style], b[style]]
      const status = sides.every(Boolean) ? (same(...sides) ? 'exact' : 'visual') : 'unavailable'
      png(join(out, 'tiles', `${style}-${key}.png`), strip(sides))
      row.ab[style] = { current: flip ? 'B' : 'A', status }
    }
    png(join(out, 'tiles', `lineup-${key}.png`), strip([img, ...styles.map(style => a[style])]))
    if (blindPicks) {
      const order = styles.map(style => ({ style, rank: hash(`${blindSeed}:pick:${key}:${style}`) }))
        .sort((a, b) => Buffer.compare(a.rank, b.rank)).map(({ style }) => style)
      row.pickOrder = order
      png(join(out, 'tiles', `pick-${key}.png`), strip([img, ...order.map(style => a[style])]))
    }
    result.rows.push(row)
  }
  json(join(out, 'key', 'cases', `${id}.json`), result)
}

async function sheets(directory, prefix, keys, columns, perPage) {
  mkdirSync(join(out, directory), { recursive: true })
  const manifest = {}
  for (let start = 0; start < keys.length; start += perPage) {
    const page = keys.slice(start, start + perPage)
    const first = (await decodeImage(readFileSync(join(out, 'tiles', `${prefix}-${page[0]}.png`)))).img
    const dst = canvas(columns * (first.width + 12) - 12, Math.ceil(page.length / columns) * (tile + 10) - 10)
    for (const [i, key] of page.entries()) {
      const src = (await decodeImage(readFileSync(join(out, 'tiles', `${prefix}-${key}.png`)))).img
      const x = (i % columns) * (src.width + 12), y = Math.floor(i / columns) * (tile + 10)
      for (let row = 0; row < tile; row++) {
        dst.data.set(src.data.subarray(row * src.width * 4, (row + 1) * src.width * 4), ((y + row) * dst.width + x) * 4)
      }
    }
    const file = `${prefix}-${String(start / perPage + 1).padStart(2, '0')}.png`
    png(join(out, directory, file), dst)
    manifest[file] = page
  }
  json(join(out, directory, `${prefix}-rows.json`), manifest)
}

const cases = catalog()
const worker = process.argv.indexOf('--worker')
if (worker >= 0) {
  const [part, total] = process.argv.slice(worker + 1).map(Number)
  for (const [index, item] of cases.entries()) {
    if (index % total !== part) continue
    await reviewCase(item)
    console.log(item.id)
  }
} else {
  if (existsSync(out)) throw Error('Choose a fresh --out directory to preserve blinded ratings')
  for (const dir of ['tiles', 'key/cases']) mkdirSync(join(out, dir), { recursive: true })
  const jobs = Math.min(6, Math.max(1, Math.trunc(Number(option('--jobs', 6))) || 1))
  await Promise.all(Array.from({ length: jobs }, (_, index) => new Promise((done, reject) => {
    const child = fork(script, [...process.argv.slice(2), '--worker', String(index), String(jobs)])
    child.on('error', reject)
    child.on('exit', code => code === 0 ? done() : reject(Error(`Worker exited ${code}`)))
  })))
  const rows = cases.flatMap(({ id }) => readJson(join(out, 'key', 'cases', `${id}.json`)).rows)
  json(join(out, 'key', 'results.json'), { engine: current.ENGINE, blindSeed, reference: old.ENGINE, pairs, rows })
  for (const style of styles) {
    await sheets('blind', style, rows.map(row => row.key), 3, 12)
    await sheets('rate', style, rows.filter(row => row.ab[style].status === 'visual').map(row => row.key), 3, 12)
  }
  await sheets('picks', blindPicks ? 'pick' : 'lineup', rows.map(row => row.key), 1, 5)
  await sheets('representative', 'lineup', rows.filter(row => row.key.endsWith('-preset') && sources.has(row.key.split('-')[0])).map(row => row.key), 1, 4)
  json(join(out, 'guide.json'), { names, blindColumns: 'Three A/B pairs per row, A left, B right, read pairs across then down',
    lineupColumns: ['Source', ...names], pickColumns: blindPicks ? ['Source', 1, 2, 3, 4, 5] : ['Source', ...names],
    blank: 'Unavailable candidate', count: cases.length })
}

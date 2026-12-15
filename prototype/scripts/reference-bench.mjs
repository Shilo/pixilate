import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, unlinkSync, rmdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import jpeg from 'jpeg-js'
import { analyze, convert } from '../src/lib/core/pipeline.ts'
import { proceduralSprites, readPng, REPO_ROOT, writePng } from '../test/fixtures.js'
import { g2 } from '../test/metrics.js'
import { degrade, NO_GRID, noGrid, PRESETS, rng, SYNTH_VERSION } from '../test/synth.js'

const { values } = parseArgs({ options: {
  reference: { type: 'string' },
  seeds: { type: 'string', default: '1' },
  out: { type: 'string' },
} })
const seeds = values.seeds.split(',').map(Number)
if (!values.reference || !/^\d+(,\d+)*$/.test(values.seeds) || seeds.some(seed => !Number.isSafeInteger(seed))) {
  throw new Error('Usage: node prototype/scripts/reference-bench.mjs --reference <binary> [--seeds 1,2] [--out results.json]')
}

const binary = resolve(values.reference)
const binarySha256 = createHash('sha256').update(readFileSync(binary)).digest('hex')
const scratchRoot = join(REPO_ROOT, '.local')
mkdirSync(scratchRoot, { recursive: true })
const scratch = mkdtempSync(join(scratchRoot, 'reference-bench-'))
const input = join(scratch, 'input.png')
const output = join(scratch, 'output.png')
const options = { fit: 'stretch', background: false, cleanup: false, trim: false }
const clean = { ...PRESETS['clean-nn-integer'], marginFrac: 0 }
const categories = {
  clean: {},
  fractional: { cellSize: [5.25, 10.75], supersample: 4 },
  nonsquare: { cellSize: [5.25, 8.75], aniso: 0.32, supersample: 4 },
  bilinear: { cellSize: 8.37, internalScale: 'cell', resampleKernel: 'bilinear' },
  bicubic: { cellSize: 8.37, internalScale: 'cell', resampleKernel: 'bicubic' },
  blur: { edgeBlurSigma: 1.4 },
  jpeg: { cellSize: [5.25, 10.75], supersample: 4, quality: 55 },
  noise: { noiseSigma: 9 },
  drift: { driftAmp: 0.85, driftWavelength: 15, maxLocalScaleVar: 0.1 },
  warp: { rotationDeg: 2.5, driftAmp: 0.55, driftWavelength: 12, supersample: 4 },
  mush: { ...PRESETS['bicubic-x8'] },
  'broken-outlines': { damage: 'outline' },
  'dead-pixels': { damage: 'dead' },
  combined: { ...PRESETS['drift-heavy'], rotationDeg: 1.5, quality: 60, damage: 'both' },
}

function opaqueSprite(img, damage, seed) {
  const data = Uint8ClampedArray.from(img.data)
  const random = rng(seed, 'reference-bench-damage')
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      const i = 4 * (y * img.width + x)
      const edge = x === 0 || y === 0 || x === img.width - 1 || y === img.height - 1 ||
        [-4, 4, -4 * img.width, 4 * img.width].some(offset => img.data[i + offset + 3] < 128)
      const broken = (damage === 'outline' || damage === 'both') && edge && random() < 0.18
      const dead = (damage === 'dead' || damage === 'both') && random() < 0.035
      if (data[i + 3] < 128 || broken) data.set([245, 245, 245, 255], i)
      if (dead) data.set(random() < 0.5 ? [0, 0, 0, 255] : [255, 255, 255, 255], i)
    }
  }
  return { ...img, data }
}

function runReference(command, args = []) {
  const line = execFileSync(binary, [command, input, ...args, output], { encoding: 'utf8', timeout: 60000 }).trim()
  const { cols, rows, consensus } = JSON.parse(line)
  return { size: cols > 0 && rows > 0 ? [cols, rows] : null, consensus }
}

function matches(size, target, tolerance) {
  return size !== null && target.every((n, axis) => Math.abs(size[axis] - n) <= tolerance)
}

function color(img, truth) {
  const target = [truth.width, truth.height]
  if (!matches([img.width, img.height], target, 0)) throw new Error('Unexpected reconstruction dimensions')
  return g2(img, truth).deMean
}

function measure(img, truth, bytes) {
  const analysis = analyze(img, options, bytes)
  writePng(input, img)
  const reference = runReference('process')
  const pixilate = { size: analysis.suggestedSize, class: analysis.grid.class, evidence: analysis.grid.evidence }
  if (truth) {
    const target = [truth.width, truth.height]
    const [w, h] = target
    if (matches(reference.size, target, 0)) reference.autoError = color(readPng(output), truth)
    runReference('recon', [img.width / w, img.height / h, w, h].map(String))
    reference.knownSizeError = color(readPng(output), truth)
    const reconstructed = convert(img, { ...options, targetW: w, targetH: h }, bytes).image
    pixilate.knownSizeError = color(reconstructed, truth)
    for (const method of [pixilate, reference]) {
      method.exact = matches(method.size, target, 0)
      method.within1 = matches(method.size, target, 1)
    }
  }
  return { pixilate, reference }
}

const cases = []
try {
  for (const seed of seeds) {
    for (const { id, img } of proceduralSprites(seed)) {
      const truth = opaqueSprite(img, null, seed)
      for (const [category, { damage, quality, ...params }] of Object.entries(categories)) {
        const source = damage ? opaqueSprite(img, damage, seed) : truth
        let { img: degraded } = degrade(source, { ...clean, ...params }, seed)
        let bytes = null
        if (quality) {
          bytes = jpeg.encode(degraded, quality).data
          degraded = jpeg.decode(bytes, { useTArray: true })
        }
        cases.push({ seed, id, category, target: [truth.width, truth.height], ...measure(degraded, truth, bytes) })
      }
    }
    for (const kind of Object.keys(NO_GRID)) {
      cases.push({ seed, id: kind, category: 'continuous', ...measure(noGrid(kind, seed), null, null) })
    }
  }
} finally {
  for (const file of [input, output]) {
    try { unlinkSync(file) } catch (error) { if (error.code !== 'ENOENT') throw error }
  }
  rmdirSync(scratch)
}

function mean(rows, key) {
  const values = rows.map(row => row[key]).filter(Number.isFinite)
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null
}

const summary = Object.fromEntries([...Object.keys(categories), 'continuous', 'all-pixel-art'].map(category => {
  const group = cases.filter(row => category === 'all-pixel-art' ? row.target : row.category === category)
  const methods = ['pixilate', 'reference'].map(method => {
    const rows = group.map(row => row[method])
    return [method, {
      exact: rows.filter(row => row.exact).length,
      within1: rows.filter(row => row.within1).length,
      gridClaims: rows.filter(row => row.size !== null).length,
      knownSizeError: mean(rows, 'knownSizeError'),
      exactSubsetError: mean(rows.filter(row => row.exact), 'knownSizeError'),
      exactSubsetAutoError: mean(rows, 'autoError'),
    }]
  })
  return [category, { n: group.length, ...Object.fromEntries(methods) }]
}))
if (values.out) writeFileSync(values.out, JSON.stringify({ seeds, binarySha256, synth: SYNTH_VERSION, summary, cases }, null, 2) + '\n')
console.log(JSON.stringify({ seeds, binarySha256, synth: SYNTH_VERSION, summary }, null, 2))

// From prototype/: node scripts/stroke-challenge.mjs [--identity]
// Constructed pairs isolate stroke repair from downscaling. `--identity` checks that
// the unchanged output passes every preservation case and misses every repair case.
import assert from 'node:assert/strict'
import { srgbToOklab } from '../src/lib/core/color.ts'

const scale = 3
const colors = { b: [234, 228, 211], '.': [235, 229, 211], X: [34, 47, 71], Y: [149, 62, 39], x: [47, 56, 75] }
const cases = [
  {
    name: 'continuous strand at the frame edge',
    output: ['.XX.XX.', '.......', '.......'],
    sourceTiles: [[3, 0, ['...', 'XXX', '...']]],
    repairs: [[3, 0, 'X']],
  },
  {
    name: 'intentional gap at the frame edge',
    output: ['.XX.XX.', '.......', '.......'],
    sourceTiles: [[3, 0, ['...', 'X.X', '...']]],
  },
  {
    name: 'do not split a closed ring with a new middle bar',
    output: ['.......', '.XXXXX.', '.X...X.', '.XX.XX.', '.X...X.', '.XXXXX.', '.......'],
    sourceTiles: [[3, 3, ['...', 'XXX', '...']]],
  },
  {
    name: 'reject a second background shade even when tones are close',
    output: ['.......', '.XX.XX.', '.......'],
    sourceTiles: [[3, 1, ['.b.', 'XXX', '...']]],
  },
  {
    name: 'do not seal a ring when the reducer has moved its opening',
    output: ['.......', '.XX.XX.', '.X...X.', '.XXXXX.', '.......'],
    sourceTiles: [[3, 1, ['...', 'XXX', '...']], [3, 3, ['...', 'X.X', '...']]],
  },
  {
    name: 'two simultaneous repairs cannot seal a loop together',
    output: ['.......', '.XX.XX.', '.X...X.', '.XX.XX.', '.......'],
    sourceTiles: [[3, 1, ['...', 'XXX', '...']], [3, 3, ['...', 'XXX', '...']], [1, 2, ['XXX', '...', 'XXX']]],
  },
  {
    name: 'open arch with tips connected only around the far side',
    output: ['.......', '.XXXXX.', '.X...X.', '.X...X.', '.XX.XX.', '.......'],
    sourceTiles: [[3, 4, ['...', 'X.X', '...']]],
  },
  {
    name: 'preserve a one-cell hole',
    output: ['.....', '.XXX.', '.X.X.', '.XXX.', '.....'],
    sourceTiles: [[2, 2, ['X.X', '...', 'X.X']]],
  },
  {
    name: 'checker dither is not a single strand',
    output: ['.......', '.XX.XX.', '.......'],
    sourceTiles: [[3, 1, ['X.X', '.X.', 'X.X']]],
  },
  {
    name: 'occlusion by a separate stroke',
    output: ['...Y...', '.XXYXX.', '...Y...'],
    sourceTiles: [[3, 1, ['.Y.', 'XYX', '.Y.']]],
  },
  {
    name: 'a close shade filling the break is not evidence of ink',
    output: ['.......', '.XX.XX.', '.......'],
    sourceTiles: [[3, 1, ['...', 'XxX', '...']]],
  },
  {
    name: 'a noisy fork may not claim a bridge',
    output: ['.......', '.XX.XX.', '.......'],
    sourceTiles: [[3, 1, ['.Y.', 'XXX', '...']]],
  },
  {
    name: 'continuous thin stroke',
    output: ['.......', '.XX.XX.', '.......'],
    sourceTiles: [[3, 1, ['...', 'XXX', '...']]],
    repairs: [[3, 1, 'X']],
  },
  {
    name: 'deliberate break with identical coarse anchors',
    output: ['.......', '.XX.XX.', '.......'],
  },
  {
    name: 'facing tips with a one-source-pixel break',
    output: ['.......', '.XX.XX.', '.......'],
    sourceTiles: [[3, 1, ['...', 'X.X', '...']]],
  },
  {
    name: 'parallel strokes with a clear gutter',
    output: ['.......', '.XXXXX.', '.......', '.XXXXX.', '.......'],
  },
  {
    name: 'continuous stroke beside a broken parallel stroke',
    output: ['.......', '.XX.XX.', '.......', '.XX.XX.', '.......'],
    sourceTiles: [[3, 1, ['...', 'XXX', '...']]],
    repairs: [[3, 1, 'X']],
  },
  {
    name: 'straight transparent slit between opaque strokes',
    output: ['_______', '_XX_XX_', '_XX_XX_', '_______'],
    sourceTiles: [[3, 1, ['___', 'X_X', '___']]],
  },
  {
    name: 'thin continuous stroke on transparency',
    output: ['_______', '_XX_XX_', '_______'],
    sourceTiles: [[3, 1, ['___', 'XXX', '___']]],
    repairs: [[3, 1, 'X']],
  },
  {
    name: 'disconnected one-pixel dots with a stray source speck',
    output: ['.......', '..X.X..', '.......'],
    sourceTiles: [[3, 1, ['.X.', '...', '...']]],
  },
  {
    name: 'inside of a clean right-angle corner',
    output: ['......', '.XXXX.', '.X....', '.X....', '......'],
    sourceTiles: [[2, 2, ['..X', '...', '...']]],
  },
  {
    // The anchors already touch diagonally. Filling this creates a doubled corner.
    name: 'preserve an already 8-connected turn',
    output: ['......', '..XXX.', '.X....', '.X....', '......'],
    sourceTiles: [[1, 1, ['...', '.XX', '.X.']]],
  },
  {
    name: 'preserve an intentional diagonal corner',
    output: ['......', '..XXX.', '.X....', '.X....', '......'],
  },
  {
    name: 'sloped stroke with unique support in the lower row',
    output: ['.....', '.X...', '...X.', '.....'],
    sourceTiles: [[2, 1, ['...', '...', 'X..']], [2, 2, ['.XX', '...', '...']]],
    repairs: [[2, 2, 'X']],
  },
  {
    name: 'opposed corners whose source tips miss off axis',
    output: ['..X....', '..X.X..', '....X..', '.......'],
    sourceTiles: [[3, 1, ['X..', '...', '..X']]],
  },
  {
    name: 'symmetric pair of disconnected diagonals',
    output: ['.......', '..X.X..', '.X...X.', '.......'],
    sourceTiles: [[3, 1, ['.X.', '...', '...']]],
  },
  {
    name: 'isolated anti-alias flecks near both same-color anchors',
    output: ['.......', '.XX.XX.', '.......'],
    sourceTiles: [[3, 1, ['x..', '...', '..x']]],
  },
  {
    name: 'different-color tips with competing source evidence',
    output: ['.......', '.XX.YY.', '.......'],
    sourceTiles: [[3, 1, ['X..', '...', '..Y']]],
  },
  {
    name: 'continuous thin stroke across two omitted cells',
    output: ['........', '.XX..XX.', '........'],
    sourceTiles: [[3, 1, ['...', 'XXX', '...']], [4, 1, ['...', 'XXX', '...']]],
    repairs: [[3, 1, 'X'], [4, 1, 'X']],
  },
  {
    name: 'two-pixel dash with separated marks in both gaps',
    output: ['........', '.XX..XX.', '........'],
    sourceTiles: [[3, 1, ['...', 'X.X', '...']], [4, 1, ['...', 'X.X', '...']]],
  },
]

const orientations = [
  ['original', false, false, false],
  ['mirror x', false, true, false],
  ['mirror y', false, false, true],
  ['rotate 180', false, true, true],
  ['transpose', true, false, false],
  ['rotate 90', true, true, false],
  ['rotate 270', true, false, true],
  ['reflect anti-diagonal', true, true, true],
]

function orient(rows, [, transpose, flipX, flipY]) {
  const grid = transpose ? Array.from(rows[0], (_, x) => rows.map((row) => row[x])) : rows.map((row) => Array.from(row))
  if (flipX) for (const row of grid) row.reverse()
  if (flipY) grid.reverse()
  return grid
}

function indexed(rows, keys) {
  const rgb = Uint8Array.from(keys.flatMap((key) => colors[key]))
  const palette = new Float32Array(rgb.length)
  for (let i = 0; i < rgb.length; i += 3) srgbToOklab(rgb[i], rgb[i + 1], rgb[i + 2], palette, i)
  const index = Int16Array.from(rows.flat(), (key) => {
    if (key === '_') return -1
    const entry = keys.indexOf(key)
    assert(entry >= 0, `unknown fixture color ${key}`)
    return entry
  })
  return { w: rows[0].length, h: rows.length, index, palette, rgb }
}

function fixture(testCase, orientation) {
  const { output, sourceTiles = [], repairs = [] } = testCase
  assert(output.every((row) => row.length === output[0].length), 'ragged output fixture')
  const source = output.flatMap((row) => Array.from({ length: scale }, () =>
    Array.from(row, (key) => key.repeat(scale)).join('').split('')))
  for (const [x, y, rows] of sourceTiles) {
    assert.equal(rows.length, scale)
    for (let dy = 0; dy < scale; dy++) {
      assert.equal(rows[dy].length, scale)
      source[y * scale + dy].splice(x * scale, scale, ...rows[dy])
    }
  }
  const expected = output.map((row) => Array.from(row))
  for (const [x, y, key] of repairs) {
    assert.notEqual(expected[y][x], key)
    expected[y][x] = key
  }
  // The reduction stage keeps one palette, including entries lost in the coarse output.
  const keys = Object.keys(colors).filter((key) => source.some((row) => row.includes(key)))
  return {
    source: indexed(orient(source, orientation), keys),
    output: indexed(orient(output, orientation), keys),
    expected: indexed(orient(expected, orientation), keys).index,
    keys,
  }
}

const args = process.argv.slice(2)
assert(args.length === 0 || (args.length === 1 && args[0] === '--identity'), 'usage: node scripts/stroke-challenge.mjs [--identity]')
const identity = args[0] === '--identity'
const repair = identity ? (_source, output) => output.index.slice() : (await import('../src/lib/core/stroke.ts')).repair
assert.equal(typeof repair, 'function', 'stroke.ts must export repair')

// An 11×9 strand crosses the exact boundary between rows in the 3×4 output.
// A center-sample tie used to pick the bottom row under both reflections.
for (const orientation of orientations) {
  const source = Array.from({ length: 9 }, () => Array(11).fill('.'))
  for (let x = 0; x < 11; x++) source[x < 4 ? 3 : x < 7 ? 4 : 5][x] = 'X'
  const output = indexed(orient(['...', 'X..', '..X', '...'], orientation), ['.', 'X'])
  assert.deepEqual(repair(indexed(orient(source, orientation), ['.', 'X']), output), output.index, orientation[0])
}

// Shrinking along just one axis can also lose the middle of a strand.
for (const orientation of orientations) {
  const output = indexed(orient(['.....', '.X.X.', '.....'], orientation), ['.', 'X'])
  const input = indexed(orient(['...............', '...XXXXXXXXX...', '...............'], orientation), ['.', 'X'])
  const target = indexed(orient(['.....', '.XXX.', '.....'], orientation), ['.', 'X'])
  assert.deepEqual(repair(input, output), identity ? output.index : target.index, orientation[0])
}

let preservationPasses = 0
let repairPasses = 0
let identityMisses = 0
let failed = 0
for (const testCase of cases) {
  const failures = []
  const needsRepair = Boolean(testCase.repairs)
  for (const orientation of orientations) {
    const [label] = orientation
    try {
      const { source, output, expected, keys } = fixture(testCase, orientation)
      const beforeSource = structuredClone(source)
      const beforeOutput = structuredClone(output)
      const actual = repair(source, output)
      assert(actual instanceof Int16Array, 'repair must return an Int16Array')
      assert.equal(actual.length, expected.length, 'repair changed the number of cells')
      assert(actual.buffer !== output.index.buffer && actual.buffer !== source.index.buffer, 'repair must return a fresh index array')
      assert.deepEqual(source, beforeSource, 'repair mutated the source')
      assert.deepEqual(output, beforeOutput, 'repair mutated the output')
      if (identity && needsRepair) {
        assert.deepEqual(actual, beforeOutput.index)
        assert.notDeepEqual(actual, expected, 'identity unexpectedly repaired this fixture')
        identityMisses++
        continue
      }
      const display = (key) => key === -1 ? '_' : (keys[key] ?? `index ${key}`)
      const changes = []
      for (let i = 0; i < actual.length; i++) {
        if (actual[i] === expected[i]) continue
        const kind = expected[i] === beforeOutput.index[i] ? 'unexpected edit' : 'missed repair'
        changes.push(`${kind} at (${i % output.w},${Math.floor(i / output.w)}): expected ${display(expected[i])}, got ${display(actual[i])}`)
      }
      assert(changes.length === 0, changes.join('; '))
      if (needsRepair) repairPasses++
      else preservationPasses++
    } catch (error) {
      failures.push(`  ${label}: ${error.message}`)
    }
  }
  if (failures.length) {
    failed += failures.length
    console.error(`${testCase.name} (${failures.length}/${orientations.length} failed)\n${failures.join('\n')}`)
  }
}
console.log(`${cases.length * orientations.length} trials: ${preservationPasses} preserved, ${repairPasses} repaired, ${failed} failed${identity ? `, ${identityMisses} expected identity misses` : ''}`)
if (failed) process.exitCode = 1

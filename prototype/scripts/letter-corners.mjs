// Compare Clean against the pre-change engine in memory. Run from prototype/
// with Node 24 and the local history containing the reference revision.
import { execFileSync } from 'node:child_process'
import { registerHooks } from 'node:module'
import assert from 'node:assert/strict'
import { editorCandidates } from '../src/lib/core/pipeline.ts'
import { degrade } from '../test/synth.js'

const revision = '220b331'
const hook = registerHooks({
  resolve(name, context, next) {
    const result = next(name, context)
    if (context.parentURL?.endsWith('?reference') && result.url.includes('/core/')) result.url += '?reference'
    return result
  },
  load(url, context, next) {
    if (!url.endsWith('?reference')) return next(url, context)
    const file = new URL(url).pathname.split('/core/')[1]
    const source = execFileSync('git', ['show', revision + ':prototype/src/lib/core/' + file], { encoding: 'utf8' })
    return { format: 'module-typescript', source, shortCircuit: true }
  },
})
const previous = await import('../src/lib/core/pipeline.ts?reference').finally(() => hook.deregister())

// A small face, visor and nameplate keep the palette and grid inference realistic.
const data = new Uint8ClampedArray(32 * 32 * 4)
const sprite = { width: 32, height: 32, data }
function rect(x, y, width, height, rgb) {
  for (let j = y; j < y + height; j++) for (let i = x; i < x + width; i++) data.set([...rgb, 255], (32 * j + i) * 4)
}
const outline = [40, 30, 30], light = [250, 240, 120]
rect(0, 0, 32, 32, [180, 200, 230])
rect(4, 3, 12, 12, outline)
rect(5, 4, 10, 10, [230, 180, 140])
for (const x of [7, 12]) rect(x, 7, 1, 1, outline)
rect(8, 11, 4, 1, outline)
rect(17, 3, 12, 10, [60, 60, 70])
rect(19, 7, 8, 1, light)
rect(26, 10, 1, 1, light)
rect(2, 18, 28, 11, [240, 240, 240])
// Three-bit rows of A, B, 8, O, E and H.
const glyphs = [[2,5,7,5,5], [6,5,6,5,6], [7,5,7,5,7], [7,5,5,5,7], [7,4,7,4,7], [5,5,7,5,5]]
glyphs.forEach((rows, i) => rows.forEach((bits, y) => {
  for (let x = 0; x < 3; x++) if (bits & (4 >> x)) rect(4 + 4 * i + x, 21 + y, 1, 1, [30, 30, 90])
}))

const presets = ['gpt-image-like', 'gemini-like', 'jpeg-heavy', 'drift-heavy', 'mixel-detail', 'smooth-noisy-bilinear', 'nonint-nn', 'bilinear-x8.37']
const ink = (pixels, p) => pixels[p * 4] < 100
for (const base of [1, 127]) {
  let recovered = 0, lost = 0, shifted = 0
  for (const preset of presets) for (let seed = base; seed < base + 6; seed++) {
    const { img } = degrade(sprite, preset, seed)
    const render = run => run(img, { targetW: 32, targetH: 32 }).candidates.find(c => c.id === 'clean').image.data
    const before = render(previous.editorCandidates), after = render(editorCandidates)
    // Determine registration from the old output only. Use the same offset for both.
    let shift = 0, best = Infinity
    for (const dx of [0, -1, 1]) {
      let errors = 0
      for (let y = 21; y <= 25; y++) for (let x = 4; x <= 26; x++) {
        if (ink(data, y * 32 + x) !== ink(before, y * 32 + x + dx)) errors++
      }
      if (errors < best) { best = errors; shift = dx }
    }
    if (shift) shifted++
    for (let y = 18; y <= 28; y++) for (let x = 2; x <= 29; x++) {
      const p = y * 32 + x

      if (ink(before, p) === ink(after, p)) continue
      if (ink(after, p) === ink(data, p - shift)) recovered++
      else lost++
    }
  }
  console.log({ base, cases: presets.length * 6, shifted, recovered, lost })
  assert.equal(lost, 0)
  assert(recovered > 0)
}

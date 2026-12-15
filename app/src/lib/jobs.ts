import type { Job, Reply, Candidate } from './types.ts'
import type { DecodedImage } from '$engine/decode.ts'
import type { Options } from '$engine/core/types.ts'
interface ErrorDetails { code?: string; message?: string }
// Worker job handler (spec §9), pure enough to run in Node tests: decode once, cache, analyse, convert,
// export. The engine is imported in place from the prototype ($engine); nothing here changes pixels.
import { decodeImage, encodePng, sniffFormat } from '$engine/decode.ts'
import { analyze, canonicalHash, convert, editorCandidates, originalStyle, PixilateError } from '$engine/core/pipeline.ts'
import { around, cutStyle, drawnBox, gridTimes } from './crop.ts'
import { cropSize } from './opts.ts'
import { upscale } from './geometry.ts'

function decodeCode(e: ErrorDetails | null, u8: Uint8Array) {
  if (/Image too large/.test((e as ErrorDetails)?.message!)) return 'decode-too-large'
  const f = sniffFormat(u8) // magic bytes only: a renamed text file is 'other', not the MIME hint
  return f === 'png' || f === 'jpeg' ? 'decode-damaged' : 'decode-unsupported'
}

async function pack({ id, image, report, cut }: ReturnType<typeof originalStyle> & { cut?: number[] }): Promise<Candidate> {
  const png = encodePng(image).slice()
  const hash = globalThis.crypto?.subtle ? await canonicalHash(image) : null
  return { id, width: image.width, height: image.height, rgba: image.data, png, hash, report, cut }
}

/** One handler per worker; it keeps the decoded image between messages. post(msg, transfer?) replies. */
export function createJobs() {
  let ready: Promise<{ u8: Uint8Array; img: DecodedImage["img"]; meta: Omit<DecodedImage, "img"> }> | null = null // Promise<{ u8, img, meta }>

  return async function handle(msg: Job, post: (reply: Reply, transfer?: Transferable[]) => void) {
    const { type, jobId } = msg
    try {
      if (type === 'open') {
        const u8 = new Uint8Array(msg.bytes)
        ready = decodeImage(u8, msg.mime).then(
          ({ img, format, decode, strict, orientation, warnings }) => ({ u8, img, meta: { format, decode, strict, orientation, warnings } }),
          (e) => { throw Object.assign(new Error(e?.message ?? String(e)), { code: decodeCode(e, u8) }) })
        ready.catch(() => {}) // a convert awaiting it reports the error
        if (!msg.analyze) return
        const { img, meta } = await ready
        const d = img.data
        let hasAlpha = false
        for (let p = 3; p < d.length && !hasAlpha; p += 4) hasAlpha = d[p] < 255
        const a = analyze(img, {}, u8)
        const original = await pack(originalStyle(img, meta))
        // An animated <img> would compare unrelated frames. Only these inputs need a still.
        const still = meta.warnings.some(w => w.startsWith('animated '))
          ? new Blob([original.png], { type: 'image/png' }) : undefined
        return post({ type: 'analysis', jobId, still, width: img.width, height: img.height, format: meta.format, decode: meta.decode, warnings: meta.warnings, hasAlpha, original, ...a }, [original.rgba.buffer, original.png.buffer])
      }
      if (type === 'convert') {
        if (!ready) throw Object.assign(new Error('no image open'), { code: 'invalid-input' })
        const { u8, img, meta } = await ready
        let opts: Options = { ...msg.opts, ...meta }, frame: number[] | undefined
        if (msg.crop) opts.trim = false
        let res = editorCandidates(img, opts, u8), styles: (typeof res.candidates[number] & { cut?: number[] })[] = res.candidates
        if (msg.crop) {
          const { grid, exact } = msg.crop, whole = [opts.targetW!, opts.targetH!], k = gridTimes(whole, grid)
          // Each style ends where its own drawing ends: a row may hold only an outline that one style keeps.
          const cuts = styles.map((s) => {
            const cut = drawnBox(s.image, k || 1)
            return cut && exact && (cut[2] - cut[0] !== exact[0] || cut[3] - cut[1] !== exact[1]) ? null : cut
          }), found = cuts.filter((c) => !!c)
          let trimmed: typeof res | undefined
          if (found.length < styles.length) { // a chosen size the cut misses, or a drawing too faint for one opaque pixel: the engine's own Trim
            opts = { ...opts, trim: msg.opts.trim }
            const [targetW, targetH] = exact ?? cropSize(whole, [img.width, img.height], grid, convert(img, opts, u8).report.trim)
            trimmed = editorCandidates(img, { ...opts, targetW, targetH }, u8)
          }
          if (found.length) {
            // the drawing in squares: the cut itself, or that of the picture at its grid size
            const own = !k && grid ? drawnBox(convert(img, { ...opts, trim: false, targetW: grid.cols, targetH: grid.rows }, u8).image) : null
            const done = new Map()
            styles = styles.flatMap((s, i) => {
              const cut = cuts[i]
              if (!cut) return trimmed!.candidates.filter((c) => c.id === s.id)
              const cells = k ? [(cut[2] - cut[0]) / k, (cut[3] - cut[1]) / k] : own ? [own[2] - own[0], own[3] - own[1]] : undefined
              return { ...cutStyle(s, cut, cells, img.width, img.height, done), cut }
            })
            if (!exact) frame = around(found)
          } else { res = trimmed!; styles = res.candidates }
        }
        const candidates: Candidate[] = [], transfer: Transferable[] = []
        for (const style of styles) {
          const shared = candidates.find(c => c.rgba === style.image.data)
          if (shared) {
            candidates.push({ ...shared, id: style.id, report: style.report })
            continue
          }
          const c = await pack(style)
          candidates.push(c)
          transfer.push(c.rgba.buffer, c.png.buffer)
        }
        return post({ type: 'result', jobId, frame, candidates, recommended: res.recommended, recommendation: res.recommendation, alias: res.alias, analysis: res.analysis, failed: res.failed }, transfer)
      }
      if (type === 'export') {
        const { rgba, width, height, scale } = msg
        if (![width, height, scale].every((n) => Number.isInteger(n) && n > 0) ||
            width * scale > 4096 || height * scale > 4096 || rgba.length !== width * height * 4) {
          throw new PixilateError('invalid-input', 'invalid PNG dimensions, scale or pixel count')
        }
        const png = encodePng({ width: width * scale, height: height * scale, data: upscale(rgba, width, height, scale) }).slice()
        return post({ type: 'png', jobId, png }, [png.buffer])
      }
      throw new Error(`unknown message ${type}`)
    } catch (e) {
      post({ type: 'error', jobId, code: (e as ErrorDetails)?.code ?? null, message: (e as ErrorDetails)?.message ?? String(e) })
    }
  }
}

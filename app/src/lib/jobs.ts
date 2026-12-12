import type { Job, Reply, Candidate } from './types.ts'
import type { DecodedImage } from '$engine/decode.ts'
interface ErrorDetails { code?: string; message?: string }
// Worker job handler (spec §9), pure enough to run in Node tests: decode once, cache, analyse, convert,
// export. The engine is imported in place from the prototype ($engine); nothing here changes pixels.
import { decodeImage, encodePng, sniffFormat } from '$engine/decode.ts'
import { analyze, canonicalHash, convertCandidates, PixilateError } from '$engine/core/pipeline.ts'
import { upscale } from './geometry.ts'

function decodeCode(e: ErrorDetails | null, u8: Uint8Array) {
  if (/Image too large/.test((e as ErrorDetails)?.message!)) return 'decode-too-large'
  const f = sniffFormat(u8) // magic bytes only: a renamed text file is 'other', not the MIME hint
  return f === 'png' || f === 'jpeg' ? 'decode-damaged' : 'decode-unsupported'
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
        // An animated <img> would compare unrelated frames. Only these inputs need a still.
        const still = meta.warnings.some(w => w.startsWith('animated '))
          ? new Blob([encodePng(img).slice()], { type: 'image/png' }) : undefined
        return post({ type: 'analysis', jobId, still, width: img.width, height: img.height, format: meta.format, decode: meta.decode, warnings: meta.warnings, hasAlpha, ...a })
      }
      if (type === 'convert') {
        if (!ready) throw Object.assign(new Error('no image open'), { code: 'invalid-input' })
        const { u8, img, meta } = await ready
        const res = convertCandidates(img, { ...msg.opts, ...meta }, u8)
        const candidates: Candidate[] = [], transfer: Transferable[] = []
        for (const { id, image, report } of res.candidates) {
          const png = encodePng(image).slice() // own buffer, exact length
          // the hash needs crypto.subtle, which plain-HTTP pages (a phone on the LAN) lack: then null, shown as unavailable
          const hash = globalThis.crypto?.subtle ? await canonicalHash(image) : null
          candidates.push({ id, width: image.width, height: image.height, rgba: image.data, png, hash, report })
          transfer.push(image.data.buffer, png.buffer)
        }
        return post({ type: 'result', jobId, candidates, recommended: res.recommended, recommendation: res.recommendation, alias: res.alias, analysis: res.analysis, failed: res.failed }, transfer)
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

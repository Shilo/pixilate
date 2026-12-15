import type { CropJob, Job, Reply } from './types.ts'
import type { Options } from '$engine/core/types.ts'
declare global { var __pixilatePosts: string[] | undefined }
// Main-thread job control (spec §9): one long-lived worker that caches the decode; a newer job always wins.
// Cancelling a busy job terminates the worker, so the next job re-decodes (hundreds of ms on big
// photos, INFERRED); the upgrade path is cooperative cancel points in the engine.
const DEV = import.meta.env?.DEV
const spawnWorker = () => new Worker(new URL('../worker.ts', import.meta.url), { type: 'module' })

/** onReply(msg) gets only the latest job's reply; onFail() reports an interrupted job once. */
export function createClient({ onReply, onFail }: { onReply: (reply: Reply) => void; onFail: () => void }) {
  let worker: Worker | null = null, busy = false, bytes: ArrayBuffer | null = null, mime = '', latest = 0, t0 = 0

  function stop() {
    worker?.terminate()
    worker = null
    busy = false
  }

  function fail() {
    const interrupted = busy
    stop()
    if (interrupted) onFail()
  }

  function post(msg: Job, transfer: Transferable[] = []) {
    if (DEV) (globalThis.__pixilatePosts ??= []).push(msg.type) // spied by the browser checks (F3, F8)
    worker!.postMessage(msg, transfer)
  }

  function spawn() {
    const w = (worker = spawnWorker())
    w.onmessage = ({ data }: MessageEvent<Reply>) => {
      if (w !== worker || !busy || data.jobId !== latest) return
      busy = false
      if (DEV) console.debug(`${data.type === 'analysis' ? 'analysis' : 'convert'} ms`, Math.round(performance.now() - t0))
      onReply(data)
    }
    w.onerror = w.onmessageerror = (e: Event) => {
      e.preventDefault?.()
      if (w === worker) fail()
    }
  }

  function start(opts?: Options, crop?: CropJob) {
    if (!opts || busy) stop()
    busy = true
    t0 = performance.now()
    try {
      if (!worker) {
        spawn()
        const copy = bytes!.slice(0)
        post({ type: 'open', jobId: ++latest, bytes: copy, mime, analyze: !opts }, [copy])
      }
      if (opts) post({ type: 'convert', jobId: ++latest, opts, crop })
    } catch {
      // Worker construction and postMessage can also fail synchronously.
      fail()
    }
  }

  return {
    /** A new image: terminate, spawn, analyse. The caller keeps `buf`; each spawn sends a copy. */
    open(buf: ArrayBuffer, type: string) {
      bytes = buf; mime = type
      start()
    },
    convert(opts: Options, crop?: CropJob) {
      start(opts, crop)
    },
    /** Back to earlier bytes (a failed open restores the previous image); the next job re-decodes them. */
    restore(buf: ArrayBuffer, type: string) {
      stop()
      bytes = buf; mime = type
    },
    stop,
    clear() {
      stop()
      bytes = null
      mime = ''
    },
    /** One-shot export worker: nearest-neighbour ×scale and PNG encode, off the main thread. */
    async exportPng(rgba: Uint8ClampedArray, width: number, height: number, scale: number) {
      const w = spawnWorker(), t = performance.now()
      return new Promise<Uint8Array<ArrayBuffer>>((resolve, reject) => {
        w.onmessage = ({ data }: MessageEvent<Extract<Reply, { type: 'png' | 'error' }>>) => {
          if (DEV) console.debug('export ms', Math.round(performance.now() - t))
          data.type === 'png' ? resolve(data.png) : reject(new Error(data.message))
        }
        w.onerror = (e) => {
          e.preventDefault?.()
          reject(new Error(e.message || 'export failed'))
        }
        w.onmessageerror = () => reject(new Error('export failed'))
        const copy = rgba.slice()
        w.postMessage({ type: 'export', jobId: 0, rgba: copy, width, height, scale } satisfies Job, [copy.buffer])
      }).finally(() => w.terminate())
    },
  }
}

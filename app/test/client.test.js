// Job control (spec §9) with a stand-in Worker: stale replies are dropped, a busy worker is replaced
// (re-opened without analysis, then the convert), a failed open is recovered, and a dead worker is reported.
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { createClient } from '../src/lib/client.ts'

let workers
class FakeWorker {
  constructor() { this.sent = []; this.dead = false; workers.push(this) }
  postMessage(m, transfer) { this.sent.push(structuredClone(m, { transfer })) }
  terminate() { this.dead = true }
  reply(m) { this.onmessage?.({ data: m }) }
}
beforeEach(() => { workers = []; vi.stubGlobal('Worker', FakeWorker) })
afterEach(() => vi.unstubAllGlobals())

function setup() {
  const got = [], failed = []
  const c = createClient({ onReply: (m) => got.push(m), onFail: () => failed.push(1) })
  return { c, got, failed }
}
const buf = () => new Uint8Array([1, 2, 3]).buffer

test('open analyses; only the latest job is delivered', () => {
  const { c, got } = setup()
  c.open(buf(), 'image/png')
  const w = workers[0], open = w.sent[0]
  expect(open).toMatchObject({ type: 'open', analyze: true })
  w.reply({ type: 'analysis', jobId: open.jobId })
  expect(got).toHaveLength(1)
  c.convert({ targetW: 8 })
  const conv = w.sent[1]
  expect(workers).toHaveLength(1) // idle worker reused
  w.reply({ type: 'result', jobId: conv.jobId - 1 }) // stale
  expect(got).toHaveLength(1)
  w.reply({ type: 'result', jobId: conv.jobId })
  expect(got.map((m) => m.type)).toEqual(['analysis', 'result'])
})

test('a convert while busy replaces the worker and re-opens without analysis', () => {
  const { c, got } = setup()
  c.open(buf(), 'image/png')
  workers[0].reply({ type: 'analysis', jobId: workers[0].sent[0].jobId })
  c.convert({ targetW: 8 })
  c.convert({ targetW: 16 }) // first still running
  expect(workers[0].dead).toBe(true)
  const w2 = workers[1]
  expect(w2.sent.map((m) => [m.type, m.analyze])).toEqual([['open', false], ['convert', undefined]])
  expect(w2.sent[1].opts).toEqual({ targetW: 16 })
  workers[0].reply({ type: 'result', jobId: workers[0].sent[1].jobId }) // the dead worker's late reply
  expect(got).toHaveLength(1)
})

test('restore re-arms earlier bytes; the next job decodes them', () => {
  const { c } = setup()
  const a = buf()
  c.open(a, 'image/png')
  c.restore(new Uint8Array([9]).buffer, 'image/jpeg')
  expect(workers[0].dead).toBe(true)
  c.convert({ targetW: 8 })
  const w = workers[1]
  expect(w.sent[0]).toMatchObject({ type: 'open', analyze: false, mime: 'image/jpeg' })
  expect(new Uint8Array(w.sent[0].bytes)).toEqual(new Uint8Array([9]))
})

test('a worker that dies before replying is reported once', () => {
  const { c, failed } = setup()
  c.open(buf(), 'image/png')
  workers[0].onerror({ preventDefault() {} })
  expect(failed).toHaveLength(1)
})

test('failure on a reused worker ends only the pending job and a retry reopens the image', () => {
  const { c, got, failed } = setup()
  c.open(buf(), 'image/png')
  const w = workers[0]
  w.reply({ type: 'analysis', jobId: w.sent[0].jobId })
  c.convert({ targetW: 8 })
  w.onerror({})
  w.onerror({})
  w.reply({ type: 'result', jobId: w.sent[1].jobId })
  expect(failed).toHaveLength(1)
  expect(w.dead).toBe(true)
  expect(got).toHaveLength(1)
  c.convert({ targetW: 16 })
  expect(workers[1].sent[0]).toMatchObject({ type: 'open', analyze: false, bytes: buf() })
  expect(workers[1].sent[1]).toMatchObject({ type: 'convert', opts: { targetW: 16 } })
})

test('a duplicate reply or a late error after stop cannot replace the displayed result', () => {
  const { c, got, failed } = setup()
  c.open(buf(), 'image/png')
  const w = workers[0], analysis = { type: 'analysis', jobId: w.sent[0].jobId }
  w.reply(analysis)
  w.reply(analysis)
  c.convert({ targetW: 8 })
  c.stop()
  w.onerror({})
  w.reply({ type: 'result', jobId: w.sent[1].jobId })
  expect(got).toEqual([analysis])
  expect(failed).toEqual([])
})

test('worker construction and message errors report failure and allow a fresh open', () => {
  const { c, failed } = setup()
  vi.stubGlobal('Worker', class { constructor() { throw new Error('worker blocked') } })
  c.open(buf(), 'image/png')
  expect(failed).toHaveLength(1)
  vi.stubGlobal('Worker', FakeWorker)
  c.open(buf(), 'image/png')
  workers[0].onmessageerror({})
  expect(workers[0].dead).toBe(true)
  expect(failed).toHaveLength(2)
})

test('synchronous post failures retire the worker for conversion and export', async () => {
  const { c, failed } = setup()
  vi.stubGlobal('Worker', class extends FakeWorker { postMessage() { throw new Error('post failed') } })
  c.restore(buf(), 'image/png')
  c.convert({ targetW: 8 })
  expect(failed).toHaveLength(1)
  expect(workers[0].dead).toBe(true)
  await expect(c.exportPng(new Uint8ClampedArray(4), 1, 1, 2)).rejects.toThrow('post failed')
  expect(workers[1].dead).toBe(true)
})

test('export owns a copy and settles independently of the current conversion', async () => {
  const { c, failed } = setup()
  c.open(buf(), 'image/png')
  const pixels = new Uint8ClampedArray([1, 2, 3, 255])
  const png = new Uint8Array([1, 2])
  const first = c.exportPng(pixels, 1, 1, 2)
  expect(pixels.byteLength).toBe(4)
  pixels[0] = 99
  expect(workers[1].sent[0].rgba[0]).toBe(1)
  workers[1].reply({ type: 'png', jobId: 0, png })
  await expect(first).resolves.toEqual(png)
  const second = c.exportPng(pixels, 1, 1, 2)
  workers[2].onmessageerror({})
  await expect(second).rejects.toThrow()
  expect(workers.map((w) => w.dead)).toEqual([false, true, true])
  expect(failed).toEqual([])
})

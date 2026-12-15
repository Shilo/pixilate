import type { analyze, convert, convertCandidates } from '$engine/core/pipeline.ts'
import type { Options } from '$engine/core/types.ts'

export type Report = ReturnType<typeof convert>['report']
export type Recommendation = ReturnType<typeof convertCandidates>['recommendation']
export interface Size {
  w: number | null
  h: number | null
  lock: boolean
  fit: NonNullable<Options['fit']>
  source: string | null
  chip: string | null
  derived: 'w' | 'h' | null
  /** Crop empty space is on and nothing was edited since: w x h is the cropped part of this whole-picture size. */
  whole?: { w: number; h: number; source: string | null; chip: string | null; fixed?: boolean } | null // fixed: w x h was chosen itself, so it must come out exactly
}
export interface Tools { background: boolean; trim: boolean; colors: 'auto' | number }
export interface GridOverride { cols: number; rows: number }
/** The target in the options is for the whole picture: convert it and cut its empty space off. */
export interface CropJob { grid: GridOverride | null; exact?: number[] | null }
export interface Settings { size: Size; tools: Tools; grid: GridOverride | null; key: string }
export interface OpenFile { sample: string | null; name: string | null; base: string; bytes: ArrayBuffer; mime: string; url: string }
export interface Candidate {
  id: string
  width: number
  height: number
  rgba: Uint8ClampedArray
  png: Uint8Array<ArrayBuffer>
  hash: string | null
  report: Report
  cut?: number[] // Crop empty space: [x0, y0, x1, y1] of this picture in the whole one's output pixels
}
export interface Info extends ReturnType<typeof analyze> {
  type: 'analysis'
  jobId: number
  width: number
  height: number
  format: string
  decode: string
  warnings: string[]
  hasAlpha: boolean
  original: Candidate
  still?: Blob
}
export interface ResultReply extends Omit<ReturnType<typeof convertCandidates>, 'candidates'> {
  type: 'result'
  jobId: number
  frame?: number[] // [x0, y0, x1, y1] around the cuts of all styles, in the whole picture's output pixels
  candidates: Candidate[]
}
export interface Result extends ResultReply { settings: Settings }
export interface ErrorReply { type: 'error'; jobId: number; code: string | null; message: string }
export interface PngReply { type: 'png'; jobId: number; png: Uint8Array<ArrayBuffer> }
export type Reply = Info | ResultReply | ErrorReply | PngReply
export type Job =
  | { type: 'open'; jobId: number; bytes: ArrayBuffer; mime: string; analyze: boolean }
  | { type: 'convert'; jobId: number; opts: Options; crop?: CropJob }
  | { type: 'export'; jobId: number; rgba: Uint8ClampedArray; width: number; height: number; scale: number }
export type Status = 'empty' | 'analysing' | 'needs' | 'converting' | 'result' | 'failed'
export interface Previous {
  sourceGrid: boolean; zoom: number | null; mode: View; showGrid: boolean; openSection: string | null
  error: { code: string | null; message: string } | null; refusedBackground: Report['background'] | null
  file: OpenFile; info: Info | null; start: Size | null
  size: Size; tools: Tools; grid: GridOverride | null; gridOpen: boolean; presetsOpen: boolean; result: Result | null; chosen: string | null; status: Status
}
export type Zoom = (direction: number, value?: number | null) => void
export type View = 'before' | 'after' | 'split' | 'loop'

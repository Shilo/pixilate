import type { Report, Recommendation, Info, GridOverride } from './types.ts'
import { t, currentLocale, type MessageKey } from './i18n.ts'

// Keep engine identifiers stable. Only the labels and explanations are translated.
export const BANNED = ['route', 'raster', 'quantize', 'lattice', 'period', 'factorization', 'alpha', 'profile', 'candidate']
export const MAX = 1024
export const dims = (w: number | null | undefined, h: number | null | undefined) => `${w} × ${h}`
export const srDims = (width: number | null | undefined, height: number | null | undefined) => t('srDims', { width, height })

// Resolve collections on access so a language change updates an open menu or dialog.
export const T = {
  app: 'Pixilate',
  get samples() {
    return {
      lighthouse: t('samples_lighthouse'), cat: t('samples_cat'), island: t('samples_island'),
      potion: t('samples_potion'), lake: t('samples_lake'),
    }
  },
  get guide() {
    return [
      [t('guideOpenTitle'), t('guideOpen')],
      [t('guideSizeTitle'), t('guideSize')],
      [t('guideCompareTitle'), t('guideCompare')],
      [t('guideMoveTitle'), t('guideMove')],
      [t('guideSaveTitle'), t('guideSave')],
    ]
  },
  get keyRows() {
    const mod = t('keyCtrl') + '/⌘'
    return [
      [mod + ' + O', t('keyOpen')], [mod + ' + V', t('keyPaste')], [mod + ' + S', t('keySave')],
      [mod + ' + ' + t('keyShift') + ' + C', t('keyCopy')], ['Esc', t('keyClose')], ['1–6', t('keyStyle')], ['← / →', t('keyView')],
      ['B', t('before')], ['A', t('after')], ['S', t('split')], ['L', `${t('loop')} · ${t('loopHelp')}`],
      ['G', t('grid')], ['M', t('magnifier')], [t('keyHoldName'), t('keyHold')],
      ['+ / − / 0', t('keyZoom')], [t('keyPanName'), t('keyPan')],
    ]
  },
}

// Picker and shortcut order: Pixilate's styles, the most recommended first, then the plain resizes to compare with.
export const STYLE_ORDER = ['clean', 'grid', 'smooth', 'adaptive', 'nearest', 'original'] as const
const knownStyle = (id?: string | null): id is typeof STYLE_ORDER[number] => STYLE_ORDER.some(style => style === id)
export const styleLabel = (id?: string | null) => knownStyle(id) ? t(`style_${id}`) : id ?? ''
/** Faithful without its grid says why: none was found, or the chosen size does not fit it. */
export const styleDesc = (id: string | null, route?: string | null, hasGrid = false) => id === 'grid' && route === 'raster' ? t(hasGrid ? 'gridMisfit' : 'gridFallback') : knownStyle(id) ? t(`desc_${id}`) : ''

export function reason(rec: Pick<Recommendation, 'rule' | 'evidence'> | null, gridClass?: string | null) {
  const ev = rec?.evidence ?? ''
  switch (rec?.rule) {
    case 'integer-scale': return t('reasonNearest')
    case 'exact-blocks': return t('reasonBlocks')
    case 'identity': return t('reasonIdentity')
    case 'exact': return t('reasonExact')
    case 'lost-foreground': return t('reasonLost')
    case 'no-grid': return gridClass === 'weak' ? t('reasonWeak') : t('reasonNoGrid')
    case 'manual-grid': return t('reasonManual')
    case 'grid-failed': return t('reasonFailed')
    case 'smooth-upscale-off-target': return t('reasonUpscale')
    case 'light-touch-clean': return t('reasonLight')
    case 'noisy-grid-clean': return t('reasonNoisy')
    case 'heavy-clean': return t('reasonHeavy')
    case 'own-size-clean': return t('reasonOwnSize')
    case 'weak-grid': return t('reasonWeakGrid')
    case 'grid':
      if (ev.includes('reduction')) return t('reasonSmall')
      if (ev.includes('Clean identical')) return t('reasonSame')
      if (ev.includes('d2')) return t('reasonRestore')
      return t('reasonDetail')
    default: return t('reasonFallback')
  }
}

export function cleanLine(report: Report | null) {
  const { restored = 0, ...changes } = report?.cleanup?.changed ?? {}
  const count = Object.values(changes).reduce((a, b) => a + b, 0)
  const lines = []
  if (count) lines.push(t('cleanPixels', { count }))
  if (restored) lines.push(t('restoredPixels', { count: restored }))
  return lines.join(' ') || t('cleanNone')
}

// First match wins. Only Details includes unrecognised technical warnings.
const DETAIL = 'finer detail at twice the size'
const WARN = [
  ['aspect distortion', 'warnStretch'],
  ['cover crop: kept', 'warnCrop'],
  [DETAIL, 'warnDetail'],
  ['target exceeds native resolution', 'warnBigger'],
  ['detail reduced', 'warnSmaller'],
  ['non-integer ratio', 'warnRatio'],
  ['ambiguous exact grid', 'warnAmbiguous'],
  ['weak grid evidence', 'warnWeak'],
  ["trim basis 'cells' found no", 'warnFaint'],
  ['palette capped at', 'warnPalette'],
  ['exact art quantized', 'warnMerged'],
  ['animated', 'warnAnimated'],
  ['colour metadata ignored', 'warnMetadata'],
  ['EXIF orientation', 'warnRotation'],
  // beyond the spec table: the canvas decode warning, so no engine warning reaches the UI verbatim
  ['non-strict browser decode', 'warnCompat'],
] as const
const HIDDEN = ['no reliable source grid', 'grid route refused', 'adaptive labeling skipped']
const hidden = (w: string) => w === 'approximate' || HIDDEN.some((p) => w.startsWith(p))

/** Sentence for one engine warning: mapped, null when hidden, or the raw text when unmapped. */
export function warningSentence(w: string) {
  if (hidden(w)) return null
  const key = WARN.find(([p]) => w.startsWith(p))?.[1]
  return key ? t(key) : w
}
/** Whether this size is the Double that a result's own note offers for its finer detail. */
export const showsDetail = (c: { width: number; height: number; report: Pick<Report, 'warnings'> } | null, w: number | null, h: number | null) =>
  !!c && w === 2 * c.width && h === 2 * c.height && c.report.warnings.some((note) => note.startsWith(DETAIL))
// Facts about the file that nobody can act on. Only Details lists them.
const ABOUT_FILE = ['colour metadata ignored', 'EXIF orientation', 'non-strict browser decode']
export const styleWarnings = (warnings: string[] = []) => warningSentences(warnings.filter((w) => !ABOUT_FILE.some((p) => w.startsWith(p))))
/** Every visible warning for style and image notes, deduplicated. */
export const warningSentences = (warnings: string[] = []) => [...new Set(warnings.map(warningSentence).filter(Boolean))]

const BG = [
  ['no background color', 'bgSingle'],
  ['no background estimate', 'bgSingle'],
  ['border coverage', 'bgEdges'],
  ['border color spread too high', 'bgSpread'],
  ['subject touches the border', 'bgTouches'],
  ['no subject', 'bgEmpty'],
  ['gradient surface refused', 'bgGradient'],
] as const

export function bgLine(bg: Report['background'] | null) {
  if (!bg?.mode) return null
  if (bg.applied) return t('bgRemoved', { count: bg.removed })
  const reason = bg.reason ?? 'no background estimate'
  return t(BG.find(([prefix]) => reason.startsWith(prefix))?.[1] ?? 'bgOther')
}

export function fileError(code: string | null, filename: string | null) {
  const name = filename ?? t('pastedSubject')
  switch (code) {
    case 'example': return t('sampleFailed')
    case 'link': return t('linkFailed')
    case 'worker': return t('fileWorker', { name })
    case 'decode-too-large': return t('fileLarge', { name })
    case 'decode-damaged': return t('fileDamaged', { name })
    default: return t('fileUnsupported', { name })
  }
}

const ERR: Record<string, [MessageKey, string, MessageKey]> = {
  'decode-unsupported': ['errorUnsupported', 'choose', 'chooseAnother'],
  'decode-too-large': ['errorLarge', 'choose', 'chooseAnother'],
  'decode-damaged': ['errorDamaged', 'choose', 'chooseAnother'],
  'empty-visible-region': ['errorEmpty', 'trim-off', 'fixTrim'],
  'algorithm-budget-exceeded': ['errorBudget', 'colours-16', 'fixColours'],
  'invalid-input': ['errorInput', 'reset-size', 'fixSize'],
  'internal-invariant': ['errorInternal', 'retry', 'fixRetry'],
  worker: ['errorWorker', 'retry', 'fixRetry'],
}
export function errorCopy(code: string | null) {
  const [message, fix, label] = ERR[code!] ?? ERR['internal-invariant']
  return { message: t(message), fix, label: t(label) }
}

// Pixel dimensions remain ungrouped. Zoom and grid measurements use the locale’s decimal separator.
export const decimal = (n: number, digits = 2) => n.toLocaleString(currentLocale(), { useGrouping: false, maximumFractionDigits: digits })
export const periodLabel = ([x, y]: number[]) => x === y ? decimal(x) : `${decimal(x)} × ${decimal(y)}`

export function derivation(info: Info) {
  const g = info.grid, s = g.suggestedSize
  if (!s) return t(g.class === 'exact' ? 'foundSeveral' : 'gridNone')
  const size = dims(s[0], s[1])
  if (s[0] > MAX || s[1] > MAX) return t('gridOver', { size })
  if (g.class === 'weak') return t('foundWeak', { size })
  return t(g.period[0] === 1 && g.period[1] === 1 ? 'foundExact' : 'foundGrid', { size })
}

/** The pixel grid for Details: whole squares, how sure, and the width of one in the original. */
export function gridLine(info: Info, own: GridOverride | null) {
  const { class: cls, suggestedSize: s, native } = info.grid
  const g = own ?? (cls === 'none' ? null : { cols: (s ?? native)[0], rows: (s ?? native)[1] })
  if (!g) return t('dNoGrid')
  return t(own ? 'dGridYours' : cls === 'weak' ? 'dGridGuess' : 'dGridFound', { size: dims(g.cols, g.rows), count: decimal(info.width / g.cols, info.width / g.cols < 10 ? 1 : 0) })
}

export const derivedTooBig = (field: string, value: number | null) => t(field === 'h' ? 'overHeight' : 'overWidth', { value })

// Status, accessible names and feedback.
export const readyStatus = (w: number, h: number, id: string | null, best: boolean) =>
  t(best ? 'readyBest' : 'readyStatus', { size: srDims(w, h), style: styleLabel(id) })
export const savedToast = (name: string) => t('savedToast', { name })
export const copiedColours = (count: number) => t('copiedColours', { count })
export const copiedToast = (w: number, h: number) => t('copiedToast', { size: dims(w, h) })
export const saveLabel = (w: number, h: number, s = 1) => t('saveLabel', { size: dims(w * s, h * s) })
export const splitValue = (original: number) => t('splitValue', { original, result: 100 - original })
export const coloursUsed = (count: number, allowed: number | null) => t(allowed ? 'coloursLimited' : 'coloursSummary', { count, allowed })
export const toolsButton = (n: number) => n ? `${t('tools')} · ${n}` : t('tools')
export const sizeName = (w: number | null, h: number | null, caption: string) => t('sizeName', { size: srDims(w, h), caption })
export const zoomTip = (z: number) => t('zoomTip', { zoom: decimal(z) })
export const artLabel = (w: number, h: number, count: number | null, id: string | null, z: number) =>
  t(count ? 'artColours' : 'artLabel', { size: srDims(w, h), count, style: styleLabel(id), zoom: decimal(z) })
export const sourceAlt = (w: number, h: number) => t('sourceAlt', { size: srDims(w, h) })
export const topDims = (name: string, w: number, h: number) => `${name} · ${dims(w, h)}`
export const failedStyle = (id: string, code: string) => t('failedStyle', { style: styleLabel(id), reason: errorCopy(code).message })
export const makerName = (family: string) => ({ openai: 'OpenAI', google: 'Google', xai: 'xAI', pixellab: 'PixelLab' } as Record<string, string>)[family] ?? family
export const gridError = (max: number) => t('gridError', { max })
export const moreLabel = (scale: number) => t('moreLabel', { scale })
export const bestIs = (style: string, reason: string) => t('bestIs', { style, reason })
export const styleName = (id: string | null, route: string | null, best: boolean, hasGrid = false) =>
  t(best ? 'styleRecommended' : 'styleName', { style: styleLabel(id), description: styleDesc(id, route, hasGrid) })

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
      [mod + ' + ' + t('keyShift') + ' + C', t('keyCopy')], ['Esc', t('keyClose')], ['1–5', t('keyStyle')],
      [t('keyHoldName'), t('keyHold')], ['B', t('keyBefore')], ['G', t('keyGrid')],
      ['+ / − / 0', t('keyZoom')], [t('keyPanName'), t('keyPan')],
    ]
  },
}

// Picker and shortcut order: Pixilate's styles, the most recommended first, then the plain resizes to compare with.
export const PLAIN_STYLES = ['nearest', 'original'] as const
export const STYLE_ORDER = ['clean', 'grid', 'smooth', ...PLAIN_STYLES] as const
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
const WARN = [
  ['aspect distortion', 'warnStretch'],
  ['cover crop: kept', 'warnCrop'],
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
const HIDDEN = ['no reliable source grid', 'grid route refused']
const hidden = (w: string) => w === 'approximate' || HIDDEN.some((p) => w.startsWith(p))

/** Sentence for one engine warning: mapped, null when hidden, or the raw text when unmapped. */
export function warningSentence(w: string) {
  if (hidden(w)) return null
  const key = WARN.find(([p]) => w.startsWith(p))?.[1]
  return key ? t(key) : w
}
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

export function trimCaption(report: Report | null) {
  const trim = report?.trim
  if (!report || !trim?.enabled || !trim.box) return null
  const [x, y, x1, y1] = trim.box
  if (!x && !y && x1 === report.input.width && y1 === report.input.height) return t('trimNone')
  const edge = trim.fallback || trim.basis !== 'cells' ? t('edgeVisible') : report.route === 'grid' ? t('edgeSolid') : t('edgeHalf')
  const [padX, padY] = report.fit.offset
  return t('trimCaption', { size: dims(x1 - x, y1 - y), x, y, edge, padX, padY })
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
  if (s) {
    const size = dims(s[0], s[1])
    if (s[0] > MAX || s[1] > MAX) return t('foundLarge', { size })
    if (g.class === 'exact') {
      if (g.period[0] === 1 && g.period[1] === 1) return t('foundExact', { size })
      return t('foundGrid', { size, period: periodLabel(g.period), image: dims(info.width, info.height) })
    }
    if (g.class === 'weak') return t('foundWeak', { size })
    if (g.class === 'grid') return t('foundEstimate', { period: periodLabel(g.period), width: s[0], height: s[1] })
  }
  if (g.class === 'exact') return t('foundSeveral')
  return t('foundNone')
}

/** The pixel grid row: always the value, and how sure it is. `used` is the grid of the result: the engine may have
 * found the chosen size itself as a grid. */
export function gridRow(info: Info, own: GridOverride | null, used: GridOverride | null) {
  const s = info.grid.class === 'none' ? null : info.grid.suggestedSize
  if (own) return t('gridYours', { size: dims(own.cols, own.rows) })
  if (used && (used.cols !== s?.[0] || used.rows !== s?.[1])) return t('gridAdapted', { size: dims(used.cols, used.rows) })
  if (!s) return t('gridNone')
  return t(info.grid.class === 'weak' ? 'gridGuess' : 'gridFound', { size: dims(s[0], s[1]) })
}

export const derivedTooBig = (field: string, value: number | null) => t(field === 'h' ? 'overHeight' : 'overWidth', { value })

// Status, accessible names and feedback.
export const readyStatus = (w: number, h: number, id: string | null, best: boolean) =>
  t(best ? 'readyBest' : 'readyStatus', { size: srDims(w, h), style: styleLabel(id) })
export const savedToast = (name: string) => t('savedToast', { name })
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
export const metaClaim = (family: string) => t('metaClaim', { family })
export const gridError = (max: number) => t('gridError', { max })
export const subjectNote = (w: number, h: number) => t('subjectNote', { size: dims(w, h) })
export const moreLabel = (scale: number) => t('moreLabel', { scale })
export const bestIs = (style: string, reason: string) => t('bestIs', { style, reason })
export const styleName = (id: string | null, route: string | null, best: boolean, hasGrid = false) =>
  t(best ? 'styleRecommended' : 'styleName', { style: styleLabel(id), description: styleDesc(id, route, hasGrid) })

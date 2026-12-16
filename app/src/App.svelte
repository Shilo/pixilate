<script lang="ts">
  import type { Info, Result, ResultReply, Reply, Size, GridOverride as GridSettings, Settings, OpenFile, Previous, Status, Tools as ToolsState, View } from './lib/types.ts'
  // App shell and state machine (spec §5): EMPTY → ANALYSING → NEEDS_SIZE | CONVERTING → RESULT | FAILED.
  // The worker does all decoding and conversion; this thread only draws, so the output is the engine's bytes.
  import { t } from './lib/i18n.ts'
  import { onMount, tick, untrack } from 'svelte'
  import { MediaQuery } from 'svelte/reactivity'
  import Header from './components/Header.svelte'
  import Colours from './components/Colours.svelte'
  import Stage from './components/Stage.svelte'
  import ViewBar from './components/ViewBar.svelte'
  import StylePicker from './components/StylePicker.svelte'
  import SizePicker from './components/SizePicker.svelte'
  import Tools from './components/Tools.svelte'
  import Export from './components/Export.svelte'
  import Details from './components/Details.svelte'
  import GridOverride from './components/GridOverride.svelte'
  import { createClient } from './lib/client.ts'
  import { canDrop, canPaste, clipboardImage, fetchDiscordImage, transferredImage } from './lib/transfer.ts'
  import icons from './lib/icons.svg?no-inline'
  import {
    decimal, dims, styleLabel, styleWarnings as warningsOf, showsDetail, errorCopy, fileError, derivation,
    readyStatus, bgLine, savedToast, copiedToast, copiedColours, coloursUsed, toolsButton, sizeName, zoomTip, artLabel, topDims, STYLE_ORDER,
  } from './lib/copy.ts'
  import {
    DEFAULT_TOOLS, startSize, isValid, showsFit, toEngineOpts, baseName, fileName, recipe,
    clampScale, recoverJob, detectedGrid, gridState, otherGrids, periodFor, sizeForGrid, sizeAfterReset, uncropSize,
  } from './lib/opts.ts'
  import { countColours, paletteSwatches, zoomLimit } from './lib/geometry.ts'
  import { gridTimes } from './lib/crop.ts'
  import { quickKey, VIEWS } from './lib/keys.ts'

  const sideLayout = new MediaQuery('(min-width: 860px) and (min-height: 560px), (min-width: 560px) and (max-height: 559px) and (min-aspect-ratio: 3/2)')
  const touchPointer = new MediaQuery('(pointer: coarse)')
  const stillness = new MediaQuery('(prefers-reduced-motion: reduce)')
  const paste = canPaste() ? pasteImage : null
  const canCopy = typeof ClipboardItem !== 'undefined' && !!navigator.clipboard?.write
  const shareFiles = !!navigator.canShare?.({ files: [new File([new Uint8Array(1)], 'x.png', { type: 'image/png' })] })
  const blankSize = (lock = true): Size => ({ w: null, h: null, lock, fit: 'contain', source: null, chip: null, derived: null })

  const side = $derived(sideLayout.current)
  const coarse = $derived(touchPointer.current)
  const canShare = $derived(coarse && shareFiles)
  let status = $state<Status>('empty') // empty | analysing | needs | converting | result | failed
  let file = $state.raw<OpenFile | null>(null) // { name, base, bytes, mime, url }
  let info = $state.raw<Info | null>(null) // analysis reply
  const derivationText = $derived(info ? derivation(info) : '')
  let start = $state.raw<Size | null>(null) // the size the picture opened with
  let grid = $state.raw<GridSettings | null>(null) // pixel grid override { cols, rows } (AUTO-008), null = detected
  let gridOpen = $state(false), presetsOpen = $state(false)
  let size = $state.raw(blankSize())
  let tools = $state.raw({ ...DEFAULT_TOOLS })
  let result = $state.raw<Result | null>(null) // result reply + settings { size, tools, key }
  let chosen = $state<string | null>(null) // sticky style override (spec id)
  let keptStyle = false // `chosen` only keeps the style whose finer detail Double was pressed for, until the size, grid, crop or background changes
  let error = $state.raw<{ code: string | null; message: string } | null>(null) // engine error { code, message }
  let fileErr = $state.raw<{ code: string; name: string | null } | null>(null) // a file that couldn't be opened { code, name }
  let sizeDraft = $state(false), gridDraft = $state(false)
  let refusedBackground = $state.raw<Previous['refusedBackground']>(null)
  const bgKept = $derived(refusedBackground ? bgLine(refusedBackground) ?? t('bgKept') : null)
  let busy = $state({ pill: false, stop: false, slow: false })
  let looking = $state(false)
  let stoppedFlash = $state(false)
  let mode = $state<View>('after'), loopBefore = $state(false), loopTurn = $state(0), magnify = $state(false), peek = $state(false), showGrid = $state(false)
  let zoom = $state<number | null>(null), fitz = $state(1), dpr = $state(1)
  let exportScale = $state(1)
  let openSection = $state<string | null>(matchMedia('(min-height: 700px)').matches ? 'style' : null)
  let inspectorOpen = $state(true)
  let detailsOpen = $state(false)
  let dragging = $state(false)
  let toast = $state(''), live = $state('')
  let picker: HTMLInputElement
  let keysAnywhere = $state(savedKeys())
  let loadingStarter = $state(true)
  let linkRequest = $state.raw<AbortController | null>(null)
  let readId = 0, announceTimer: ReturnType<typeof setTimeout>
  let measure = $state(false)
  let cell = $state(0) // result pixels per square of the original's grid, 0 without one
  const btns: Record<string, HTMLButtonElement | undefined> = {}, heads: Record<string, HTMLElement | undefined> = {}
  let pending: Settings | null = null, lastKey: string | null = null, prev: Previous | null = null, timers: ReturnType<typeof setTimeout>[] = [], toastTimer: ReturnType<typeof setTimeout> | number = 0, shareReady: { candidate: typeof cand; scale: number; file: File } | null = null

  const starter = 'samples/lighthouse.png'
  const client = createClient({ onReply, onFail })

  // ---- derived view state ----
  // With a size, the worker's Original is the source resized to it (D78) and limited like every style (D76).
  // Without one, show the source at its own size, keeping the last completed source-size limit even if the
  // only grid is cleared.
  const display = $derived.by((): Result | null => {
    if (!info) return null
    const original = info.original
    if (result) return { ...result, candidates: [result.candidates.find(c => c.id === 'original') ?? original, ...result.candidates.filter(c => c.id !== 'original')] }
    if (status !== 'needs') return null
    return {
      type: 'result', jobId: info.jobId, candidates: [original], failed: [], alias: {}, analysis: info,
      recommended: '', recommendation: { id: '', rule: '', evidence: '' }, settings: { size, tools, grid, key: '' },
    }
  })
  const shown = $derived(display?.candidates.some(c => c.id === chosen) ? chosen : display?.recommended || null)
  const cand = $derived(display?.candidates.find(c => c.id === shown) ?? null)
  const shownStyle = $derived(cand?.id ?? null)
  const report = $derived(cand?.report ?? null)
  const gridReport = $derived(report?.route === 'grid' ? report : result?.candidates.find(c => c.id === 'grid')?.report ?? null)
  // the grid behind the current result, unless a tool or an edit makes its counts mean something else
  const usedGrid = $derived(status === 'result' && !tools.trim && gridReport?.route === 'grid' ? { cols: gridReport.grid!.native[0], rows: gridReport.grid!.native[1] } : null)
  const overridden = $derived(!!result && !!chosen)
  const viewMode = $derived(peek && cand ? 'before' : mode)
  const z = $derived(zoom ?? fitz)
  // The grid on the original: the engine's own lines (they follow uneven squares), or even ones for typed counts.
  const sourceCuts = $derived.by(() => {
    if (!info) return null
    const own = gridReport?.route === 'grid' && !tools.trim ? gridReport.grid : null
    if (!grid) return info.grid.class !== 'none' ? { ...info.grid.cuts, warp: info.grid.warp } : own && { ...own.cuts, warp: own.warp }
    if (own?.native[0] === grid.cols && own.native[1] === grid.rows) return { ...own.cuts, warp: own.warp }
    const even = (n: number, len: number) => Array.from({ length: n + 1 }, (_, i) => i * len / n)
    return { x: even(grid.cols, info.width), y: even(grid.rows, info.height), warp: null }
  })
  // Grid lines are one setting for every view. Squares of less than 6 px stay without them until zoomed in.
  const gridSeen = $derived((viewMode !== 'before' && z / dpr >= 6) || (viewMode !== 'after' && cell * z / dpr >= 6))
  const hasResult = $derived(!!cand)
  const gridWhy = $derived(gridSeen ? '' : viewMode === 'before' && !sourceCuts ? t('noGrid') : t('gridZoom'))
  const dirty = $derived(sizeDraft || gridDraft)
  const ready = $derived((status === 'result' || (status === 'needs' && shown === 'original')) && !!cand && !dirty && !linkRequest)
  const scale = $derived(clampScale(exportScale, cand?.width, cand?.height)) // the one scale every export path uses
  const toolCount = $derived([tools.background, tools.trim, tools.colors !== 'auto'].filter(Boolean).length)
  // Crop empty space: from here on every number describes the cropped part, as if the picture had been opened without
  // its empty space. `part` is that part in the picture (box) and on its pixel grid (cells).
  const part = $derived(tools.trim && result?.settings.tools.trim && report?.trim?.box ? report.trim : null)
  const wholeGrid = $derived(grid ?? detectedGrid(info))
  const partGrid = $derived(part ? part.cells ? { cols: part.cells[0], rows: part.cells[1] } : null : wholeGrid)
  const shape = $derived(part ? part.cells ?? [part.box![2] - part.box![0], part.box![3] - part.box![1]] : info ? [info.width, info.height] : [1, 1])
  // Fit/Fill/Stretch appear only when the size's shape differs from the picture's, in pixels and in squares.
  const basis = $derived((!part && (gridReport ?? report)?.fit?.basis) || shape)
  const fitShown = $derived.by(() => {
    if (!isValid(size)) return false
    // At the size of a measured grid every style fills the frame, even if its squares are not quite square.
    const { w, h } = size.whole ?? size
    if (info && info.grid.class !== 'exact' && wholeGrid && (size.whole || !part) && w === wholeGrid.cols && h === wholeGrid.rows) return false
    if (!size.whole) return showsFit(size, basis[0]!, basis[1]!) || showsFit(size, shape[0], shape[1])
    const whole = { ...size, w: size.whole.w, h: size.whole.h }
    return !!info && (showsFit(whole, info.width, info.height) || (!!wholeGrid && showsFit(whole, wholeGrid.cols, wholeGrid.rows)))
  })
  const relation = $derived(info && isValid(size) ? gridState(size, info, partGrid, !!grid, usedGrid) : null)
  const caption = $derived((status === 'failed' || dirty) && cand ? t('previous') : null)
  const saveWhy = $derived(ready ? null : dirty ? t('fixDraft') : status === 'failed' ? t('failedSave') : status === 'needs' ? t('chooseFirst') : t('wait'))
  const errInfo = $derived(error ? errorCopy(error.code) : null)
  // Only what the style did to the picture. Notes about the file itself live in Details.
  const styleWarnings = $derived(result?.candidates.map((c) => ({ id: c.id, list: warningsOf(c.report.warnings) })) ?? [])
  const warningCount = $derived(styleWarnings.find((w) => w.id === shown)?.list.length ?? 0)
  const colours = $derived(report ? report.output.colors ?? countColours(cand!.rgba) : null) // Original: counted here
  // Only a complete list: every visible colour of the shown pixels, for every style.
  const swatches = $derived(cand && colours != null && colours <= 64 ? paletteSwatches(cand.rgba) : [])
  const stagingSample = $derived((loadingStarter && !fileErr) || (file?.sample === starter && !cand && (status === 'analysing' || status === 'converting')))
  const zoomText = $derived((!hasResult && !stagingSample) || (zoom == null && fitz < 1) ? t('fitImage') : `${decimal(z, z < 1 ? 2 : 1)}×`)
  const sizeCaption = $derived(size.source === 'detected' ? t('detected') : size.source === 'start' ? t('startingSize') : isValid(size) ? t('yourSize') : t('chooseSize'))

  const filename = $derived(file ? file.name ?? t('pasted') : '')
  const documentName = $derived(info ? topDims(filename, info.width, info.height) : filename)
  const compactSections = $derived([
    { id: 'size', icon: 'ruler', title: t('size'), value: dirty ? t('editSize') : isValid(size) ? dims(size.w, size.h) : t('chooseSize'),
      label: isValid(size) ? sizeName(size.w, size.h, sizeCaption) : t('chooseSize') },
    { id: 'style', icon: 'layers', title: t('style'), value: styleLabel(shownStyle), label: t('style') },
    { id: 'colours', icon: 'palette', title: t('colours'), value: tools.colors === 'auto' ? t('auto') : tools.colors, label: t('colours') },
    { id: 'tools', icon: 'sliders-horizontal', title: t('tools'), value: null, label: toolsButton(toolCount) },
  ])
  const canReset = $derived(!!info && (dirty || !!grid || !!chosen || toolCount > 0 || !size.lock ||
    (isValid(size) && size.source !== start?.source) || exportScale !== 1))

  // ---- layout and viewport ----
  onMount(() => {
    void example(starter).finally(() => { loadingStarter = false })
    return () => {
      beginRead()
      client.clear()
      stopBusy()
      clearTimeout(announceTimer)
      clearTimeout(toastTimer)
      if (file) URL.revokeObjectURL(file.url)
      if (prev) URL.revokeObjectURL(prev.file.url)
    }
  })
  onMount(() => {
    const vv = window.visualViewport
    if (!vv) return
    const root = document.documentElement
    let frame: number
    const set = () => {
      cancelAnimationFrame(frame)
      const input = document.activeElement
      if (!input?.matches('input[inputmode]') || vv.scale !== 1) {
        root.style.removeProperty('--app-h')
        return
      }
      root.style.setProperty('--app-h', `${vv.height}px`)
      // A keyboard may resize the viewport after focus and move the field below its lower edge.
      frame = requestAnimationFrame(() => input.scrollIntoView({ block: 'nearest' }))
    }
    vv.addEventListener('resize', set)
    addEventListener('focusin', set)
    addEventListener('focusout', set)
    return () => {
      cancelAnimationFrame(frame)
      vv.removeEventListener('resize', set)
      removeEventListener('focusin', set)
      removeEventListener('focusout', set)
      root.style.removeProperty('--app-h')
    }
  })

  /** Status region: cleared first, so the same message twice is announced twice. */
  function announce(text: string) {
    clearTimeout(announceTimer)
    live = ''
    announceTimer = setTimeout(() => (live = text), 50)
  }
  const focusStage = () => tick().then(() => document.querySelector<HTMLElement>('.stage')?.focus({ preventScroll: true }))

  // ---- worker replies ----
  function onReply(m: Reply) {
    if (m.type === 'analysis') return onAnalysis(m)
    if (m.type === 'result') return onResult(m)
    if (m.type === 'error') {
      if (status === 'analysing' || m.code?.startsWith('decode-')) return openFailed(m.code)
      stopBusy()
      lastKey = null
      error = { code: m.code, message: m.message }
      status = 'failed'
      clearTimeout(announceTimer)
    }
  }
  function onFail() {
    if (status === 'analysing') return openFailed('worker')
    stopBusy()
    looking = false
    lastKey = null
    error = { code: 'worker', message: 'conversion interrupted' }
    status = 'failed'
    clearTimeout(announceTimer)
  }

  function onAnalysis(m: Info) {
    if (prev) { URL.revokeObjectURL(prev.file.url); prev = null }
    looking = false
    if (m.still && file) {
      URL.revokeObjectURL(file.url)
      file = { ...file, url: URL.createObjectURL(m.still) }
    }
    exportScale = 1
    info = m
    size = start = startSize(m)
    grid = null
    gridOpen = false
    viewBefore = null
    presetsOpen = !detectedGrid(m)
    // The automatic example may finish while someone is interacting with the toolbar.
    const moveFocus = !file?.sample && !document.querySelector('dialog[open], :popover-open')
    if (moveFocus) focusStage()
    if (!side && !detectedGrid(m)) openSection = 'size' // phones: show that this size is only a start
    announce(derivationText)
    run()
  }

  function onResult(m: ResultReply) {
    stopBusy()
    const previous = cand, cropped = !!result && result.settings.tools.trim !== pending!.tools.trim
    const regridded = result?.settings.grid !== pending!.grid
    result = { ...m, settings: { ...pending!, size } }
    error = null
    status = 'result'
    showCutSize()
    const resized = previous?.width !== cand?.width || previous?.height !== cand?.height
    if (gridOpen) {
      if (resized && !cropped) { zoom = null; if (viewBefore) viewBefore.zoom = null }
      if (cropped && part && mode === 'split') setView('before') // as when it opens with the crop on
      if (resized || regridded) void frameGrid()
    } else {
      if (mode === 'before') mode = 'after'
      loopBefore = false
      if (resized && !cropped) zoom = null
    }
    // A refused Remove background switches itself back off (the result would be the same) and says so.
    if (pending!.tools.background && report && !report.background.applied) {
      refusedBackground = report.background
      const next = { ...tools, background: false, trim: info!.hasAlpha ? tools.trim : false }
      size = cropped ? sizeForTools(next) : size
      tools = next
      return run() // announced with the next result
    }
    const extra = [bgKept, tools.background && bgLine(report!.background)].filter(Boolean).join(' ')
    announce(`${readyStatus(cand!.width, cand!.height, shownStyle, shown === result!.recommended)}${extra ? ' ' + extra : ''}`)
  }

  function openFailed(code: string | null) {
    looking = false
    stopBusy()
    fileErr = { code: code ?? 'decode-unsupported', name: file?.name ?? null }
    clearTimeout(announceTimer)
    if (file) URL.revokeObjectURL(file.url)
    if (!prev) { client.clear(); file = null; info = null; result = null; status = 'empty'; return }
    ;({ file, zoom, mode, showGrid, openSection, error, refusedBackground, info, start, size, tools, grid, gridOpen, presetsOpen, result, chosen, status } = prev)
    prev = null
    lastKey = result?.settings?.key ?? null
    client.restore(file.bytes, file.mime)
    // the restored state may have been mid-job: post it again, or the app would wait forever
    const job = recoverJob(status)
    if (job === 'analyse') { client.open(file.bytes, file.mime); looking = true }
    else if (job === 'convert') { lastKey = null; status = result ? 'result' : 'needs'; run() }
  }

  // ---- jobs ----
  function run() {
    if (!info || !isValid(size)) return
    const whole = tools.trim ? size.whole : null // the worker turns a whole-picture size into the cropped part's
    const opts = toEngineOpts(whole ? { ...size, w: whole.w, h: whole.h } : size, tools, fitShown, periodFor(grid, size, info, tools))
    const exact = whole?.fixed ? [size.w, size.h] : null
    const key = JSON.stringify(opts) + (whole ? ' cropped ' + exact : '')
    const settings: { size: Size; tools: ToolsState; grid: GridSettings | null; key: string } = { size, tools, grid, key }
    // A same-sized preset can change the recipe and automatic crop behaviour without changing pixels.
    if (status === 'converting' && key === lastKey) { pending = settings; return }
    if (key === result?.settings.key && status !== 'failed') {
      if (status === 'converting') { client.stop(); stopBusy() }
      result = { ...result, settings }
      lastKey = key
      status = 'result'
      showCutSize() // also when this crop was already done
      return
    }
    lastKey = key
    pending = settings
    error = null
    status = 'converting'
    startBusy()
    client.convert(opts, whole ? { grid: $state.snapshot(wholeGrid), exact } : undefined)
  }
  /** Only the whole picture's size is kept (size.whole). With the crop on, each style ends where its drawing ends, so the
   * size to show is always read from the shown style and switching back and forth has nothing to undo. */
  function showCutSize() {
    if (status !== 'result' || !result || !cand || !tools.trim || !size.whole || (size.w === cand.width && size.h === cand.height)) return
    size = { ...size, w: cand.width, h: cand.height }
    result = { ...result, settings: { ...result.settings, size } }
  }
  function startBusy() {
    stopBusy()
    const big = info!.width * info!.height > 8e6
    busy = { pill: big, stop: big, slow: false }
    timers = [setTimeout(() => (busy.pill = true), 300), setTimeout(() => (busy.stop = true), 1500), setTimeout(() => (busy.slow = true), 6000)]
  }
  function stopBusy() {
    timers.forEach(clearTimeout)
    busy = { pill: false, stop: false, slow: false }
  }
  function stop() {
    client.stop()
    stopBusy()
    if (result) {
      size = result.settings.size
      tools = result.settings.tools
      grid = result.settings.grid
      lastKey = result.settings.key
      status = 'result'
      showCutSize()
      stoppedFlash = true
      setTimeout(() => (stoppedFlash = false), 2000)
    } else {
      lastKey = null
      status = 'needs' // the size stays; its button converts again
      inspectorOpen = presetsOpen = true
      openSection = 'size'
    }
    announce(t('stopped'))
    focusStage()
  }
  // a user change dismisses an engine error only through its replacement job; a refusal note clears at once
  function setSize(s: Size, followsGrid = false) {
    // Any size the user sets stays put. With the crop on, a whole multiple of the drawing's own squares is still a cut.
    const k = tools.trim && isValid(s) ? gridTimes([s.w, s.h], partGrid) : 0
    const w = k && wholeGrid ? wholeGrid.cols * k : 0, h = k && wholeGrid ? wholeGrid.rows * k : 0
    if (!size.whole || s.w !== size.w || s.h !== size.h) // the link and Fit leave the cut alone
      s = { ...s, whole: w && w <= 1024 && h <= 1024 ? { w, h, source: s.source, chip: s.chip, fixed: !followsGrid } : null }
    if (s.w !== size.w || s.h !== size.h) {
      releaseStyle()
      // Another style may be the best at twice the size, but only this one was said to show the detail.
      keptStyle = !chosen && status === 'result' && showsDetail(cand, s.w, s.h)
      if (keptStyle) chosen = shown
    }
    size = s
    run()
  }
  function releaseStyle() {
    if (keptStyle) chosen = null
    keptStyle = false
  }
  // Grid override: a detected output size follows the grid counts; Reset to detected undoes both.
  function setGrid(g: GridSettings | null) {
    releaseStyle()
    if (size.whole?.fixed) size = { ...size, whole: null } // a chosen size stays as it is
    const whole: Size = size.whole ? { ...size, ...size.whole, whole: null } : size
    const next = g ? sizeForGrid(whole, g) : sizeAfterReset(whole, start!)
    grid = g
    // With Crop on, a size that follows the grid is set for the whole picture and cut by the worker.
    size = tools.trim && isValid(next) && (size.whole || next !== whole) ? { ...size, source: next.source, chip: next.chip, whole: { w: next.w, h: next.h, source: next.source, chip: next.chip } } : next
    run()
  }
  function matchGrid() {
    if (partGrid) setSize({ ...size, w: partGrid.cols, h: partGrid.rows, source: grid ? 'grid' : 'detected', chip: 'grid', derived: null }, true)
  }
  // The grid editor shows the original under its grid lines next to the result, then puts the view back. `framed` is the
  // zoom it chose, if any.
  let viewBefore: { mode: typeof mode; zoom: number | null; showGrid: boolean; framed?: number } | null = null
  /** Leave the zoom alone, unless the squares are too small to tell apart. */
  async function frameGrid() {
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))) // on phones Fit follows the growing panel
    if (!gridOpen || !viewBefore || !cell || cell * z / dpr >= 6) return
    if (zoom !== viewBefore.framed) viewBefore.zoom = zoom // also one picked while the editor is open
    zoom = viewBefore.framed = Math.ceil(6 * dpr / cell)
  }
  function toggleGridEditor() {
    gridOpen = !gridOpen
    if (gridOpen) {
      viewBefore = { mode, zoom, showGrid }
      // Split shows only the cropped part, but the counts cover the whole original: Before shows all of it.
      if (mode !== 'before') setView(tools.trim ? 'before' : 'split')
      showGrid = true
      void frameGrid()
    } else closeGridView()
  }
  // The editor lives in the Size panel: leaving that puts the view back too.
  $effect(() => {
    if (gridOpen && (side ? !inspectorOpen : openSection !== 'size')) untrack(toggleGridEditor)
  })
  function closeGridView() {
    if (viewBefore) {
      ({ mode, showGrid } = viewBefore)
      if (zoom === viewBefore.framed) zoom = viewBefore.zoom // a zoom picked meanwhile stays
    }
    viewBefore = null
  }
  function setTools(t: ToolsState) {
    refusedBackground = null
    // Cropping only cuts: hold the zoom, also while the panel grows, so the drawing keeps its size on screen.
    if (t.trim !== tools.trim) zoom ??= fitz
    if (t.trim !== tools.trim || t.background !== tools.background) releaseStyle() // the engine adds no detail after removing a background
    size = sizeForTools(t)
    tools = t
    run()
  }
  /** Crop on: the size becomes the cropped part's share of it. Off: the size from before, or the same scale again. */
  function sizeForTools(t: ToolsState): Size {
    if (t.trim === tools.trim) return size
    if (t.trim) return isValid(size) ? { ...size, whole: { w: size.w, h: size.h, source: size.source, chip: size.chip } } : size
    return size.whole ? { ...size, ...size.whole, whole: null } : { ...uncropSize(size, info!, wholeGrid, part), whole: null }
  }

  function resetEdits() {
    if (!info) return
    chosen = null
    tools = { ...DEFAULT_TOOLS }
    closeGridView()
    gridOpen = gridDraft = sizeDraft = false
    presetsOpen = !detectedGrid(info)
    exportScale = 1
    refusedBackground = null
    size = { ...start! }
    setGrid(null)
    focusStage() // the pressed button is gone
  }

  // ---- open ----
  function beginRead() {
    linkRequest?.abort()
    linkRequest = null
    return ++readId
  }
  async function openFile(f: Blob & { name?: string }, name: string | null = f.name ?? null, id = beginRead(), sample: string | null = null) {
    let bytes
    try { bytes = await f.arrayBuffer() } catch {
      if (id === readId) fileErr = { code: 'decode-damaged', name }
      return
    }
    if (id !== readId) return
    loadingStarter = false
    document.querySelector<HTMLElement>(':popover-open')?.hidePopover()
    if (file && !prev) prev = { file, zoom, mode, showGrid, openSection, error, refusedBackground, info, start, size, tools, grid, gridOpen, presetsOpen, result, chosen, status }
    else if (file) URL.revokeObjectURL(file.url)
    file = { sample, name, base: baseName(name), bytes, mime: f.type || '', url: URL.createObjectURL(f) }
    info = null; result = null; chosen = null; error = null; fileErr = null; refusedBackground = null; size = blankSize(); tools = { ...DEFAULT_TOOLS }
    grid = null; gridOpen = presetsOpen = false
    sizeDraft = gridDraft = peek = false
    toast = ''; stoppedFlash = false
    lastKey = null; zoom = null; mode = 'after'; showGrid = false; shareReady = null
    stopBusy()
    status = 'analysing'
    announce(t('analysing'))
    looking = false
    setTimeout(() => { if (status === 'analysing') looking = true }, 150)
    client.open(bytes, file.mime)
  }
  function onPick(e: Event & { currentTarget: HTMLInputElement }) {
    const picked = e.currentTarget.files?.[0]
    if (picked) void openFile(picked)
    e.currentTarget.value = ''
  }
  async function example(path: string) {
    const id = beginRead()
    try {
      const response = await fetch(import.meta.env.BASE_URL + path)
      if (!response.ok) throw new Error()
      const blob = await response.blob()
      if (id === readId) await openFile(blob, path.split('/').pop(), id, path)
    } catch {
      if (id === readId) fileErr = { code: 'example', name: null }
    }
  }

  async function pasteImage() {
    const before = readId // another image opened while the browser asks for permission wins
    let source
    try { source = await clipboardImage() } catch (e) {
      if (before === readId) say(t((e as DOMException)?.name === 'NotAllowedError' ? 'pasteBlocked' : 'pasteNone'))
      return
    }
    if (before !== readId) return
    if (!source) say(t('pasteNone'))
    else if (source instanceof URL) void openLink(source)
    else void openFile(source, null)
  }
  async function openLink(url: URL) {
    const id = beginRead()
    const request = new AbortController()
    linkRequest = request
    fileErr = null
    announce(t('fetching'))
    try {
      const image = await fetchDiscordImage(url, request.signal)
      if (id === readId) await openFile(image, image.name, id)
    } catch {
      if (id === readId) fileErr = { code: 'link', name: null }
    } finally {
      if (id === readId) linkRequest = null
    }
  }

  // ---- export (Save and Share give the exact engine PNG; Copy goes through the clipboard) ----
  const pngFor = (s: number) => (s === 1 ? Promise.resolve(cand!.png) : client.exportPng(cand!.rgba, cand!.width, cand!.height, s))
  const outName = (s: number) => fileName(file!.base, ({ grid: 'faithful', original: 'bilinear' } as Record<string, string>)[shownStyle!] ?? shownStyle!, cand!.width, cand!.height, s)
  function say(text: string) {
    toast = text
    announce(text)
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => (toast = ''), 2500)
  }
  function download(blob: Blob, name: string) {
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name })
    document.body.append(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  async function focusSize() {
    if (side && !inspectorOpen) {
      inspectorOpen = true
      await tick()
    } else if (!side && openSection !== 'size') await toggleSection('size')
    const field = document.querySelector<HTMLInputElement>('.sizing input.glass-input--error') ?? document.getElementById('size-w')
    field?.focus()
  }
  async function save() {
    if (!ready) {
      say(saveWhy!)
      if (dirty || status === 'needs') {
        await focusSize()
      }
      return
    }
    const s = scale, name = outName(s), source = cand
    try {
      const bytes = await pngFor(s)
      if (source !== cand || s !== scale || !ready) return say(t('saveChanged'))
      download(new Blob([bytes], { type: 'image/png' }), name)
    } catch { return say(t('saveFailed')) }
    say(savedToast(name))
  }
  function copyPng() {
    if (!ready || !canCopy) return
    const s = scale, w = cand!.width * s, h = cand!.height * s
    const blob = pngFor(s).then((b) => new Blob([b], { type: 'image/png' }))
    navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]).then(() => say(copiedToast(w, h)), () => say(t('copyFailed')))
  }
  async function share() {
    if (!ready) return
    const s = scale, candidate = cand!, name = outName(s)
    let f = shareReady?.candidate === candidate && shareReady.scale === s ? shareReady.file : null
    if (!f) {
      try {
        const bytes = s === 1 ? candidate.png : await pngFor(s)
        if (candidate !== cand || s !== scale || !ready) return
        f = new File([bytes], name, { type: 'image/png' })
        shareReady = { candidate, scale: s, file: f }
      } catch { return say(t('saveFailed')) }
    }
    navigator.share({ files: [f] }).catch((e) => {
      if (e?.name === 'NotAllowedError') say(t('shareAgain'))
      else if (e?.name !== 'AbortError') say(t('shareFailed'))
    })
  }
  function saveRecipe() {
    if (!ready) return
    const j = recipe({ result: display!, shown: shown!, size: display!.settings.size, derivation: derivationText, info: info!, grid: display!.settings.grid })
    download(new Blob([JSON.stringify(j, null, 2)], { type: 'application/json' }), `${file!.base}-recipe.json`)
    say(savedToast(`${file!.base}-recipe.json`))
  }
  const copyText = (text: string, done = t('copy') + ' ✓') => navigator.clipboard?.writeText(text).then(() => say(done), () => say(t('copyTextFailed')))

  // ---- errors: one-tap fixes ----
  function fix(kind: string) {
    if (kind === 'choose') picker.click()
    else if (kind === 'trim-off') setTools({ ...tools, trim: false })
    else if (kind === 'colours-16') setTools({ ...tools, colors: 16 })
    else if (kind === 'reset-size') {
      lastKey = null
      size = start!
      run()
    } else if (kind === 'retry') { lastKey = null; run() }
  }

  // ---- styles, zoom, sections ----
  // Loop shows Before and After in turn, so styles can be tried without switching views. People who prefer less
  // motion switch it themselves with every press.
  $effect(() => {
    void loopTurn // a picked style starts with its own full turn
    if (mode !== 'loop' || stillness.current || peek || status === 'converting') return
    const timer = setInterval(() => { loopBefore = !loopBefore }, 1200)
    return () => clearInterval(timer)
  })
  function setView(next: View) {
    loopBefore = next === 'loop' && mode === 'loop' && (stillness.current ? !loopBefore : loopBefore)
    mode = next
  }
  /** What a screen reader hears for a view: in a still Loop, the side just switched to. */
  const viewName = () => t(mode === 'loop' && stillness.current ? loopBefore ? 'before' : 'after' : mode)
  // A view or grid lines picked while the grid editor is open stay.
  function setMode(next: View) {
    setView(next)
    if (viewBefore) viewBefore.mode = next
  }
  function savedKeys() {
    try { return localStorage.getItem('pixilate-keys') !== 'preview' } catch { return true }
  }
  function setKeysAnywhere(on: boolean) {
    keysAnywhere = on
    try { localStorage.setItem('pixilate-keys', on ? 'anywhere' : 'preview') } catch { /* Session only. */ }
  }
  function toggleGrid() {
    showGrid = !showGrid
    if (viewBefore) viewBefore.showGrid = showGrid
    if (showGrid && gridWhy) say(gridWhy)
  }
  function choose(id: string | null) {
    if (id && !display?.candidates.some(c => c.id === id)) return
    const previous = cand
    // a picked style is always in sight, also once the grid editor closes
    if (mode === 'before') setView(gridOpen ? 'split' : 'after')
    if (viewBefore?.mode === 'before') viewBefore.mode = 'after'
    loopBefore = false
    loopTurn++
    chosen = id
    keptStyle = false
    if (!part && (previous?.width !== cand?.width || previous?.height !== cand?.height)) zoom = null
    showCutSize()
    if (cand) announce(readyStatus(cand.width, cand.height, shownStyle, shown === result?.recommended))
  }
  function useBest() { choose(null); focusStage() }
  function zoomBy(dir: number, value?: number | null) {
    if (value !== undefined) { zoom = value; return }
    const cur = zoom ?? fitz
    if (dir > 0) zoom = cur < 1 ? 1 : Math.min(Math.max(zoomLimit(fitz), cur), Math.max(Math.floor(cur) + 1, Math.ceil(cur * 1.25)))
    else zoom = cur <= 1 ? (fitz < 1 ? null : 1) : Math.max(1, Math.min(Math.ceil(cur) - 1, Math.floor(cur / 1.25)))
  }
  async function toggleSection(name: string) {
    const was = openSection
    openSection = was === name ? null : name
    await tick()
    if (openSection) {
      const heading = heads[openSection]
      heading?.closest('.dock-scroll')?.scrollTo({ top: 0 })
      heading?.focus({ preventScroll: true })
      heading?.scrollIntoView({ block: 'nearest' })
    } else btns[was!]?.focus()
  }

  // ---- global input ----
  function onKey(e: KeyboardEvent) {
    if (document.querySelector('dialog[open]')) return
    const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase()
    if (mod && !e.shiftKey && k === 'o') { e.preventDefault(); picker.click() }
    else if (mod && !e.shiftKey && k === 's' && file) { e.preventDefault(); void save() }
    else if (mod && e.shiftKey && k === 'c' && file && canCopy) { e.preventDefault(); if (ready) copyPng(); else say(saveWhy!) }
    else if (document.querySelector(':popover-open')) return
    else if (e.key === 'Escape' && magnify) magnify = false
    else if (e.key === 'Escape' && openSection && !side) toggleSection(openSection!)
    else pressQuickKey(e)
  }
  function pressQuickKey(e: KeyboardEvent) {
    const focus = document.activeElement, pressed = quickKey(e)
    const step = pressed === 'next' ? 1 : pressed === 'previous' ? -1 : 0
    if (step && focus?.matches('input')) return // a slider, a number or a chosen style has its own arrows
    if (!pressed || !hasResult || focus?.matches('input:not([type=radio], [type=checkbox], [type=range])')) return
    if (!keysAnywhere && !focus?.closest('.stage')) return
    if (typeof pressed === 'number') choose(STYLE_ORDER[pressed - 1])
    else if (pressed === 'grid') toggleGrid()
    else if (pressed === 'magnifier') magnify = !magnify
    else {
      const view = pressed === 'previous' || pressed === 'next' ? VIEWS[(VIEWS.indexOf(mode) + step + VIEWS.length) % VIEWS.length] : pressed
      setMode(view)
      announce(viewName())
    }
  }
  function onTransfer(e: ClipboardEvent | DragEvent) {
    clearDrag()
    if ('dataTransfer' in e && e.dataTransfer?.types.includes(internalDrag)) return
    const data = 'clipboardData' in e ? e.clipboardData : e.dataTransfer
    const source = transferredImage(data) ?? (e.type === 'drop' ? data?.files[0] : null)
    // A regular paste, including a number in a focused size field, stays native.
    if (!source) {
      if (e.type === 'drop' && canDrop(data)) e.preventDefault()
      return
    }
    e.preventDefault()
    document.querySelector<HTMLDialogElement>('dialog[open]')?.close()
    document.querySelector<HTMLElement>(':popover-open')?.hidePopover()
    if (source instanceof URL) void openLink(source)
    else void openFile(source, e.type === 'paste' ? null : source.name)
  }
  // Drag payloads are protected until drop, but their MIME types stay visible.
  const internalDrag = 'application/x-pixilate-internal'
  function markInternal(e: DragEvent) { e.dataTransfer?.setData(internalDrag, '1') }
  function onDragOver(e: DragEvent) {
    if (e.dataTransfer?.types.includes(internalDrag) || !canDrop(e.dataTransfer)) return
    e.preventDefault()
    e.dataTransfer!.dropEffect = 'copy'
    dragging = true
  }
  function clearDrag() { dragging = false }
  function onDragLeave(e: DragEvent) { if (!e.relatedTarget) clearDrag() }
</script>

<svelte:window onkeydown={onKey} onpaste={onTransfer} ondragstart={markInternal} ondragover={onDragOver} ondragenter={onDragOver}
  ondragleave={onDragLeave} ondrop={onTransfer} ondragend={clearDrag} onblur={clearDrag} />

<input bind:this={picker} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onchange={onPick} />
<div class="sr-only" role="status" aria-live="polite">{live}</div>
<a class="skip" href="#save">{t('skip')}</a>

<Header sample={stagingSample ? starter : file?.sample ?? null} name={documentName} {filename} detailsEnabled={!!info}
  inspectorOpen={side ? inspectorOpen : null} oninspector={() => (inspectorOpen = !inspectorOpen)}
  {keysAnywhere} onkeys={setKeysAnywhere} reset={side ? canReset ? resetEdits : null : undefined}
  onpick={() => picker.click()} onpaste={paste} onexample={example} ondetails={() => (detailsOpen = true)}>
  <Export w={cand?.width} h={cand?.height} {scale} disabled={saveWhy} primary={ready}
    onscale={(s) => (exportScale = s)} onsave={save} oncopy={copyPng} onshare={share} {canCopy} {canShare} />
</Header>

<main class={['stage-area', { working: busy.pill }]}>
  <ViewBar enabled={hasResult} mode={viewMode} onmode={(next) => { setMode(next); if (next === 'loop') announce(viewName()) }} {showGrid} ongrid={toggleGrid} {magnify} onmagnify={() => (magnify = !magnify)}
    {gridWhy} {caption} loopSide={viewMode === 'loop' && cand && !busy.pill ? loopBefore ? 'before' : 'after' : null}
    {zoomText} zoomTitle={zoomTip(z)} onzoom={zoomBy}>
    <Stage
      candidate={cand} keep={part ? result?.frame : null}
      source={{ url: file && info ? file.url : '', width: info?.width ?? 0, height: info?.height ?? 0 }}
      thumbnail={stagingSample ? import.meta.env.BASE_URL + 'samples/lighthouse-thumb.png' : ''}
      {report} cuts={sourceCuts} {measure} mode={viewMode} {loopBefore} whole={gridOpen && mode === 'before'} editing={gridOpen} {magnify} {showGrid} {zoom} bind:fitz bind:dpr bind:cell
      dim={status === 'failed'} faded={status === 'analysing'}
      label={cand ? artLabel(cand.width, cand.height, colours, shownStyle, z) : ''}
      onpeek={(v) => (peek = v)} onzoom={zoomBy} onfit={() => (zoom = null)}
    />
    {#if !stagingSample && status === 'empty'}
      <div class="placeholder"><button class="pill-btn" onclick={() => example(starter)}>{t('retryExample')}</button></div>
    {/if}
    {#if linkRequest || (looking && status === 'analysing') || busy.pill}
      <div class="progress" role="presentation">
        <div class="pill">
          <span class="spinner" aria-hidden="true"></span><span class="static-working">{t('working')}</span>
          <span>{linkRequest ? t('fetching') : status === 'analysing' ? t('looking') : t('making')}</span>
          {#if linkRequest}
            <button class="stopbtn" onclick={() => { beginRead(); announce(t('stopped')) }}>{t('stop')}</button>
          {:else if busy.stop && status === 'converting'}
            <button class="stopbtn" onclick={stop}>{t('stop')}</button>
          {/if}
        </div>
        {#if busy.slow}<p class="small slow">{t('slow')}</p>{/if}
      </div>
    {/if}
  </ViewBar>
  {#if error && status === 'failed'}
    <div class="file-banner" role="alert">
      <p>{errInfo!.message}</p>
      <div class="row">
        <button class="glass-btn glass-btn--secondary glass-btn--sm glass-btn--auto" onclick={() => fix(errInfo!.fix)}>{errInfo!.label}</button>
        {#if errInfo!.fix === 'retry'}<button class="linkish" onclick={() => copyText(`${error!.code}: ${error!.message}`)}>{t('copyDetails')}</button>{/if}
      </div>
    </div>
  {:else if fileErr}
    <div class="file-banner" role="alert">
      <p>{fileError(fileErr.code, fileErr.name)}</p>
      <div class="row">
        <button class="glass-btn glass-btn--secondary glass-btn--sm glass-btn--auto" onclick={() => picker.click()}>{t('chooseAnother')}</button>
        <button class="icon-btn" aria-label={t('dismiss')} onclick={() => (fileErr = null)}><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#x" /></svg></button>
      </div>
    </div>
  {/if}
</main>

{#snippet headTitle(title: string, glyph: string)}
  <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#{glyph}" /></svg>{title}
{/snippet}
{#snippet sectionHead(id: string, title: string, glyph: string)}
  <div class="section-head">
    <h2 class="block-title" id="h-{id}" tabindex="-1" bind:this={heads[id]}>
      {#if id === 'size' && info}
        <button class="section-toggle" aria-expanded={presetsOpen} onclick={() => (presetsOpen = !presetsOpen)}>
          {@render headTitle(title, glyph)}<span class="value">{t('sizePresets')}</span>
          <svg class="icon chevron" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#chevron-down" /></svg>
        </button>
      {:else}{@render headTitle(title, glyph)}{/if}
    </h2>
    {#if id === 'style' && overridden}
      <button class="text-action" onclick={useBest}>{t('useBest')}</button>
    {:else if id === 'style' && result}
      <span class="recommended">{t('recommended')}</span>
    {:else if id === 'colours' && colours != null}
      <span class="small muted num" title={coloursUsed(colours, report?.output?.colorsAllowed ?? null)}>{coloursUsed(colours, null)}</span>
    {:else if id === 'tools' && !side && canReset}
      <button class="text-action" onclick={resetEdits}>{t('reset')}</button>
    {/if}
    {#if !side}
      <button class="text-action close-panel" onclick={() => toggleSection(id)}>{t('done')}</button>
    {/if}
  </div>
{/snippet}

<aside id="inspector" class={['dock glass-card', { side }]} inert={side && !inspectorOpen} aria-label={t('settings')}>
  <!-- Keep a focused phone field available if the layout switches back to a side inspector. -->
  <div class="dock-scroll" onfocusin={() => (inspectorOpen = true)}>
    <section class="block sizing" id="panel-size" hidden={!side && openSection !== 'size'} aria-labelledby="h-size">
      {@render sectionHead('size', t('size'), 'ruler')}
      {#if info}
        <SizePicker {size} W={shape[0]} H={shape[1]} {info} onmeasure={(on) => (measure = on)} {presetsOpen}
          heading={status === 'needs' ? t('needStopped') : null} onretry={run}
          {fitShown} onchange={setSize} bind:editing={sizeDraft} />
        <GridOverride {grid} detected={detectedGrid(info)} {info} open={gridOpen}
          state={relation} {size} found={info.grid.suggestedSize} match={partGrid} others={otherGrids(info)} onmatch={matchGrid}
          bind:editing={gridDraft} ontoggle={toggleGridEditor} onchange={setGrid} {showGrid} onlines={toggleGrid} />
      {:else}
        <p class="small muted">{!file && !loadingStarter ? t('openPrompt') : t('analysing')}</p>
      {/if}
    </section>

    <section class="block style-choice" id="panel-style" hidden={!side && openSection !== 'style'} aria-labelledby="h-style">
      {@render sectionHead('style', t('style'), 'layers')}
      {#if display}
        <StylePicker hasGrid={!!(grid ?? detectedGrid(info))} result={display} source={info!.original} {shown} onchoose={choose} onpointer={focusStage} onsize={focusSize} />
        {#if stoppedFlash}<p class="notes">{t('stopped')}</p>{/if}
        {#if status !== 'failed' && result && styleWarnings.some((w) => w.list.length)}
          <!-- Keeps its place while any style has a warning, so switching to one without never moves the page. -->
          <details class="style-info" class:quiet={!warningCount}>
            <summary>
              <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#triangle-alert" /></svg>
              {t('technicalWarnings')} · {warningCount}
              <svg class="icon chevron" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#chevron-down" /></svg>
            </summary>
            <div class="stack">
              {#each styleWarnings as { id, list } (id)}
                <div class="notes" class:on={id === shown}>
                  {#each list as warning (warning)}<p>{warning}</p>{/each}
                </div>
              {/each}
            </div>
          </details>
        {/if}
      {:else if stagingSample}
        <div class="style-loading" aria-busy="true" aria-label={t('analysing')}>
          <span></span><span></span><span></span><span></span><span></span><span></span>
        </div>
      {/if}
    </section>

    <section class="block" id="panel-colours" hidden={!side && openSection !== 'colours'} aria-labelledby="h-colours">
      {@render sectionHead('colours', t('colours'), 'palette')}
      <fieldset disabled={!result}>
        <Colours {swatches} value={tools.colors} onchange={(colors) => setTools({ ...tools, colors })} />
      </fieldset>
    </section>

    <section class="block" id="panel-tools" hidden={!side && openSection !== 'tools'} aria-labelledby="h-tools">
      {@render sectionHead('tools', t('tools'), 'sliders-horizontal')}
      <fieldset disabled={!result}>
        <Tools {tools} {size} hasAlpha={!!info?.hasAlpha} report={result && status !== 'failed' ? report : null} {bgKept} onchange={setTools} />
      </fieldset>
    </section>
  </div>
  {#if !side}
    <div class="mobile-tools" role="group" aria-label={t('settings')}>
      {#each compactSections as item (item.id)}
        <button aria-expanded={openSection === item.id} aria-controls="panel-{item.id}" bind:this={btns[item.id]} aria-label={item.label}
          disabled={item.id === 'size' ? !info : item.id === 'style' ? !display : !result} title={item.value ? `${item.title} · ${item.value}` : item.title} onclick={() => toggleSection(item.id)}>
          <span class="icon-wrap">
            <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#{item.icon}" /></svg>
            {#if (item.id === 'tools' && (tools.background || tools.trim)) || (item.id === 'colours' && tools.colors !== 'auto') || (item.id === 'size' && dirty)}
              <span class="active-dot"></span>
            {/if}
          </span>
          <span>{item.title}</span>
        </button>
      {/each}
    </div>
  {/if}
</aside>

<Details open={detailsOpen} onclose={() => (detailsOpen = false)} variant={side ? 'center' : 'sheet'}
  {info} result={display} {shown} {ready} {toast} onrecipe={saveRecipe} oncopyhash={(hash) => copyText(hash)}
  oncopycolours={(list) => copyText(list.join('\n'), copiedColours(list.length))} />

<div class="toast" class:on={!!toast} aria-hidden="true"><span class="num">{toast}</span></div>
{#if dragging}<div class="drop" aria-hidden="true"><p>{t('dropHere')}</p></div>{/if}

<style>
  .progress {
    position: absolute; inset: 8px 0 auto; display: flex; flex-direction: column; align-items: center; gap: 8px;
    pointer-events: none;
  }
  .pill {
    display: flex; align-items: center; gap: 10px; padding: 6px 6px 6px 16px; min-height: 44px; border-radius: 12px; pointer-events: auto;
    background: var(--surface-solid); border: 1px solid var(--gl-border-subtle); box-shadow: var(--menu-shadow); font-weight: 500;
  }
  .pill:not(:has(.stopbtn)) { padding-right: 16px; }
  .stopbtn {
    min-height: 36px; padding: 0 16px; border-radius: 8px; border: 1.5px solid var(--gl-border-medium);
    background: var(--stage-bg); cursor: pointer; font-weight: 600;
  }
  @media (pointer: coarse) { .stopbtn { min-height: 44px; } }
  .slow { padding: 4px 12px; border-radius: 7px; background: var(--surface-solid); }
  .stage-area.working :global(.frame), .stage-area.working :global(.whole) { opacity: 0.55; }
  .file-banner {
    position: absolute; top: 12px; left: 50%; transform: translateX(-50%); width: min(calc(100% - 24px), 520px);
    z-index: 1; overflow: auto; max-height: calc(var(--app-h, 100dvh) - 104px);
    display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; padding: 8px 8px 8px 16px;
    border-radius: 14px; background: var(--surface-solid); border: 1px solid var(--gl-color-error-border); box-shadow: var(--menu-shadow);
  }
  .file-banner p { flex: 1 1 220px; overflow-wrap: anywhere; }
  .placeholder { position: absolute; inset: 0; display: grid; place-items: center; }
  .style-loading { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); align-items: start; gap: 33px 8px; min-height: 230px; }
  .style-loading span { border-radius: 7px; background: var(--field); aspect-ratio: 8 / 5; }
  .style-info summary { display: flex; align-items: center; gap: 8px; cursor: pointer; list-style: none; font-size: .8125rem; min-height: 36px; color: var(--gl-color-text-muted); }
  .style-info summary::-webkit-details-marker { display: none; }
  .style-info summary:hover { color: var(--gl-color-text-heading); }
  .style-info.quiet { visibility: hidden; }
  .style-info .icon { flex: none; width: 16px; height: 16px; }
  .style-info .chevron { margin-inline-start: auto; }
  .style-info[open] .chevron { transform: rotate(180deg); }
  @media (pointer: coarse) { .style-info summary { min-height: 44px; } }
  @media (pointer: coarse) { .style-choice .recommended { min-height: 44px; } }
  .recommended { display: flex; align-items: center; min-height: 24px; font-size: .8125rem; font-weight: 450; color: var(--gl-color-text-muted); }
  .close-panel { margin-inline-start: 8px; }
  .mobile-tools { display: grid; grid-template-columns: repeat(4, minmax(min-content, 1fr)); gap: 2px; border-top: 1px solid var(--gl-border-subtle); padding: 4px 6px max(6px, env(safe-area-inset-bottom)); }
  .mobile-tools button {
    background: transparent; border: 0; min-width: 0; padding: 2px 4px; border-radius: 9px; cursor: pointer; min-height: 62px; display: flex;
    flex-direction: column; align-items: center; justify-content: center; gap: 5px; color: var(--gl-color-text-muted); font-size: .8125rem; font-weight: 550;
  }
  .mobile-tools button[aria-expanded="true"] { color: var(--ring); background: var(--accent-bg); }
  .mobile-tools .icon { width: 21px; height: 21px; }
  .mobile-tools span { max-width: 100%; overflow-wrap: break-word; }
  .mobile-tools .icon-wrap { position: relative; display: flex; }
  .active-dot { position: absolute; width: 6px; height: 6px; top: -2px; right: -7px; background: var(--ring); border-radius: 50%; }
  @media (max-height: 520px) { .mobile-tools button { min-height: 50px; } }
  @container (max-width: 18rem) {
    .mobile-tools { grid-template-columns: 1fr 1fr; }
    .mobile-tools button { min-height: 44px; }
    .mobile-tools .icon-wrap { display: none; }
  }
  .toast {
    position: fixed; z-index: 1100; left: 50%; top: calc(env(safe-area-inset-top) + 64px); transform: translate(-50%, -8px);
    max-width: calc(100vw - 32px); padding: 10px 16px; border-radius: 14px; pointer-events: none; opacity: 0;
    background: var(--surface-solid); color: var(--gl-color-text); border: 1px solid var(--gl-border-medium);
    box-shadow: var(--menu-shadow); font-size: .875rem; font-weight: 500; transition: opacity 150ms, transform 150ms;
  }
  .toast.on { opacity: 1; transform: translate(-50%, 0); }
  .drop {
    pointer-events: none; position: fixed; inset: 8px; z-index: 1500; border: 3px dashed var(--ring); border-radius: 14px;
    display: grid; place-items: center; font-size: 1.3125rem; font-weight: 600;
    background: color-mix(in srgb, var(--surface-solid) 80%, transparent);
    backdrop-filter: blur(var(--gl-blur-soft)); -webkit-backdrop-filter: blur(var(--gl-blur-soft));
  }
</style>

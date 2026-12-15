<script lang="ts">
  import icons from '../lib/icons.svg?no-inline'
  import { t } from '../lib/i18n.ts'
  import type { Candidate, Report, Zoom } from '../lib/types.ts'
  import { beforeRect, fitZoom, pinchZoom, visibleSpan } from '../lib/geometry.ts'
  import { sourceAlt, splitValue } from '../lib/copy.ts'

  interface Point { x: number; y: number }
  type Lines = { x: number[]; y: number[]; warp: NonNullable<Report['grid']>['warp'] }
  interface Props { candidate?: Candidate | null; source: { url: string; width: number; height: number }; thumbnail?: string; report?: Report | null; cuts?: Lines | null; measure?: boolean; mode?: string; showGrid?: boolean; zoom?: number | null; fitz?: number; dpr?: number; dim?: boolean; faded?: boolean; label?: string; onpeek: (peek: boolean) => void; onzoom: Zoom; onfit: () => void; onstyle: (index: number) => void; ontoggle: () => void; ongrid: () => void }

  let {
    candidate = null, source, thumbnail = '', report = null, cuts = null, measure = false, mode = 'after', showGrid = false,
    zoom = null, fitz = $bindable(1), dpr = $bindable(1), dim = false, faded = false, label = '',
    onpeek, onzoom, onfit, onstyle, ontoggle, ongrid,
  }: Props = $props()

  let el = $state<HTMLDivElement>(undefined!)
  let art = $state<HTMLDivElement>(undefined!)
  // Wrapped controls can leave a fractional viewport. Keep the full Fit inset.
  let bounds = $state<DOMRectReadOnly>()
  const width = $derived(bounds?.width ?? 0), height = $derived(bounds?.height ?? 0)
  const padding = $derived(width >= 650 && height >= 420 ? 12 : 8)
  let scrollX = $state(0), scrollY = $state(0)
  function readScroll() {
    scrollX = el.scrollLeft
    scrollY = el.scrollTop
  }

  // A bundled preview and its live conversion share one fit and one scroll region.
  let thumbnailW = $state(0), thumbnailH = $state(0)
  const w = $derived(candidate?.width ?? (thumbnail ? thumbnailW : 0))
  const h = $derived(candidate?.height ?? (thumbnail ? thumbnailH : 0))
  const z = $derived(zoom ?? fitz)
  const p = $derived(z / dpr) // CSS px per art pixel
  const before = $derived(!!candidate && mode === 'before' && !!report)
  const split = $derived(!!candidate && mode === 'split' && !!report)
  // Original is the unmodified decoded buffer. Keep a single rasterization at
  // fractional zoom, where <img> and <canvas> can round opposite ways.
  const original = $derived(report?.path === 'noop')
  let position = $state(50)
  // Only manual views have scroll space beyond the art. Leave an edge in reach.
  const gutterX = $derived(zoom == null ? padding : width - Math.min(64, width / 2, w * p / 2))
  const gutterY = $derived(zoom == null ? padding : height - Math.min(64, height / 2, h * p / 2))
  const visibleX = $derived(visibleSpan(w * p, width, scrollX, gutterX))
  const visibleY = $derived(visibleSpan(h * p, height, scrollY, gutterY))
  const seam = $derived(visibleX.start + visibleX.length * position / 100)

  // Before geometry in output pixels: the whole source placed so that src lands on dst.
  const geo = $derived.by(() => {
    if (!candidate || !report) return null
    const { src, dst } = beforeRect(report, source.width, source.height)
    const kx = dst[2] / (src[2] - src[0]), ky = dst[3] / (src[3] - src[1])
    const img = [dst[0] - src[0] * kx, dst[1] - src[1] * ky, source.width * kx, source.height * ky]
    const full = src[0] === 0 && src[1] === 0 && src[2] === source.width && src[3] === source.height
    return { dst, img, full }
  })
  // The frame: the art box (After) or its union with the source extent (Before), in output pixels.
  const frame = $derived.by(() => {
    if (!before || !geo) return [0, 0, w, h]
    const [l, t, iw, ih] = geo.img
    // Allow an asymmetrically cropped result to stay centred even at Fit.
    const mx = Math.max(0, ((width - 2 * padding) / p - w) / 2)
    const my = Math.max(0, ((height - 2 * padding) / p - h) / 2)
    return [Math.min(-mx, l), Math.min(-my, t), Math.max(w + mx, l + iw), Math.max(h + my, t + ih)]
  })
  // One path of grid lines over the source. Uneven squares have cuts per band: a line steps through its bands.
  const lines = $derived.by(() => {
    if (!cuts) return ''
    const { x, y, warp } = cuts, r = (v: number) => Math.round(v * 10) / 10
    const along = (straight: number[], bands: { at: number[]; cuts: number[][] } | undefined, from: number, to: number, down: boolean) => straight.map((v, i) => {
      const at = (a: number, b: number) => down ? `${r(a)} ${r(b)}` : `${r(b)} ${r(a)}`
      if (!bands) return `M${at(v, from)}L${at(v, to)}`
      const points = bands.at.map((c, b) => at(bands.cuts[b][i], c))
      return `M${[at(bands.cuts[0][i], from), ...points, at(bands.cuts.at(-1)![i], to)].join('L')}`
    }).join('')
    return along(x, warp?.x, y[0], y.at(-1)!, true) + along(y, warp?.y, x[0], x.at(-1)!, false)
  })

  // Fit: recomputed on stage resize and on a DPR change.
  $effect(() => {
    if (w) fitz = fitZoom({ width: width - 2 * padding, height: height - 2 * padding }, w, h, dpr)
  })
  $effect(() => {
    const q = matchMedia(`(resolution: ${dpr}dppx)`)
    const on = () => (dpr = devicePixelRatio || 1)
    on()
    q.addEventListener('change', on)
    return () => q.removeEventListener('change', on)
  })

  function draw(canvas: HTMLCanvasElement) {
    if (!candidate) return
    canvas.width = candidate.width
    canvas.height = candidate.height
    canvas.getContext('2d')!.putImageData(new ImageData(candidate.rgba as Uint8ClampedArray<ArrayBuffer>, candidate.width, candidate.height), 0, 0)
  }

  // Preserve the image point under a wheel cursor or the midpoint of a pinch.
  // For toolbar zoom and inspector resizing, preserve the centre of the old view.
  const layout = $derived({ w, h, p, frame, width, height, fit: zoom == null })
  let previous: typeof layout | undefined
  interface Anchor { image: Point; view: Point }
  let anchor: Anchor | null = null

  function local(x: number, y: number) {
    const r = el.getBoundingClientRect()
    return { x: x - r.left, y: y - r.top }
  }
  function imagePoint(point: Point) {
    const a = art.getBoundingClientRect(), s = el.getBoundingClientRect()
    return { x: (s.left + point.x - a.left) / a.width, y: (s.top + point.y - a.top) / a.height }
  }
  function align({ image, view }: Anchor) {
    const a = art.getBoundingClientRect(), s = el.getBoundingClientRect()
    el.scrollBy(a.left + a.width * image.x - s.left - view.x, a.top + a.height * image.y - s.top - view.y)
    readScroll()
  }
  $effect.pre(() => {
    const next = layout
    if (anchor || next.fit || !art || !previous || previous.w !== next.w || previous.h !== next.h) return
    const image = imagePoint({ x: previous.width / 2, y: previous.height / 2 })
    anchor = { image, view: { x: next.width / 2, y: next.height / 2 } }
  })
  $effect(() => {
    const next = layout
    previous = next
    if (art) align(anchor ?? { image: { x: 0.5, y: 0.5 }, view: { x: next.width / 2, y: next.height / 2 } })
    anchor = null
  })

  function zoomAt(dir: number, view: Point, value?: number, image = imagePoint(view)) {
    if (value === zoom) {
      align({ view, image })
      return
    }
    anchor = { view, image }
    onzoom(dir, value)
    // At a zoom limit no layout update will consume the anchor.
    queueMicrotask(() => { anchor = null })
  }
  function pan(dx: number, dy: number) {
    if (!dx && !dy) return
    if (zoom != null) {
      el.scrollBy(-dx, -dy)
      return
    }
    // Leave automatic Fit on first drag so even a fully visible image can move.
    const centre = { x: width / 2, y: height / 2 }
    zoomAt(0, { x: centre.x + dx, y: centre.y + dy }, z, imagePoint(centre))
  }

  $effect(() => {
    let delta = 0, last = -Infinity
    const onWheel = (e: WheelEvent) => {
      if (!candidate || !e.deltaY) return
      e.preventDefault()
      const point = local(e.clientX, e.clientY)
      // Trackpad pinch arrives as a stream of small Ctrl-wheel events.
      if (e.ctrlKey && !e.deltaMode) {
        zoomAt(0, point, pinchZoom(z, Math.exp(-e.deltaY / 100), fitz))
        return
      }
      // Respond to the first notch immediately. Group tiny trackpad deltas.
      const first = e.timeStamp - last > 120
      if (first || delta * e.deltaY < 0) delta = 0
      last = e.timeStamp
      delta += e.deltaY
      if (!first && !e.deltaMode && Math.abs(delta) < 48) return
      zoomAt(delta < 0 ? 1 : -1, point)
      delta = 0
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  })

  const pts = new Map<number, Point>()
  let hold: ReturnType<typeof setTimeout> | number = 0, peeking = false
  let pinch: { distance: number; z: number; image: Point } | null = null
  let start: Point | null = null, lastTap: (Point & { time: number }) | null = null
  let restore = 50 // the divider before a press moved it
  let dividing = $state(false), panning = $state(false)
  function fingers() {
    const [a, b] = [...pts.values()]
    return { midpoint: local((a.x + b.x) / 2, (a.y + b.y) / 2), distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) }
  }
  function endPeek() {
    clearTimeout(hold)
    if (peeking) { peeking = false; onpeek(false) }
  }
  function cancel() {
    endPeek()
    for (const id of pts.keys()) if (el?.hasPointerCapture(id)) el.releasePointerCapture(id)
    pts.clear()
    pinch = start = lastTap = null
    panning = dividing = false
  }
  $effect(() => {
    void source.url
    position = 50
    return cancel
  })
  function placeDivider(x: number) {
    if (!visibleX.length) return
    const offset = x - art.getBoundingClientRect().left - visibleX.start
    position = Math.max(0, Math.min(100, offset * 100 / visibleX.length))
  }
  function down(e: PointerEvent) {
    if (!candidate || e.button < 0 || e.button > 2 || pts.size >= 2) return
    // Own the gesture on the range track as well. In Split, like a slider track,
    // a press moves the divider under the pointer at once and a drag carries it.
    // A second finger can always start a pinch.
    e.preventDefault()
    if (!pts.size) el.focus({ preventScroll: true })
    try { el.setPointerCapture(e.pointerId) } catch {} // synthetic or already-released pointers
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY })
    endPeek()
    if (pts.size === 2) {
      // Fingers rarely land together. Undo the first one's jump unless it was already a drag.
      if (dividing && start) position = restore
      start = lastTap = null
      dividing = false
      panning = true
      const { midpoint, distance } = fingers()
      pinch = { distance, z, image: imagePoint(midpoint) }
      return
    }
    const primary = e.button === 0
    dividing = primary && split
    panning = !primary
    start = primary ? { x: e.clientX, y: e.clientY } : null
    if (dividing) {
      restore = position
      placeDivider(e.clientX)
    } else if (primary) {
      hold = setTimeout(() => { start = null; peeking = true; onpeek(true) }, 450)
    }
  }
  function move(e: PointerEvent) {
    const q = pts.get(e.pointerId)
    if (!q) return
    // Track the divider exactly, even inside the tap slop.
    if (dividing && split) placeDivider(e.clientX)
    const dx = e.clientX - q.x, dy = e.clientY - q.y
    if (start && Math.hypot(dx, dy) < (e.pointerType === 'mouse' ? 3 : 8)) return
    endPeek()
    start = lastTap = null
    q.x = e.clientX; q.y = e.clientY
    if (pinch) {
      const { midpoint, distance } = fingers()
      zoomAt(0, midpoint, pinchZoom(pinch.z, distance / pinch.distance, fitz), pinch.image)
    } else if (!dividing) {
      panning = true
      pan(dx, dy)
    }
  }
  function up(e: PointerEvent) {
    if (!pts.delete(e.pointerId)) return
    endPeek()
    pinch = null
    if (pts.size) return
    panning = dividing = false
    const tap = start
    start = null
    if (!tap || e.type !== 'pointerup') return
    if (split) {
      lastTap = null
      return
    }
    const time = performance.now()
    const point = local(e.clientX, e.clientY)
    if (lastTap && time - lastTap.time < 300 && Math.hypot(tap.x - lastTap.x, tap.y - lastTap.y) < 24) {
      if (zoom == null) zoomAt(0, point, Math.ceil(z * 2))
      else onfit()
      lastTap = null
    } else {
      lastTap = { ...tap, time }
      if (zoom != null) pan(width / 2 - point.x, height / 2 - point.y)
    }
  }

  function key(e: KeyboardEvent) {
    if (e.target !== el || e.ctrlKey || e.metaKey || e.altKey || !candidate) return
    const k = e.key
    if (k >= '1' && k <= '5') onstyle(+k - 1)
    else if (k === ' ') { e.preventDefault(); if (!e.repeat) { peeking = true; onpeek(true) } }
    else if (k === 'b' || k === 'B') ontoggle()
    else if (k === 'g' || k === 'G') ongrid()
    else if (k === '+' || k === '=') onzoom(1)
    else if (k === '-' || k === '_') onzoom(-1)
    else if (k === '0') onfit()
    else if (ARROWS[k]) {
      e.preventDefault()
      const s = Math.max(1, p) * (e.shiftKey ? 10 : 1) // one art pixel x zoom
      pan(-ARROWS[k][0] * s, -ARROWS[k][1] * s)
    }
  }
  const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
  function keyup(e: KeyboardEvent) { if (e.key === ' ') endPeek() }

  const px = (v: number) => `${v * p}px`
</script>

<svelte:window onblur={cancel} />

<!-- The preview is a focusable scroll region with its own gestures and keys (spec §8.4, §11). -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
  bind:this={el}
  bind:contentRect={bounds}
  style:--padding="{padding}px"
  style:--gutter-x="{gutterX}px"
  style:--gutter-y="{gutterY}px"
  class={['stage', { interactive: !!candidate, comparing: split, panning, dividing }]}
  oncontextmenu={(e) => { if (candidate) e.preventDefault() }}
  onauxclick={(e) => { if (candidate) e.preventDefault() }}
  tabindex="0"
  role="group"
  aria-label={t('preview')}
  onpointerdown={down}
  onpointermove={move}
  onpointerup={up}
  onpointercancel={up}
  onlostpointercapture={up}
  onscroll={readScroll}
  onblur={cancel}
  onkeydown={key}
  onkeyup={keyup}
>
  <div class="wrap">
    {#if candidate}
      <div class={['frame', { dim }]} style:width={px(frame[2] - frame[0])} style:height={px(frame[3] - frame[1])}>
        <div
          bind:this={art}
          class={['art', { checker: report?.output?.transparent }]}
          style:--seam={split ? `${seam}px` : '0px'}
          style:left={px(-frame[0])} style:top={px(-frame[1])} style:width={px(w)} style:height={px(h)}
        >
          <!-- Never clip or rescale the result when entering Split. At fractional
               zoom a new clipping layer can shift nearest-neighbour sampling. -->
          <div class={['pic', { hidden: before && !original }]} role="img" aria-label={label} aria-hidden={before}>
            <canvas {@attach draw}></canvas>
            {#if showGrid && !before && p >= 6}
              <div class="pixgrid" class:splitGrid={original && split} style:background-size="{p}px {p}px" aria-hidden="true"></div>
            {/if}
          </div>
          {#if (before || split) && geo}
            <!-- The source's opaque checker masks the result even in transparent areas. -->
            <div class={['source', { checker: !original, split }]}>
              <div
                class={['crop', { outline: before && !geo.full }]}
                style:left={px(geo.dst[0])} style:top={px(geo.dst[1])}
                style:width={px(geo.dst[2])} style:height={px(geo.dst[3])}
              >
                <div
                  class="original"
                  style:left={px(geo.img[0] - geo.dst[0])} style:top={px(geo.img[1] - geo.dst[1])}
                  style:width={px(geo.img[2])} style:height={px(geo.img[3])}
                >
                  <img class="src" class:shared={original} class:sharp={geo.img[2] * z >= source.width && geo.img[3] * z >= source.height}
                    src={source.url} alt={sourceAlt(source.width, source.height)} draggable="false" />
                  {#if before && showGrid && lines}
                    <svg class="cuts" aria-hidden="true" viewBox="0 0 {source.width} {source.height}" preserveAspectRatio="none">
                      <path class="edge" d={lines} /><path d={lines} />
                    </svg>
                  {/if}
                </div>
              </div>
            </div>
          {/if}
          {#if measure && !before}
            <div class="measure" aria-hidden="true"><span class="small num">{w} × {h} px</span></div>
          {/if}
          {#if split}
            <div
              class="comparison"
              style:left="{visibleX.start}px" style:top="{visibleY.start}px"
              style:width="{visibleX.length}px" style:height="{visibleY.length}px"
              style:--position="{position}%"
            >
              <div class="divider" aria-hidden="true"></div>
              <input
                type="range" min="0" max="100" step="any" bind:value={position}
                aria-label={t('splitPosition')} aria-valuetext={splitValue(Math.round(position))}
              />
              <svg class="handle" viewBox="-6 -6 36 36" aria-hidden="true"><use href="{icons}#chevrons-left-right" width="24" height="24" /></svg>
            </div>
          {/if}
        </div>
      </div>
    {:else if thumbnail}
      <img class="sample" alt="" src={thumbnail} bind:naturalWidth={thumbnailW} bind:naturalHeight={thumbnailH}
        style:width={px(w)} style:height={px(h)} draggable="false" />
    {:else if source.url}
      <img class={['whole', { faded, sharp: (width - 2 * padding) * dpr >= source.width && (height - 2 * padding) * dpr >= source.height }]} src={source.url} style:--aspect={source.width / source.height}
        alt={sourceAlt(source.width, source.height)} draggable="false" />
    {/if}
  </div>
</div>

<style>
  .stage {
    position: absolute; inset: 0 env(safe-area-inset-right) 0 env(safe-area-inset-left); overflow: auto; touch-action: none; overscroll-behavior: contain;
    outline-offset: -3px; user-select: none; -webkit-user-select: none;
    container-type: size; overflow-anchor: none; scrollbar-width: none;
  }
  .interactive { cursor: grab; -webkit-touch-callout: none; }
  .interactive.comparing { cursor: ew-resize; }
  .panning, .panning .divider { cursor: grabbing; }
  .dividing { cursor: ew-resize; }
  .wrap {
    display: grid; place-items: center; min-width: 100%; min-height: 100%; width: max-content;
    padding: var(--gutter-y) var(--gutter-x); box-sizing: border-box; overflow: clip;
  }
  .frame { position: relative; }
  .frame.dim { opacity: 0.4; }
  .art, .crop, .original, .comparison { position: absolute; }
  .sample, .art canvas, .sharp { display: block; image-rendering: pixelated; image-rendering: crisp-edges; }
  .art, .whole, .sample { box-shadow: var(--art-shadow); }
  .pic, .source, .cuts { position: absolute; inset: 0; }
  .pic.hidden { visibility: hidden; }
  .source { pointer-events: none; }
  .shared { opacity: 0; }
  .splitGrid { clip-path: inset(0 0 0 var(--seam)); }
  .source.split { clip-path: inset(0 calc(100% - var(--seam)) 0 0); }
  .split .crop { overflow: clip; }
  .art canvas { width: 100%; height: 100%; }
  .checker {
    background-color: var(--checker-a);
    background-image: conic-gradient(var(--checker-b) 25%, transparent 0 50%, var(--checker-b) 0 75%, transparent 0);
    background-size: 24px 24px;
  }
  .pixgrid {
    position: absolute; inset: 0; pointer-events: none;
    background-image:
      linear-gradient(to right, color-mix(in srgb, CanvasText 35%, transparent) 1px, transparent 1px),
      linear-gradient(to bottom, color-mix(in srgb, CanvasText 35%, transparent) 1px, transparent 1px);
  }
  .src, .cuts { display: block; width: 100%; height: 100%; max-width: none; }
  .cuts { overflow: visible; }
  .cuts path { fill: none; stroke: #fff; stroke-opacity: .75; stroke-width: 1; vector-effect: non-scaling-stroke; }
  .cuts .edge { stroke: #000; stroke-opacity: .4; stroke-width: 3; }
  .measure { position: absolute; inset: -3px; border: 2px solid var(--ring); pointer-events: none; }
  .measure span {
    position: absolute; left: 50%; top: 6px; transform: translateX(-50%); padding: 2px 8px; border-radius: 6px; white-space: nowrap;
    background: var(--floating); color: var(--gl-color-text); border: 1px solid var(--gl-border-subtle);
  }
  .outline::after { content: ''; position: absolute; inset: 0; outline: 2px dashed #fff; box-shadow: 0 0 0 2px #000; }
  .whole {
    display: block; width: min(100cqw - 2 * var(--padding), (100cqh - 2 * var(--padding)) * var(--aspect)); height: auto;
  }
  .whole.faded { opacity: 0.6; }

  .divider {
    position: absolute; left: var(--position); top: 0; bottom: 0; width: 44px; transform: translateX(-50%);
    display: flex; justify-content: center; cursor: ew-resize;
  }
  .divider::before {
    content: ''; width: 2px; background: white;
    box-shadow: 0 0 0 1px rgb(0 0 0 / 40%), 0 0 5px rgb(0 0 0 / 24%);
  }
  /* Extend the track by half a thumb on each side so its travel matches the image exactly. */
  .comparison input {
    appearance: none; position: absolute; left: -22px; top: 50%; transform: translateY(-50%);
    width: calc(100% + 44px); height: 44px; padding: 0; border: 0; margin: 0;
    opacity: 0; cursor: inherit; touch-action: none;
  }
  .comparison input::-webkit-slider-thumb { appearance: none; width: 44px; height: 44px; }
  .comparison input::-moz-range-thumb { width: 44px; height: 44px; border: 0; }
  .handle {
    position: absolute; top: 50%; left: clamp(min(15px, 50%), var(--position), max(100% - 15px, 50%));
    transform: translate(-50%, -50%); width: 34px; height: 34px; border-radius: 50%; pointer-events: none;
    background: white; box-shadow: 0 0 0 1px rgb(0 0 0 / 22%), 0 2px 8px rgb(0 0 0 / 28%);
    fill: none; stroke: #21242b; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round;
  }
  .comparison input:focus-visible + .handle { outline: 3px solid var(--ring); outline-offset: 2px; }
  @media (forced-colors: active) {
    .checker, .pixgrid, .divider::before, .handle { forced-color-adjust: none; }
    .comparison input:focus-visible + .handle { outline-color: Highlight; }
  }
</style>

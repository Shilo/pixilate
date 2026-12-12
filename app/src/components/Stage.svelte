<script lang="ts">
  import type { Candidate, Report, Zoom } from '../lib/types.ts'
  import { beforeRect, fitZoom, visibleSpan } from '../lib/geometry.ts'
  import { T, sourceAlt, splitValue } from '../lib/copy.ts'

  interface Point { x: number; y: number }
  interface Props { candidate?: Candidate | null; source: { url: string; width: number; height: number }; thumbnail?: string; report?: Report | null; gridReport?: Report | null; mode?: string; showGrid?: boolean; zoom?: number | null; fitz?: number; dpr?: number; dim?: boolean; faded?: boolean; label?: string; onpeek: (peek: boolean) => void; onzoom: Zoom; onfit: () => void; onstyle: (index: number) => void; ontoggle: () => void; ongrid: () => void }

  let {
    candidate = null, source, thumbnail = '', report = null, gridReport = null, mode = 'after', showGrid = false,
    zoom = null, fitz = $bindable(1), dpr = $bindable(1), dim = false, faded = false, label = '',
    onpeek, onzoom, onfit, onstyle, ontoggle, ongrid,
  }: Props = $props()

  let el = $state<HTMLDivElement>(undefined!)
  let art = $state<HTMLDivElement>(undefined!)
  let width = $state(0), height = $state(0)
  const padding = $derived(Math.max(10, Math.min(48, Math.floor(Math.min(width, height) * .034))))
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
  let position = $state(50)
  const visibleX = $derived(visibleSpan(w * p, width, scrollX, padding))
  const visibleY = $derived(visibleSpan(h * p, height, scrollY, padding))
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
  const cuts = $derived(before && gridReport?.route === 'grid' ? gridReport.grid.cuts : null)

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

  // Preserve a point in the output, independent of the source extent and stage padding.
  // Only a new size or a return to Fit should centre the art again.
  const layout = $derived({ w, h, p, frame, fit: zoom == null })
  let previous: typeof layout | undefined
  let anchor: Point | null = null, keep: Point | null = null
  $effect.pre(() => {
    const next = layout
    keep = null
    if (!art || !previous || previous.w !== next.w || previous.h !== next.h || (next.fit && !previous.fit)) return
    const a = art.getBoundingClientRect(), s = el.getBoundingClientRect()
    const x = anchor?.x ?? el.clientWidth / 2, y = anchor?.y ?? el.clientHeight / 2
    keep = { x: (s.left + x - a.left) / a.width, y: (s.top + y - a.top) / a.height }
  })
  $effect(() => {
    previous = layout
    if (art) {
      const a = art.getBoundingClientRect(), s = el.getBoundingClientRect()
      el.scrollLeft += a.left + a.width * (keep?.x ?? 0.5) - s.left - (keep && anchor ? anchor.x : el.clientWidth / 2)
      el.scrollTop += a.top + a.height * (keep?.y ?? 0.5) - s.top - (keep && anchor ? anchor.y : el.clientHeight / 2)
      readScroll()
    }
    anchor = null
  })

  function zoomAt(dir: number, cx: number, cy: number, value?: number | null) {
    const r = el.getBoundingClientRect()
    anchor = { x: cx - r.left, y: cy - r.top }
    onzoom(dir, value)
    // At a zoom limit no layout update will consume the anchor.
    queueMicrotask(() => { anchor = null })
  }

  // Ctrl/⌘ + wheel zooms at the pointer (non-passive, stage only); a plain wheel scrolls.
  $effect(() => {
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey) || !candidate) return
      e.preventDefault()
      zoomAt(e.deltaY < 0 ? 1 : -1, e.clientX, e.clientY)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  })

  // Pointer gestures: one-pointer pan, two-pointer pinch, double tap = Fit, press and hold = peek.
  const pts = new Map<number, Point>()
  let hold: ReturnType<typeof setTimeout> | number = 0, peeking = false
  let pinch: { d: number; z: number } | null = null, start: Point | null = null
  let lastTap: (Point & { time: number }) | null = null
  let dividing: number | null = null
  const dist = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y) }
  function endPeek() {
    clearTimeout(hold)
    if (peeking) { peeking = false; onpeek(false) }
  }
  function cancel() {
    endPeek()
    for (const id of pts.keys()) if (el?.hasPointerCapture(id)) el.releasePointerCapture(id)
    pts.clear()
    pinch = start = dividing = null
    lastTap = null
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
    // Let the native range handle its own track, thumb and keyboard interactions.
    if (!candidate || e.button !== 0 || e.target instanceof HTMLInputElement) return
    try { el.setPointerCapture(e.pointerId) } catch {} // synthetic or already-released pointers
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY })
    endPeek()
    if (pts.size === 1 && e.target instanceof Element && e.target.closest('.divider')) {
      dividing = e.pointerId
      return
    }
    if (pts.size === 1) {
      start = { x: e.clientX, y: e.clientY }
      hold = setTimeout(() => { start = null; peeking = true; onpeek(true) }, 450)
    } else if (pts.size === 2) {
      start = dividing = null
      pinch = { d: Math.max(1, dist()), z }
    }
  }
  function move(e: PointerEvent) {
    const q = pts.get(e.pointerId)
    if (!q) return
    if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 8) return
    clearTimeout(hold)
    start = null
    const dx = e.clientX - q.x, dy = e.clientY - q.y
    q.x = e.clientX; q.y = e.clientY
    if (dividing === e.pointerId) {
      if (split) placeDivider(e.clientX)
      return
    }
    if (pts.size === 2 && pinch) {
      const s = pinch.z * (dist() / pinch.d)
      const next = s < 1 && fitz < 1 ? null : Math.max(1, Math.min(64, Math.round(s)))
      const [a, b] = [...pts.values()]
      if (next !== zoom) zoomAt(0, (a.x + b.x) / 2, (a.y + b.y) / 2, next)
      return
    }
    el.scrollBy(-dx, -dy)
  }
  function up(e: PointerEvent) {
    if (!pts.has(e.pointerId)) return
    pts.delete(e.pointerId)
    endPeek()
    if (dividing === e.pointerId) dividing = null
    if (pts.size < 2) pinch = null
    if (e.type === 'pointerup' && pts.size === 0 && start && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 8) {
      const time = performance.now()
      if (lastTap && time - lastTap.time < 300 && Math.hypot(start.x - lastTap.x, start.y - lastTap.y) < 24) {
        onfit()
        lastTap = null
      } else {
        lastTap = { ...start, time }
        // At zoom, tap the slider track to compare or tap elsewhere to centre.
        if (el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight) {
          const r = el.getBoundingClientRect()
          el.scrollBy(e.clientX - r.left - el.clientWidth / 2, e.clientY - r.top - el.clientHeight / 2)
        } else if (split) placeDivider(e.clientX)
      }
    }
    if (pts.size === 0) start = null
  }

  function key(e: KeyboardEvent) {
    if (e.target !== el || e.ctrlKey || e.metaKey || e.altKey || !candidate) return
    const k = e.key
    if (k >= '1' && k <= '4') onstyle(+k - 1)
    else if (k === ' ') { e.preventDefault(); if (!e.repeat) { peeking = true; onpeek(true) } }
    else if (k === 'b' || k === 'B') ontoggle()
    else if (k === 'g' || k === 'G') ongrid()
    else if (k === '+' || k === '=') onzoom(1)
    else if (k === '-' || k === '_') onzoom(-1)
    else if (k === '0') onfit()
    else if (ARROWS[k]) {
      e.preventDefault()
      const s = Math.max(1, p) * (e.shiftKey ? 10 : 1) // one art pixel x zoom
      el.scrollBy(ARROWS[k][0] * s, ARROWS[k][1] * s)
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
  bind:clientWidth={width}
  bind:clientHeight={height}
  style:--padding="{padding}px"
  class="stage"
  tabindex="0"
  role="group"
  aria-label={T.preview}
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
          class={['art', { checker: before || split || report?.output?.transparent }]}
          style:--seam={split ? `${seam}px` : '0px'}
          style:left={px(-frame[0])} style:top={px(-frame[1])} style:width={px(w)} style:height={px(h)}
        >
          <!-- Clip both halves independently so a transparent pixel reveals only the checker. -->
          <div class={['pic', { hidden: before, split }]} role="img" aria-label={label} aria-hidden={before}>
            <canvas {@attach draw}></canvas>
            {#if showGrid && !before && p >= 6}
              <div class="pixgrid" style:background-size="{p}px {p}px" aria-hidden="true"></div>
            {/if}
          </div>
          {#if (before || split) && geo}
            <div class={['source', { split }]}>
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
                  <img class="src" src={source.url} alt={sourceAlt(source.width, source.height)} draggable="false" />
                  {#if showGrid && cuts}
                    <svg class="cuts" aria-hidden="true" viewBox="0 0 {source.width} {source.height}" preserveAspectRatio="none">
                      {#each cuts.x as x (x)}<line x1={x} x2={x} y1={cuts.y[0]} y2={cuts.y[cuts.y.length - 1]} />{/each}
                      {#each cuts.y as y (y)}<line y1={y} y2={y} x1={cuts.x[0]} x2={cuts.x[cuts.x.length - 1]} />{/each}
                    </svg>
                  {/if}
                </div>
              </div>
            </div>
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
                aria-label={T.splitPosition} aria-valuetext={splitValue(Math.round(position))}
              />
              <svg class="handle" viewBox="0 0 32 32" aria-hidden="true">
                <path d="M13 11 8 16l5 5m6-10 5 5-5 5" />
              </svg>
            </div>
          {/if}
        </div>
      </div>
    {:else if thumbnail}
      <img class="sample" alt="" src={thumbnail} bind:naturalWidth={thumbnailW} bind:naturalHeight={thumbnailH}
        style:width={px(w)} style:height={px(h)} draggable="false" />
    {:else if source.url}
      <img class={['whole', { faded }]} src={source.url} alt={sourceAlt(source.width, source.height)} draggable="false" />
    {/if}
  </div>
</div>

<style>
  .stage {
    position: absolute; inset: 0 env(safe-area-inset-right) 0 env(safe-area-inset-left); overflow: auto; touch-action: none; overscroll-behavior: contain;
    outline-offset: -3px; user-select: none; -webkit-user-select: none;
    container-type: size; overflow-anchor: none; scrollbar-width: none;
  }
  .wrap {
    display: grid; place-items: center; min-width: 100%; min-height: 100%; width: max-content;
    padding: var(--padding); box-sizing: border-box; overflow: clip;
  }
  .frame { position: relative; }
  .frame.dim { opacity: 0.4; }
  .art, .crop, .original, .comparison { position: absolute; }
  .sample { display: block; image-rendering: pixelated; }
  .art, .whole, .sample { box-shadow: var(--art-shadow); }
  .pic, .source, .cuts { position: absolute; inset: 0; }
  .pic.hidden { visibility: hidden; }
  .pic.split { clip-path: inset(0 0 0 var(--seam)); }
  .source { pointer-events: none; }
  .source.split { clip-path: inset(0 calc(100% - var(--seam)) 0 0); }
  .split .crop { overflow: clip; }
  .art canvas { display: block; width: 100%; height: 100%; image-rendering: pixelated; image-rendering: crisp-edges; }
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
  .cuts line { stroke: color-mix(in srgb, CanvasText 35%, transparent); stroke-width: 1; vector-effect: non-scaling-stroke; }
  .outline::after { content: ''; position: absolute; inset: 0; outline: 2px dashed #fff; box-shadow: 0 0 0 2px #000; }
  .whole {
    display: block; max-width: calc(100cqw - 2 * var(--padding)); max-height: calc(100cqh - 2 * var(--padding)); object-fit: contain;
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
    opacity: 0; cursor: ew-resize; touch-action: none;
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

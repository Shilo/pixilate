<script lang="ts">
  import { t } from '../lib/i18n.ts'
  import type { Size, Info } from '../lib/types.ts'
  interface Props { editing: boolean; presetsOpen: boolean; size: Size; W: number; H: number; info: Info; heading?: string | null; fitShown?: boolean; onchange: (size: Size) => void; onretry: () => void; onmeasure: (on: boolean) => void }
// Output size (spec §8.1): chips apply at once; typed values commit on Enter, blur, or 400 ms after the
  // last valid keystroke. With Keep shape on, the other side is derived (half-even) and shown before any job.
  // W x H is the shape to keep: the picture's, or its cropped part's.
  import Dimensions from './Dimensions.svelte'
  import { dims } from '../lib/copy.ts'
  import { PRESETS, applyPreset, isValid, otherGrids, typed, validate } from '../lib/opts.ts'

  let { editing = $bindable(false), presetsOpen, size, W, H, info, heading = null, fitShown = false, onchange, onretry, onmeasure }: Props = $props()

  let dw = $state(''), dh = $state('')
  let draft = $state.raw<Size | null>(null)
  const errors = $derived(draft ? validate(draft) : {})
  const derivedBad = $derived(draft?.derived && draft[draft.derived]! > 1024 ? draft.derived : null)
  let timer: ReturnType<typeof setTimeout> | number = 0

  $effect(() => {
    dw = size.w == null ? '' : String(size.w)
    dh = size.h == null ? '' : String(size.h)
    draft = null
    editing = false
    return () => clearTimeout(timer)
  })

  const others = $derived(otherGrids(info))
  const squareN = $derived(Math.max(size.w ?? 0, size.h ?? 0) || 64)

  function input(field: "w" | "h", raw: string) {
    const v = raw.trim() === '' ? NaN : Number(raw)
    // While unlocked, either field may be the first valid half of a new size.
    editing = true
    const s = typed({ ...size, w: dw ? Number(dw) : null, h: dh ? Number(dh) : null }, field, v, W, H)
    if (field === 'w') { dw = raw; if (s.derived) dh = String(s.h) } else { dh = raw; if (s.derived) dw = String(s.w) }
    draft = s
    clearTimeout(timer)
    if (!Object.keys(errors).length) timer = setTimeout(commit, 400)
  }
  function commit() {
    clearTimeout(timer)
    if (!draft || Object.keys(errors).length) return
    editing = false
    onchange(draft)
    draft = null
  }
  // The current size once more, half or twice as large; twice a size on the pixel grid stays pixel-exact.
  const scaled = (k: number): Size => ({ ...size, w: Math.round((size.w ?? 0) * k), h: Math.round((size.h ?? 0) * k), source: 'preset', chip: null, derived: null })
  function lockToggle() {
    // A number typed a moment ago counts too, and unlinking can make one valid whose other side was too large.
    const from = draft ?? size
    const s = { ...from, lock: !from.lock, derived: null, chip: from.chip?.startsWith('preset-') ? null : from.chip }
    draft = s.lock && Number.isInteger(s.w) ? typed(s, 'w', s.w!, W, H) : s
    dw = draft.w ? String(draft.w) : dw
    dh = draft.h ? String(draft.h) : dh
    editing = true
    commit()
  }
  const presets = $derived(PRESETS.map(n => ({ n, target: applyPreset(size, n, W, H) })))
</script>

{#snippet preset(label: string, target: Size, on = false)}
  <button class="glass-badge glass-badge--interactive num" class:glass-badge--selected={on} title={dims(target.w, target.h)} aria-pressed={on}
    disabled={!isValid(target)} onclick={() => onchange(target)}>{label}</button>
{/snippet}

<div class="size">
  {#if heading}<p class="heading">{heading}</p><button class="pill-btn retry" onclick={onretry}>{t('fixRetry')}</button>{/if}

  <div onfocusin={() => onmeasure(true)} onfocusout={() => onmeasure(false)}>
    <Dimensions id="size" w={dw} h={dh} max={{ w: 1024, h: 1024 }} start={{ w: size.w ?? 64, h: size.h ?? 64 }} {errors} invalid={derivedBad}
      suffix="px" lock={(draft ?? size).lock} onlock={lockToggle} oninput={input} oncommit={commit} />
  </div>
  {#if presetsOpen}
    <div class="chips presets" role="group" aria-label={t('sizePresets')}>
      {#each presets as { n, target } (n)}
        {@render preset(dims(target.w, target.h), target, size.chip === target.chip)}
      {/each}
      {@render preset(t('half'), scaled(.5))}
      {@render preset(t('double'), scaled(2))}
      {@render preset(t('square'), { ...size, lock: false, w: squareN, h: squareN, source: 'typed', chip: 'square', derived: null }, !!size.w && size.w === size.h)}
      {#each others as { cols: w, rows: h } (dims(w, h))}
        {@render preset(`${t('alsoFits')} ${dims(w, h)}`, { ...size, w, h, source: 'preset', chip: 'also', derived: null }, size.w === w && size.h === h)}
      {/each}
    </div>
  {/if}

  {#if fitShown}
    <div class="glass-segmented glass-segmented--full" role="group" aria-label={t('fitMode')}>
      {#each ['contain', 'cover', 'stretch'] as const as m (m)}
        <button class="glass-segmented__item" title={t(`fitHelp_${m}`)} aria-pressed={size.fit === m} onclick={() => onchange({ ...size, fit: m })}>{t(`fit_${m}`)}</button>
      {/each}
    </div>
  {/if}

</div>

<style>
  .size { display: flex; flex-direction: column; gap: 12px; }
  .retry { align-self: flex-start; }
  .heading { font-size: 1rem; font-weight: 520; }
  .presets { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .presets button { padding-inline: 2px; white-space: normal; }
</style>

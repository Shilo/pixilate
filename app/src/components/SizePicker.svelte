<script lang="ts">
  import { t } from '../lib/i18n.ts'
  import type { Size, Info } from '../lib/types.ts'
  interface Props { editing: boolean; presetsOpen: boolean; size: Size; W: number; H: number; info: Info; heading?: string | null; fitShown?: boolean; onchange: (size: Size, fromChip?: boolean) => void; onretry: () => void; onmeasure: (on: boolean) => void }
// Output size (spec §8.1): chips apply at once; typed values commit on Enter, blur, or 400 ms after the
  // last valid keystroke. With Keep shape on, the other side is derived (half-even) and shown before any job.
  // W x H is the shape to keep: the picture's, or its cropped part's.
  import icons from '../lib/icons.svg?no-inline'
  import { dims } from '../lib/copy.ts'
  import { PRESETS, applyPreset, otherGrids, typed, validate } from '../lib/opts.ts'

  // onchange(size, fromChip): chips and presets pass true so Stack can close the section after a tap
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
  const square = () => onchange({ ...size, lock: false, w: squareN, h: squareN, source: 'typed', chip: 'square', derived: null }, true)
  function lockToggle() {
    const s = { ...size, lock: !size.lock, chip: size.chip?.startsWith('preset-') ? null : size.chip }
    if (s.lock && Number.isInteger(size.w)) onchange(typed(s, 'w', size.w!, W, H))
    else onchange(s)
  }
  const presets = $derived(PRESETS.map(n => ({ n, target: applyPreset(size, n, W, H) })))
</script>

<div class="size">
  {#if heading}<p class="heading">{heading}</p><button class="pill-btn retry" onclick={onretry}>{t('fixRetry')}</button>{/if}

  <div class="fields" onfocusin={() => onmeasure(true)} onfocusout={() => onmeasure(false)}>
    {#each [['w', t('width'), dw], ['h', t('height'), dh]] as const as [f, lab, val] (f)}
      {#if f === 'h'}
        <button class="keep icon-btn" aria-label={t('keepShape')} title={t('keepShape')} aria-pressed={size.lock} onclick={lockToggle}>
          <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#{size.lock ? 'link' : 'unlink'}" /></svg>
        </button>
      {/if}
      <div class="glass-input-group field">
        <label class="glass-label" for="size-{f}">{lab}</label>
        <div class="glass-input-wrap glass-input-wrap--suffix suffix-22">
          <input
            id="size-{f}" class="glass-input num" class:glass-input--error={errors[f]}
            type="number" inputmode="numeric" min="1" max="1024" step="1" value={val}
            aria-invalid={!!errors[f] || derivedBad === f} aria-describedby="size-{f}-err"
            oninput={(e) => input(f, e.currentTarget.value)}
            onkeydown={(e) => e.key === 'Enter' && commit()}
            onblur={commit}
          />
          <span class="glass-input-wrap__suffix muted">px</span>
        </div>
        <span class="glass-hint glass-hint--error" id="size-{f}-err" aria-live="polite">{errors[f] ?? ''}</span>
      </div>
    {/each}
  </div>
  {#if presetsOpen}
    <div class="chips presets" role="group" aria-label={t('presets')}>
      {#each presets as { n, target } (n)}
        <button class="glass-badge glass-badge--interactive num" class:glass-badge--selected={size.chip === target.chip}
          title={dims(target.w, target.h)} aria-pressed={size.chip === target.chip} onclick={() => onchange(target, true)}>
          {dims(target.w, target.h)}
        </button>
      {/each}
    </div>
  {/if}
  {#if presetsOpen && (others.length || W !== H)}
      <div class="chips" role="group" aria-label={t('size')}>
        {#each others as { cols: w, rows: h } (dims(w, h))}
          {@const on = size.w === w && size.h === h}
          <button class="glass-badge glass-badge--interactive" class:glass-badge--selected={on} aria-pressed={on}
            onclick={() => onchange({ ...size, w, h, source: 'preset', chip: 'also', derived: null }, true)}>
            {t('alsoFits')} <span class="num">{dims(w, h)}</span>
          </button>
        {/each}
        {#if W !== H}
          <button class="glass-badge glass-badge--interactive" title={dims(squareN, squareN)}
            class:glass-badge--selected={size.chip === 'square'} aria-pressed={size.chip === 'square'} onclick={square}>{t('square')}</button>
        {/if}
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
  .fields { display: grid; grid-template-columns: minmax(0, 1fr) 44px minmax(0, 1fr); gap: 8px; align-items: start; }
  .field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
  .suffix-22 { --gl-input-suffix-size: 22px; }
  .field input { font-size: 1rem; padding-inline-start: 12px; }
  .keep { margin-top: 22px; }
  .keep[aria-pressed] { background: transparent; }
  .keep .icon { width: 18px; height: 18px; }
  .suffix-22 .glass-input-wrap__suffix { font-size: .8125rem; }
  .field input { appearance: textfield; padding-inline-end: 30px; }
  .field input::-webkit-inner-spin-button { appearance: none; }
  .presets { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .presets button { padding-inline: 2px; }
  @container (max-width: 300px) {
    .fields { gap: 4px; }
    .field input { padding-inline: 7px; appearance: textfield; }
    .field input::-webkit-inner-spin-button { appearance: none; }
    .suffix-22 { --gl-input-suffix-size: 0px; }
    .glass-input-wrap__suffix { display: none; }
  }
</style>

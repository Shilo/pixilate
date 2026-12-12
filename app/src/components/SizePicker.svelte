<script lang="ts">
  import type { Size, Info } from '../lib/types.ts'
  interface Props { editing: boolean; presetsOpen: boolean; size: Size; W: number; H: number; info: Info; prefilled: Size | null; heading?: string | null; fitShown?: boolean; match?: number[] | null; onchange: (size: Size, fromChip?: boolean) => void }
// Output size (spec §8.1): chips apply at once; typed values commit on Enter, blur, or 400 ms after the
  // last valid keystroke. With Keep shape on, the other side is derived (half-even) and shown before any job.
  import icons from '../lib/icons.svg?no-inline'
  import { T, dims } from '../lib/copy.ts'
  import { PRESETS, applyPreset, chips, typed, validate } from '../lib/opts.ts'

  // onchange(size, fromChip): chips and presets pass true so Stack can close the section after a tap
  let { editing = $bindable(false), presetsOpen, size, W, H, info, prefilled, heading = null, fitShown = false, match = null, onchange }: Props = $props()

  let dw = $state(''), dh = $state(''), errors = $state<Partial<Record<"w" | "h", string>>>({}), derivedBad = $state<"w" | "h" | null>(null)
  let pending: Size | null = null, timer: ReturnType<typeof setTimeout> | number = 0

  $effect(() => {
    dw = size.w == null ? '' : String(size.w)
    dh = size.h == null ? '' : String(size.h)
    errors = {}
    derivedBad = null
    editing = false
    pending = null
    return () => clearTimeout(timer)
  })

  const list = $derived(chips(info, prefilled))
  const note = $derived(size.note)
  const squareN = $derived(Math.max(size.w ?? 0, size.h ?? 0) || 64)

  function input(field: "w" | "h", raw: string) {
    const v = raw.trim() === '' ? NaN : Number(raw)
    // While unlocked, either field may be the first valid half of a new size.
    editing = true
    const s = typed({ ...size, w: dw ? Number(dw) : null, h: dh ? Number(dh) : null }, field, v, W, H)
    if (field === 'w') { dw = raw; if (s.derived) dh = String(s.h) } else { dh = raw; if (s.derived) dw = String(s.w) }
    errors = validate(s)
    derivedBad = s.derived && s[s.derived]! > 1024 ? s.derived : null // the derived field is invalid too
    pending = s
    clearTimeout(timer)
    if (!Object.keys(errors).length) timer = setTimeout(commit, 400)
  }
  function commit() {
    clearTimeout(timer)
    if (pending && !Object.keys(validate(pending)).length) {
      editing = false
      onchange(pending)
    }
    pending = null
  }
  const pick = (c: { key: string; w: number | null; h: number | null; source: string }) => onchange({ ...size, w: c.w, h: c.h, source: c.source, chip: c.key, note: null, derived: null }, true)
  const square = () => onchange({ ...size, lock: false, w: squareN, h: squareN, source: 'typed', chip: 'square', note: null, derived: null }, true)
  function lockToggle() {
    const s = { ...size, lock: !size.lock, chip: size.chip?.startsWith('preset-') ? null : size.chip }
    if (s.lock && Number.isInteger(size.w)) onchange(typed(s, 'w', size.w!, W, H))
    else onchange(s)
  }
  const presets = $derived(PRESETS.map(n => ({ n, target: applyPreset(size, n, W, H) })))
</script>

<div class="size">
  {#if heading}<p class="heading">{heading}</p>{/if}

  <div class="fields">
    {#each [['w', T.width, dw], ['h', T.height, dh]] as const as [f, lab, val] (f)}
      {#if f === 'h'}
        <button class="keep icon-btn" aria-label={T.keepShape} title={T.keepShape} aria-pressed={size.lock} onclick={lockToggle}>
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
          <span class="glass-input-wrap__suffix muted">{T.px}</span>
        </div>
        <span class="glass-hint glass-hint--error" id="size-{f}-err" aria-live="polite">{errors[f] ?? ''}</span>
      </div>
    {/each}
  </div>
  {#if presetsOpen}
    <div class="chips presets" role="group" aria-label={T.presets}>
      {#each presets as { n, target } (n)}
        <button class="glass-badge glass-badge--interactive num" class:glass-badge--selected={size.chip === target.chip}
          title={dims(target.w, target.h)} aria-pressed={size.chip === target.chip} onclick={() => onchange(target, true)}>
          {dims(target.w, target.h)}
        </button>
      {/each}
    </div>
    {#if list.length || match || W !== H}
      <div class="chips" role="group" aria-label={T.size}>
        {#each list as c (c.key)}
          <button class="glass-badge glass-badge--interactive" class:glass-badge--selected={size.chip === c.key} aria-pressed={size.chip === c.key} onclick={() => pick(c)}>
            {c.label} <span class="num">{dims(c.w, c.h)}</span>
          </button>
        {/each}
        {#if W !== H}
          <button class="glass-badge glass-badge--interactive" title={dims(squareN, squareN)}
            class:glass-badge--selected={size.chip === 'square'} aria-pressed={size.chip === 'square'} onclick={square}>{T.square}</button>
        {/if}
        {#if match}
          <button class="glass-badge glass-badge--interactive" class:glass-badge--selected={size.chip === 'sprite'} aria-pressed={size.chip === 'sprite'}
            onclick={() => pick({ key: 'sprite', w: match[0], h: match[1], source: 'sprite' })}>{T.matchSprite} <span class="num">{dims(match[0], match[1])}</span></button>
        {/if}
      </div>
    {/if}
  {/if}

  {#if fitShown}
    <div class="glass-segmented glass-segmented--full" role="group" aria-label={T.fitMode}>
      {#each ['contain', 'cover', 'stretch'] as const as m (m)}
        <button class="glass-segmented__item" aria-pressed={size.fit === m} onclick={() => onchange({ ...size, fit: m })}>{T.fit[m]}</button>
      {/each}
    </div>
    <p class="small muted">{T.fitHelp[size.fit]}</p>
  {/if}

  {#if note}<p class="small num">{note}</p>{/if}
</div>

<style>
  .size { display: flex; flex-direction: column; gap: 12px; }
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

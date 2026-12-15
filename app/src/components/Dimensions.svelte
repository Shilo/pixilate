<script lang="ts">
  // Width and Height as two rows with − and +, shared by Size and Pixel grid so both work the same way.
  import icons from '../lib/icons.svg?no-inline'
  import type { Snippet } from 'svelte'
  import { t } from '../lib/i18n.ts'
  type Field = 'w' | 'h'
  interface Props {
    id: string; of?: string // what the numbers belong to, for screen readers
    w: string; h: string; max: Record<Field, number>; start: Record<Field, number> // where − and + begin while a field is empty
    errors: Partial<Record<Field, string>>; invalid?: Field | null; help?: string; suffix?: string
    lock: boolean; onlock: () => void; oninput: (field: Field, raw: string) => void; oncommit: () => void
    beside?: Snippet // a button at the end of the Height row, like Keep shape at the end of the Width row
  }
  let { id, of = '', w, h, max, start, errors, invalid = null, help = '', suffix = '', lock, onlock, oninput, oncommit, beside }: Props = $props()

  function step(field: Field, raw: string, by: number) {
    const v = raw.trim() === '' ? NaN : Number(raw)
    oninput(field, String(Math.max(1, Math.min(max[field], (Number.isInteger(v) ? v : start[field]) + by))))
  }
</script>

<div class="dimensions">
  {#each [['w', t('width'), w], ['h', t('height'), h]] as const as [k, label, val] (k)}
    {@const name = of ? `${label}, ${of}` : label}
    <label class="glass-label" for="{id}-{k}">{label}</label>
    <div class="stepper">
      <!-- Like the arrows of a number field, − and + are not Tab stops: the arrow keys do the same. -->
      <button class="icon-btn" tabindex="-1" aria-label={t('gridFewer', { name })} onclick={() => step(k, val, -1)}><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#minus" /></svg></button>
      <div class="glass-input-wrap" class:glass-input-wrap--suffix={suffix}>
        <input
          id="{id}-{k}" class="glass-input num" class:glass-input--error={errors[k]} aria-label={name}
          type="number" inputmode="numeric" min="1" max={max[k]} step="1" value={val}
          aria-invalid={!!errors[k] || invalid === k} aria-describedby="{help} {id}-{k}-err"
          oninput={(e) => oninput(k, e.currentTarget.value)}
          onkeydown={(e) => e.key === 'Enter' && oncommit()}
          onblur={oncommit}
        />
        {#if suffix}<span class="glass-input-wrap__suffix muted">{suffix}</span>{/if}
      </div>
      <button class="icon-btn" tabindex="-1" aria-label={t('gridMore', { name })} onclick={() => step(k, val, 1)}><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#plus" /></svg></button>
    </div>
    {#if k === 'w'}
      <button class="side keep icon-btn" aria-label={t('keepShape')} title={t('keepShape')} aria-pressed={lock}
        onmousedown={(e) => e.preventDefault() /* keep the field focused: a commit on blur could move this button away */} onclick={onlock}>
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#{lock ? 'link' : 'unlink'}" /></svg>
      </button>
    {:else if beside}<div class="side">{@render beside()}</div>{/if}
    <span class="glass-hint glass-hint--error" id="{id}-{k}-err" aria-live="polite">{errors[k] ?? ''}</span>
  {/each}
</div>

<style>
  .dimensions { --step: 36px; display: grid; grid-template-columns: auto minmax(0, 1fr) var(--step); gap: 6px 10px; align-items: center; }
  .glass-label { grid-column: 1; font-size: .875rem; }
  .stepper { grid-column: 2; display: grid; grid-template-columns: var(--step) minmax(0, 1fr) var(--step); gap: 4px; align-items: center; }
  .stepper .icon-btn, .side, .side > :global(.icon-btn) { width: var(--step); height: var(--step); }
  .stepper .icon-btn { background: var(--button-bg); color: var(--gl-color-text); }
  input { font-size: 1rem; text-align: center; padding-inline: 4px; appearance: textfield; }
  input::-webkit-inner-spin-button { appearance: none; }
  .glass-input-wrap--suffix { --gl-input-suffix-size: 22px; }
  .glass-input-wrap--suffix input.glass-input.num { padding-inline: 26px; } /* GlassKit pads only the right side */
  /* The number always fits: labels differ in length, so the field itself decides when px has to go. */
  .glass-input-wrap { container-type: inline-size; }
  @container (max-width: 100px) { .glass-input-wrap--suffix input.glass-input.num { padding-inline: 4px 24px; } }
  @container (max-width: 76px) {
    .glass-input-wrap--suffix input.glass-input.num { padding-inline: 2px; }
    .glass-input-wrap__suffix { display: none; }
  }
  .glass-input-wrap__suffix { font-size: .8125rem; }
  .side { grid-column: 3; }
  .keep[aria-pressed], .side > :global(.icon-btn[aria-pressed]) { background: transparent; }
  .dimensions :global(.icon) { width: 18px; height: 18px; }
  .glass-hint { grid-column: 1 / 3; } /* right under its field, where a phone keyboard cannot hide it */
  @media (any-pointer: coarse) {
    .dimensions { --step: 44px; }
    /* Landscape phones: finger-sized buttons leave no room for a label beside the number. */
    @container (max-width: 300px) {
      .dimensions { grid-template-columns: minmax(0, 1fr) var(--step); row-gap: 2px; }
      .glass-label, .stepper { grid-column: 1; }
      .glass-hint { grid-column: 1 / -1; }
      .side { grid-column: 2; }
    }
  }
</style>

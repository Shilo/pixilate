<script lang="ts">
  import icons from '../lib/icons.svg?no-inline'
  import { t } from '../lib/i18n.ts'
  import { dims } from '../lib/copy.ts'
  import type { GridOverride } from '../lib/types.ts'
  interface Props { label: string; editing: boolean; grid?: GridOverride | null; detected?: GridOverride | null; W: number; H: number; open?: boolean; ontoggle: () => void; onchange: (grid: GridOverride | null) => void }
// Pixel grid override (PRD AUTO-008): progressive disclosure inside Size. Columns x rows of the source's
  // pixel blocks; "Reset to detected" drops the override. Values commit on Enter, blur, or 400 ms after a
  // valid keystroke, like the size fields.
  import { squareGrid, validateGrid } from '../lib/opts.ts'

  let { label, editing = $bindable(false), grid = null, detected = null, W, H, open = false, ontoggle, onchange }: Props = $props()

  let dc = $state(''), dr = $state(''), lock = $state(true)
  let timer: ReturnType<typeof setTimeout> | number = 0
  function resetDraft() {
    clearTimeout(timer)
    editing = false
    const g = grid ?? detected
    dc = g ? String(g.cols) : ''
    dr = g ? String(g.rows) : ''
  }
  $effect(() => {
    resetDraft()
    return () => clearTimeout(timer)
  })

  const draft = () => ({ cols: dc.trim() === '' ? NaN : Number(dc), rows: dr.trim() === '' ? NaN : Number(dr) })
  const errors = $derived(editing ? validateGrid(draft(), W, H) : {})
  function input(k: string, raw: string) {
    editing = true
    if (k === 'cols') dc = raw; else dr = raw
    square(k === 'cols' ? 'cols' : 'rows')
    clearTimeout(timer)
    if (!Object.keys(errors).length) timer = setTimeout(commit, 400)
  }
  function square(k: 'cols' | 'rows') {
    const v = draft()[k]
    if (!lock || !Number.isInteger(v) || v < 1) return
    const g = squareGrid(k, v, W, H)
    if (k === 'cols') dr = String(g.rows); else dc = String(g.cols)
  }
  function toggleLock() {
    lock = !lock
    if (!lock || !dc) return
    editing = true
    square('cols')
    commit()
  }
  function commit() {
    clearTimeout(timer)
    const g = draft()
    if (Object.keys(validateGrid(g, W, H)).length) return
    editing = false
    if (grid && g.cols === grid.cols && g.rows === grid.rows) return
    if (!grid && detected && g.cols === detected.cols && g.rows === detected.rows) return // same as detected: no override
    onchange(g)
  }
</script>

<button title={t('adjustGrid')} id="grid-toggle" class="grid-toggle" aria-expanded={open} aria-controls={open ? 'grid-override' : undefined}
  onclick={() => { resetDraft(); ontoggle() }}>
  <svg viewBox="0 0 24 24" class="icon" aria-hidden="true"><use href="{icons}#grid-3x3" /></svg>
  <span>{label}</span>
  <svg viewBox="0 0 24 24" class="icon" aria-hidden="true"><use href="{icons}#chevron-right" /></svg>
</button>
{#if open}
  <div class="grid-override" id="grid-override" role="group" aria-label={t('gridLabel')}>
    <p class="small muted" id="grid-help">{t('gridHelp')}</p>
    <div class="fields">
      {#each [['cols', t('gridAcross'), dc], ['rows', t('gridDown'), dr]] as const as [k, lab, val], i (k)}
        {#if i === 1}
          <button class="keep icon-btn" aria-label={t('keepGridShape')} title={t('keepGridShape')} aria-pressed={lock}
            onmousedown={(e) => e.preventDefault() /* keep the field focused: a commit on blur could move this button away */} onclick={toggleLock}>
            <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#{lock ? 'link' : 'unlink'}" /></svg>
          </button>
        {/if}
        <div class="glass-input-group field">
          <label class="glass-label" for="grid-{k}">{lab}</label>
          <input
            id="grid-{k}" class="glass-input num" class:glass-input--error={errors[k]}
            type="number" inputmode="numeric" min="1" max={Math.min(1024, k === 'cols' ? W : H)} step="1" value={val}
            aria-invalid={!!errors[k]} aria-describedby="grid-help grid-{k}-err"
            oninput={(e) => input(k, e.currentTarget.value)}
            onkeydown={(e) => e.key === 'Enter' && commit()}
            onblur={commit}
          />
          <span class="glass-hint glass-hint--error" id="grid-{k}-err" aria-live="polite">{errors[k] ?? ''}</span>
        </div>
      {/each}
    </div>
    {#if grid || editing}
      <button class="pill-btn reset" onclick={() => { resetDraft(); if (grid) onchange(null) }}>{detected ? t('gridReset', { size: dims(detected.cols, detected.rows) }) : t('gridClear')}</button>
    {/if}
  </div>
{/if}

<style>
  .grid-override { display: flex; flex-direction: column; gap: 6px; padding-top: 4px; border-top: 1px solid var(--gl-border-subtle); }
  .fields { display: grid; grid-template-columns: minmax(0, 1fr) 44px minmax(0, 1fr); gap: 8px; align-items: start; }
  .field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
  .field input { font-size: 16px; appearance: textfield; }
  .field input::-webkit-inner-spin-button { appearance: none; }
  .keep { margin-top: 22px; }
  .keep[aria-pressed] { background: transparent; }
  .keep .icon { width: 18px; height: 18px; }
  .reset { align-self: flex-start; }
  .grid-toggle {
    display: inline-flex; align-items: center; gap: 7px; min-height: 28px; border: none; padding: 0;
    background: transparent; cursor: pointer; color: var(--gl-color-text-muted); align-self: flex-start; font-size: .8125rem; font-weight: 450; text-align: left;
  }
  .grid-toggle svg { width: 16px; height: 16px; }
  .grid-toggle:hover, .grid-toggle[aria-expanded="true"] { color: var(--ring); }
  .grid-toggle[aria-expanded="true"] svg:last-child { transform: rotate(90deg); }
  @media (any-pointer: coarse) { .grid-toggle { min-height: 44px; } }
</style>

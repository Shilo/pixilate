<script lang="ts">
  import icons from '../lib/icons.svg?no-inline'
  import { t } from '../lib/i18n.ts'
  import { dims } from '../lib/copy.ts'
  import type { GridOverride, Size } from '../lib/types.ts'
  import { gridState, squareGrid, validateGrid } from '../lib/opts.ts'

  // The one line under Size: how the size relates to the pixel grid, with one fix (Match grid) and the way into the
  // editor. Editing shows the grid on the original, so people match lines to squares instead of counting them.
  // The counts always cover the whole original, also while empty space is cropped (PRD AUTO-008).
  interface Props {
    state: ReturnType<typeof gridState>; size: Size
    match: GridOverride | null // the grid of what the size covers, when the size could follow it
    grid?: GridOverride | null; detected?: GridOverride | null; W: number; H: number
    found?: number[] | null // the picture's own grid, also when it is too large to use
    editing: boolean; open?: boolean; ontoggle: () => void; onmatch: () => void; onchange: (grid: GridOverride | null) => void
  }
  let { state: relation, size, match, found = null, editing = $bindable(false), grid = null, detected = null, W, H, open = false, ontoggle, onmatch, onchange }: Props = $props()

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

  const good = $derived(!open && (relation === 'gridSame' || relation === 'gridTimes'))
  const line = $derived(open ? t('gridLabel') : !relation ? '' : t(relation, {
    size: found ? dims(found[0], found[1]) : '',
    count: match && size.w ? size.w / match.cols : 1,
  }))
  const action = $derived(open ? t('close') : t(relation === 'gridGuess' ? 'gridCheck' : grid || detected ? 'gridAdjust' : 'gridSet'))

  const draft = () => ({ cols: dc.trim() === '' ? NaN : Number(dc), rows: dr.trim() === '' ? NaN : Number(dr) })
  const errors = $derived(editing ? validateGrid(draft(), W, H) : {})
  function input(k: 'cols' | 'rows', raw: string) {
    editing = true
    if (k === 'cols') dc = raw; else dr = raw
    square(k)
    clearTimeout(timer)
    if (!Object.keys(errors).length) timer = setTimeout(commit, 400)
  }
  function step(k: 'cols' | 'rows', by: number) {
    const v = draft()[k], max = Math.min(1024, k === 'cols' ? W : H)
    input(k, String(Math.max(1, Math.min(max, (Number.isInteger(v) ? v : size[k === 'cols' ? 'w' : 'h'] ?? 64) + by))))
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
    // the same counts as detected are no override: the detected lines follow uneven squares better
    if (detected && g.cols === detected.cols && g.rows === detected.rows) { if (grid) onchange(null); return }
    onchange(g)
  }
</script>

<div class="relation">
  <svg class={['icon', { good }]} viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#{good ? 'check' : 'grid-3x3'}" /></svg>
  <p class="small" id="grid-state" aria-live="polite">{line}</p>
  <button id="grid-toggle" class="text-action" title={t('gridLabel')} aria-label="{action}: {t('gridLabel')}" aria-expanded={open} aria-controls={open ? 'grid-override' : undefined}
    onclick={() => { resetDraft(); ontoggle() }}>{action}</button>
</div>
{#if match && (size.w !== match.cols || size.h !== match.rows)}
  <div class="chips">
    <button class="glass-badge glass-badge--interactive" onclick={onmatch}>{t('matchGrid')} <span class="num">{dims(match.cols, match.rows)}</span></button>
  </div>
{/if}
{#if open}
  <div class="grid-override" id="grid-override" role="group" aria-label={t('gridLabel')}>
    <p class="small muted" id="grid-help">{t('gridHelp')}</p>
    <div class="counts">
      {#each [['cols', t('gridAcross'), dc], ['rows', t('gridDown'), dr]] as const as [k, lab, val] (k)}
        <label class="name" for="grid-{k}">{lab}</label>
        <div class="stepper">
          <button class="icon-btn" aria-label={t('gridFewer', { name: lab })} onclick={() => step(k, -1)}><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#minus" /></svg></button>
          <input
            id="grid-{k}" class="glass-input num" class:glass-input--error={errors[k]}
            type="number" inputmode="numeric" min="1" max={Math.min(1024, k === 'cols' ? W : H)} step="1" value={val}
            aria-invalid={!!errors[k]} aria-describedby="grid-help grid-{k}-err"
            oninput={(e) => input(k, e.currentTarget.value)}
            onkeydown={(e) => e.key === 'Enter' && commit()}
            onblur={commit}
          />
          <button class="icon-btn" aria-label={t('gridMore', { name: lab })} onclick={() => step(k, 1)}><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#plus" /></svg></button>
        </div>
      {/each}
      <button class="keep icon-btn" aria-label={t('keepShape')} title={t('keepShape')} aria-pressed={lock}
        onmousedown={(e) => e.preventDefault() /* keep the field focused: a commit on blur could move this button away */} onclick={toggleLock}>
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#{lock ? 'link' : 'unlink'}" /></svg>
      </button>
    </div>
    {#each ['cols', 'rows'] as const as k (k)}
      <span class="glass-hint glass-hint--error" id="grid-{k}-err" aria-live="polite">{errors[k] ?? ''}</span>
    {/each}
    {#if grid || editing}
      <button class="pill-btn reset" onclick={() => { resetDraft(); if (grid) onchange(null) }}>{detected ? t('gridReset', { size: dims(detected.cols, detected.rows) }) : t('gridClear')}</button>
    {/if}
  </div>
{/if}

<style>
  .relation { display: grid; grid-template-columns: 16px minmax(0, 1fr) auto; gap: 8px; align-items: center; min-height: 28px; }
  .relation .icon { width: 16px; height: 16px; color: var(--gl-color-text-muted); }
  .relation .good { color: var(--ring); }
  .relation p { margin: 0; line-height: 1.4; color: var(--gl-color-text-muted); }
  .grid-override { display: flex; flex-direction: column; gap: 8px; padding: 12px; border: 1px solid var(--gl-border-subtle); border-radius: 12px; }
  .grid-override p { margin: 0; }
  .counts { display: grid; grid-template-columns: auto minmax(0, 1fr) 36px; gap: 6px 10px; align-items: center; }
  .name { grid-column: 1; font-size: .875rem; }
  .stepper { grid-column: 2; display: grid; grid-template-columns: 36px minmax(0, 1fr) 36px; gap: 4px; align-items: center; }
  .stepper input { font-size: 1rem; text-align: center; padding-inline: 4px; appearance: textfield; }
  .stepper input::-webkit-inner-spin-button { appearance: none; }
  .stepper .icon-btn { width: 36px; height: 36px; }
  .keep { grid-column: 3; grid-row: 1 / span 2; width: 36px; }
  .keep[aria-pressed] { background: transparent; }
  .counts .icon { width: 18px; height: 18px; }
  .glass-hint:empty { display: none; }
  .reset { align-self: flex-start; }
  @media (any-pointer: coarse) {
    .relation { min-height: 44px; }
    .stepper { grid-template-columns: 44px minmax(0, 1fr) 44px; }
    .stepper .icon-btn { width: 44px; height: 44px; }
  }
</style>

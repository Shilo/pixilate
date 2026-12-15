<script lang="ts">
  import icons from '../lib/icons.svg?no-inline'
  import Dimensions from './Dimensions.svelte'
  import { t } from '../lib/i18n.ts'
  import { dims } from '../lib/copy.ts'
  import type { GridOverride, Size } from '../lib/types.ts'
  import { gridState, squareGrid, validateGrid } from '../lib/opts.ts'

  // How the size relates to the pixel grid, with one fix (Match grid), then the grid itself: its header says how many
  // squares there are and opens the editor, like the Size header opens the presets. Editing shows the grid on the original, so people match lines to squares instead of counting them.
  // The counts always cover the whole original, also while empty space is cropped (PRD AUTO-008).
  interface Props {
    state: ReturnType<typeof gridState>; size: Size
    match: GridOverride | null // the grid of what the size covers, when the size could follow it
    grid?: GridOverride | null; detected?: GridOverride | null; W: number; H: number
    found?: number[] | null // the picture's own grid, also when it is too large to use
    editing: boolean; open?: boolean; ontoggle: () => void; onmatch: () => void; onchange: (grid: GridOverride | null) => void
    showGrid: boolean; onlines: () => void // the grid lines setting of the preview, in reach of the numbers
  }
  let { state: relation, size, match, found = null, editing = $bindable(false), grid = null, detected = null, W, H, open = false, ontoggle, onmatch, onchange, showGrid, onlines }: Props = $props()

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

  const counts = $derived(grid ?? detected ?? (found ? { cols: found[0], rows: found[1] } : null))
  const good = $derived(relation === 'gridSame' || relation === 'gridTimes')
  // the header already says that there is none
  const line = $derived(!relation || relation === 'gridNone' ? '' : t(relation, {
    size: found ? dims(found[0], found[1]) : '',
    count: match && size.w ? size.w / match.cols : 1,
  }))

  const draft = () => ({ cols: dc.trim() === '' ? NaN : Number(dc), rows: dr.trim() === '' ? NaN : Number(dr) })
  const errors = $derived(editing ? validateGrid(draft(), W, H) : {})
  function input(k: 'cols' | 'rows', raw: string) {
    editing = true
    if (k === 'cols') dc = raw; else dr = raw
    square(k)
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
  // A grid found twice too fine or too coarse is the common mistake. Both counts change together, whatever Keep shape says.
  const scaled = (k: number): GridOverride => ({ cols: Math.round(draft().cols * k), rows: Math.round(draft().rows * k) })
  function scale(k: number) {
    const g = scaled(k)
    dc = String(g.cols)
    dr = String(g.rows)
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

{#if line}
  <div class="relation">
    <svg class={['icon', { good }]} viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#{good ? 'check' : 'info'}" /></svg>
    <p class="small" id="grid-state" aria-live="polite">{line}</p>
  </div>
{/if}
{#if match && (size.w !== match.cols || size.h !== match.rows)}
  <div class="chips">
    <button class="glass-badge glass-badge--interactive" onclick={onmatch}>{t('matchGrid')} <span class="num">{dims(match.cols, match.rows)}</span></button>
  </div>
{/if}
<h3 class="block-title">
  <button class="section-toggle" id="grid-toggle" aria-expanded={open} aria-controls={open ? 'grid-override' : undefined} onclick={() => { resetDraft(); ontoggle() }}>
    <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#grid-3x3" /></svg>{t('gridLabel')}
    <span class="value num">{counts ? t('dSquares', { size: dims(counts.cols, counts.rows) }) : t('dNoGrid')}</span>
    <svg class="icon chevron" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#chevron-down" /></svg>
  </button>
</h3>
{#if open}
  <div class="grid-override" id="grid-override" role="group" aria-label={t('gridLabel')}>
    <p class="small muted" id="grid-help">{t('gridHelp')}</p>
    <Dimensions id="grid" of={t('gridLabel')} w={dc} h={dr} max={{ w: Math.min(1024, W), h: Math.min(1024, H) }} start={{ w: size.w ?? 64, h: size.h ?? 64 }}
      errors={{ w: errors.cols, h: errors.rows }} help="grid-help" {lock} onlock={toggleLock}
      oninput={(k, raw) => input(k === 'w' ? 'cols' : 'rows', raw)} oncommit={commit}>
      {#snippet beside()}
        <button class="icon-btn" aria-label={t('grid')} title={t('grid')} aria-pressed={showGrid} onmousedown={(e) => e.preventDefault()} onclick={onlines}>
          <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#grid-3x3" /></svg>
        </button>
      {/snippet}
    </Dimensions>
    <div class="chips times">
      {#each [['half', .5], ['double', 2]] as const as [name, k] (name)}
        {@const g = scaled(k)}{@const bad = !!Object.keys(validateGrid(g, W, H)).length}
        <button class="glass-badge glass-badge--interactive" title={bad ? undefined : dims(g.cols, g.rows)} disabled={bad}
          onmousedown={(e) => e.preventDefault() /* a commit on blur could move it away before the click */} onclick={() => scale(k)}>{t(name)}</button>
      {/each}
    </div>
    {#if grid || editing}
      <button class="pill-btn reset" onclick={() => { resetDraft(); if (grid) onchange(null) }}>{detected ? t('gridReset', { size: dims(detected.cols, detected.rows) }) : t('gridClear')}</button>
    {/if}
  </div>
{/if}

<style>
  .relation { display: grid; grid-template-columns: 16px minmax(0, 1fr); gap: 8px; align-items: center; }
  .relation .icon { width: 16px; height: 16px; color: var(--gl-color-text-muted); }
  .relation .good { color: var(--ring); }
  .relation p { line-height: 1.4; color: var(--gl-color-text-muted); }
  .grid-override { display: flex; flex-direction: column; gap: 10px; }
  .times { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .reset { align-self: flex-start; }
</style>

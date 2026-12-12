<script lang="ts">
  import type { Zoom } from '../lib/types.ts'
  import type { Snippet } from 'svelte'
  import icons from '../lib/icons.svg?no-inline'
  import { T } from '../lib/copy.ts'

  interface Props {
    mode: 'before' | 'split' | 'after'
    onmode: (mode: Props['mode']) => void
    showGrid: boolean
    ongrid: () => void
    gridOk: boolean
    gridWhy: string
    zoomText: string
    zoomTitle: string
    onzoom: Zoom
    caption: string | null
    enabled: boolean
    example: boolean
    children: Snippet
  }
  let { mode, onmode, showGrid, ongrid, gridOk, gridWhy, zoomText, zoomTitle, onzoom, caption, enabled, example, children }: Props = $props()
</script>

<div class="bar">
  <div class="glass-segmented" role="group" aria-label={T.view}>
    {#each ['before', 'split', 'after'] as const as m (m)}
      <button class="glass-segmented__item" aria-pressed={mode === m} aria-label={T[m]} title={T[m]} onclick={() => onmode(m)} disabled={!enabled}>
        <svg viewBox="0 0 24 24" class="icon" aria-hidden="true"><use href="{icons}#{m === 'before' ? 'photo' : m === 'split' ? 'split' : 'pixels'}" /></svg>
        {T[m]}
      </button>
    {/each}
  </div>
</div>
<div class="viewport">
  {@render children()}
</div>
{#if caption}<p class="note small muted num">{caption}</p>{/if}
<div class="bar bottom">
  <div class="zoom" role="group" aria-label={T.zoomMenu}>
    <button class="icon-btn" title={T.zoomOut} aria-label={T.zoomOut} onclick={() => onzoom(-1)} disabled={!enabled}>
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#minus" /></svg>
    </button>
    <button class="icon-btn level num" aria-label="{T.zoomLevel}, {zoomText}. {T.actualSize}" title="{zoomTitle}. {T.actualSize}" onclick={() => onzoom(0, 1)} disabled={!enabled}>
      {zoomText === T.fitShrunk ? T.fitImage : zoomText}
    </button>
    <button class="icon-btn" title={T.zoomIn} aria-label={T.zoomIn} onclick={() => onzoom(1)} disabled={!enabled}>
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#plus" /></svg>
    </button>
    <span class="divider"></span>
    <button class="icon-btn" title={T.fitView} aria-label={T.fitView} onclick={() => onzoom(0, null)} disabled={!enabled}>
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#fit" /></svg>
    </button>
    <button class="icon-btn" aria-label={T.grid} aria-pressed={showGrid} aria-disabled={!gridOk} disabled={!enabled}
      title={gridOk ? T.grid : gridWhy} aria-describedby={gridOk ? undefined : 'grid-why'} onclick={ongrid}>
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#grid-3x3" /></svg>
    </button>
    {#if !gridOk}<span class="sr-only" id="grid-why">{gridWhy}</span>{/if}
  </div>
  {#if example}<span class="hint small muted">{T.previewHint}</span>{/if}
</div>

<style>
  .bar { position: relative; display: flex; justify-content: center; align-items: center; padding: 22px 0 4px; }
  .bar.bottom { padding: 4px 0 max(22px, env(safe-area-inset-bottom)); }
  .viewport { position: relative; flex: 1 1 auto; min-height: 0; }
  .glass-segmented, .zoom {
    display: flex; align-items: center; gap: 2px; padding: 4px; background: var(--floating);
    border: 1px solid var(--gl-border-subtle); border-radius: 12px; box-shadow: var(--lift);
  }
  .glass-segmented .glass-segmented__item { display: flex; align-items: center; gap: 8px; padding: 6px 16px; min-height: 34px; }
  .glass-segmented__item svg.icon { width: 16px; height: 16px; }
  .zoom .icon-btn { width: 36px; height: 34px; color: var(--gl-color-text); min-height: 0; }
  .zoom .icon-btn[aria-pressed="true"] { color: var(--ring); }
  .zoom svg { width: 18px; height: 18px; }
  .zoom .level { min-width: 44px; width: auto; padding: 0 3px; font-size: .875rem; }
  .divider { height: 18px; margin-inline: 5px; border-left: 1px solid var(--gl-border-medium); }
  .hint { position: absolute; left: 24px; }
  .note { padding-inline: 16px; text-align: center; }
  @container workspace (max-width: 650px) {
    .bar { padding: 12px 0 0; }
    .bar.bottom { padding: 0 0 12px; }
    .hint { display: none; }
  }
  @container workspace (max-width: 370px) {
    .glass-segmented .glass-segmented__item { padding-inline: 10px; gap: 5px; }
  }
  @container workspace (max-width: 290px) or (max-width: 20rem) {
    .glass-segmented .glass-segmented__item { font-size: clamp(13px, 5cqw, 1rem); padding-inline: 8px; }
    .glass-segmented__item svg.icon { display: none; }
  }
  @container workspace (max-height: 420px) {
    .bar, .bar.bottom { padding: 4px 0; }
    .zoom, .glass-segmented { background: transparent; border: none; box-shadow: none; padding: 0; }
    .glass-segmented__item[aria-pressed="true"] { background: var(--floating); }
  }
  @container workspace (max-height: 220px) {
    :global(#app:has(input[type=number]:focus)) .bar { display: none; }
  }
  @media (pointer: coarse) {
    .zoom .icon-btn, .glass-segmented .glass-segmented__item { min-width: 44px; min-height: 44px; }
    .zoom, .glass-segmented { padding: 2px; }
    .hint { display: none; }
  }
</style>

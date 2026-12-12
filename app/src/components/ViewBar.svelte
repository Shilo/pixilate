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
  {#if caption}
    <span class="note small muted num">{caption}</span>
  {:else if example}
    <span class="hint small muted">{T.previewHint}</span>
  {/if}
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
</div>
<div class="viewport">
  {@render children()}
</div>

<style>
  .bar {
    display: flex; flex: none; align-items: center; justify-content: space-between; gap: 6px 12px;
    padding: 12px max(12px, env(safe-area-inset-right)) 0 max(12px, env(safe-area-inset-left));
  }
  .viewport { position: relative; flex: 1 1 auto; min-height: 0; }
  .glass-segmented, .zoom {
    display: flex; flex: none; align-items: center; gap: 2px; padding: 4px; background: var(--floating);
    border: 1px solid var(--gl-border-subtle); border-radius: 12px; box-shadow: var(--lift);
  }
  .glass-segmented .glass-segmented__item {
    display: flex; align-items: center; gap: 8px; padding: 6px 16px; min-height: 34px;
  }
  .glass-segmented__item svg.icon { width: 16px; height: 16px; }
  .zoom .icon-btn { width: 36px; height: 34px; color: var(--gl-color-text); min-height: 0; }
  .zoom .icon-btn[aria-pressed="true"] { color: var(--ring); }
  .zoom svg { width: 18px; height: 18px; }
  .zoom .level { min-width: 50px; width: auto; padding: 0 3px; font-size: .875rem; }
  .divider { height: 18px; margin-inline: 5px; border-left: 1px solid var(--gl-border-medium); }
  .note, .hint { text-align: center; }
  @media (any-pointer: coarse) {
    .zoom .icon-btn, .glass-segmented .glass-segmented__item { min-width: 44px; min-height: 44px; }
    .zoom, .glass-segmented { padding: 2px; }
    .hint { display: none; }
  }
  @container workspace (max-width: 780px) or (max-width: 46rem) {
    .hint { display: none; }
    .bar { flex-wrap: wrap; }
    .note { order: 1; flex-basis: 100%; }
  }
  @container workspace (max-width: 650px) or (max-width: 38rem) {
    .bar { padding: 8px max(8px, env(safe-area-inset-right)) 0 max(8px, env(safe-area-inset-left)); }
    .glass-segmented .glass-segmented__item { padding-inline: 10px; }
    .glass-segmented__item svg.icon { display: none; }
  }
  @container workspace (max-width: 510px) or (max-width: 31rem) {
    .bar { gap: 4px; }
    .glass-segmented, .zoom { gap: 0; padding: 2px; }
    .glass-segmented .glass-segmented__item { padding-inline: 6px; font-size: .8125rem; }
    .zoom { background: transparent; border: 0; box-shadow: none; padding: 0; }
    .zoom .level { min-width: 44px; padding-inline: 0; font-size: .8125rem; }
    .divider { display: none; }
  }
  @container workspace (min-width: 374px) and (max-width: 389px) {
    .bar { padding-inline: max(4px, env(safe-area-inset-left)) max(4px, env(safe-area-inset-right)); }
    .glass-segmented .glass-segmented__item { padding-inline: 4px; }
  }
  @container workspace (max-width: 373px) or (max-width: 23rem) {
    .bar { justify-content: center; row-gap: 2px; }
    .glass-segmented .glass-segmented__item { padding-inline: 12px; font-size: clamp(14px, 5cqw, 1rem); }
    .zoom .icon-btn { width: 44px; }
    .zoom .level { width: auto; font-size: clamp(14px, 5cqw, 1rem); }
  }
  @container workspace (max-height: 420px) {
    .bar { padding-top: 4px; }
    .glass-segmented, .zoom { padding: 0; border: 0; box-shadow: none; background: transparent; }
    .glass-segmented__item[aria-pressed="true"] { background: var(--floating); }
  }
  @container workspace (max-height: 220px) {
    :global(#app:has(input[type=number]:focus)) .bar { display: none; }
  }
</style>

<script lang="ts">
  import { t } from '../lib/i18n.ts'
  import type { View, Zoom } from '../lib/types.ts'
  import type { Snippet } from 'svelte'
  import { KEYS, VIEWS } from '../lib/keys.ts'
  import icons from '../lib/icons.svg?no-inline'

  interface Props {
    mode: View
    onmode: (mode: Props['mode']) => void
    showGrid: boolean
    ongrid: () => void
    magnify: boolean
    onmagnify: () => void
    gridWhy: string // why grid lines cannot be seen now, if so
    zoomText: string
    zoomTitle: string
    onzoom: Zoom
    caption: string | null
    loopSide: 'before' | 'after' | null
    enabled: boolean
    children: Snippet
  }
  let { mode, onmode, showGrid, ongrid, magnify, onmagnify, gridWhy, zoomText, zoomTitle, onzoom, caption, loopSide, enabled, children }: Props = $props()
  const ICONS = { before: 'image', split: 'square-split-horizontal', after: 'blocks', loop: 'repeat' }
</script>

<div class="bar">
  <div class="glass-segmented" role="group" aria-label={t('view')}>
    {#each VIEWS as m (m)}
      <button class="glass-segmented__item" aria-pressed={mode === m} aria-label={t(m)} aria-keyshortcuts={KEYS[m]} title="{m === 'loop' ? t('loopHelp') : t(m)} ({KEYS[m]})" onclick={() => onmode(m)} disabled={!enabled}>
        <svg viewBox="0 0 24 24" class="icon" aria-hidden="true"><use href="{icons}#{ICONS[m]}" /></svg>
        {t(m)}
      </button>
    {/each}
  </div>
  {#if caption}
    <span class="note small muted num">{caption}</span>
  {:else if loopSide}
    <!-- Both words keep their place, so the label never changes size. Screen readers find the current one here, but it
         is no live region: a word every 1.2 seconds would drown out everything else. -->
    <span class="loop-side stack small"><span class:on={loopSide === 'before'}>{t('before')}</span><span class:on={loopSide === 'after'}>{t('after')}</span></span>
  {/if}
  <div class="zoom" role="group" aria-label={t('zoomMenu')}>
    <button class="icon-btn" title={t('zoomOut')} aria-label={t('zoomOut')} onclick={() => onzoom(-1)} disabled={!enabled}>
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#minus" /></svg>
    </button>
    <button class="icon-btn level num" aria-label="{t('zoomLevel')}, {zoomText}. {t('actualSize')}" title="{zoomTitle}. {t('actualSize')}" onclick={() => onzoom(0, 1)} disabled={!enabled}>
      {zoomText}
    </button>
    <button class="icon-btn" title={t('zoomIn')} aria-label={t('zoomIn')} onclick={() => onzoom(1)} disabled={!enabled}>
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#plus" /></svg>
    </button>
    <span class="divider"></span>
    <button class="icon-btn" title={t('fitView')} aria-label={t('fitView')} onclick={() => onzoom(0, null)} disabled={!enabled}>
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#maximize" /></svg>
    </button>
    <button class="icon-btn" aria-label={t('grid')} aria-pressed={showGrid} disabled={!enabled}
      aria-keyshortcuts={KEYS.grid} title="{t('grid')} ({KEYS.grid}){gridWhy && `. ${gridWhy}`}" aria-describedby={gridWhy ? 'grid-why' : undefined} onclick={ongrid}>
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#grid-3x3" /></svg>
    </button>
    <button class="icon-btn" aria-label={t('magnifier')} aria-pressed={magnify} disabled={!enabled} aria-keyshortcuts={KEYS.magnifier} title="{t('magnifier')} ({KEYS.magnifier})" onclick={onmagnify}>
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#search" /></svg>
    </button>
    {#if gridWhy}<span class="sr-only" id="grid-why">{gridWhy}</span>{/if}
  </div>
</div>
<div class="viewport">
  {@render children()}
</div>

<style>
  .bar {
    position: relative; z-index: 1; display: flex; flex: none; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 6px 12px;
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
  .loop-side {
    padding: 5px 14px; border-radius: 9px; text-align: center; font-weight: 600; pointer-events: none;
    background: var(--floating); border: 1px solid var(--gl-border-subtle); box-shadow: var(--lift);
  }
  .note { text-align: center; overflow-wrap: anywhere; }
  @media (any-pointer: coarse) {
    .zoom .icon-btn, .glass-segmented .glass-segmented__item { min-width: 44px; min-height: 44px; }
    .zoom, .glass-segmented { padding: 2px; }
  }
  @container workspace (max-width: 780px) or (max-width: 46rem) {
    .note { order: 1; flex-basis: 100%; }
    /* No room between the panels: below them, over the preview, so the picture keeps its place. */
    .loop-side { position: absolute; top: calc(100% + 8px); left: 50%; transform: translateX(-50%); }
  }
  @container workspace (max-width: 650px) or (max-width: 38rem) {
    .bar { padding: 8px max(8px, env(safe-area-inset-right)) 0 max(8px, env(safe-area-inset-left)); }
    .glass-segmented .glass-segmented__item { padding-inline: 10px; }
    .glass-segmented__item svg.icon { display: none; }
  }
  @container workspace (max-width: 510px) or (max-width: 31rem) {
    /* The views, then the zoom tools, each centred on a row of its own. */
    .bar { justify-content: center; gap: 2px 4px; }
    .glass-segmented, .zoom { gap: 0; padding: 2px; }
    .glass-segmented .glass-segmented__item { padding-inline: 10px; font-size: clamp(14px, 4.4cqw, .9375rem); }
    .zoom { background: transparent; border: 0; box-shadow: none; padding: 0; }
    .zoom .icon-btn { width: 44px; }
    .zoom .level { width: auto; padding-inline: 0; font-size: clamp(14px, 4.4cqw, .9375rem); }
    .divider { display: none; }
  }
  @container workspace (max-height: 420px) {
    .bar { padding-top: 4px; }
    .glass-segmented, .zoom { padding: 0; border: 0; box-shadow: none; background: transparent; }
    .glass-segmented__item[aria-pressed="true"] { background: var(--floating); }
  }
  /* Short and wide: one row leaves the preview its height. */
  @container workspace (max-height: 420px) and (min-width: 480px) and (max-width: 650px) {
    .bar { gap: 4px; padding-inline: max(4px, env(safe-area-inset-left)) max(4px, env(safe-area-inset-right)); justify-content: space-between; }
    .glass-segmented, .zoom { gap: 0; }
    .glass-segmented .glass-segmented__item { padding-inline: 5px; font-size: .8125rem; }
    .zoom .level { min-width: 44px; padding-inline: 0; font-size: .8125rem; }
    .divider { display: none; }
  }
  @container workspace (max-height: 220px) {
    :global(#app:has(input[inputmode]:focus)) .bar { display: none; }
  }
</style>

<script lang="ts">
  import { t } from '../lib/i18n.ts'
  import icons from '../lib/icons.svg?no-inline'
  import { saveLabel, moreLabel, dims } from '../lib/copy.ts'
  import { exportScales } from '../lib/geometry.ts'

  interface Props {
    w?: number; h?: number; scale: number; disabled: string | null; primary: boolean
    canCopy: boolean; canShare: boolean
    onscale: (scale: number) => void; onsave: () => void; oncopy: () => void; onshare: () => void
  }
  let { w = 0, h = 0, scale, disabled, primary, canCopy, canShare, onscale, onsave, oncopy, onshare }: Props = $props()
  const off = $derived(!!disabled || !w)
  const label = $derived(w ? saveLabel(w, h, scale) : (disabled ?? t('savePng')))
  let options: HTMLDivElement
  let optionsButton: HTMLButtonElement

  function saveFromOptions() {
    options.hidePopover()
    optionsButton.focus()
    onsave()
  }
</script>

<div class="export-bar" class:primary>
  <button id="save" aria-disabled={off} aria-label={label} title={disabled ?? label}
    aria-describedby={disabled ? 'save-why' : undefined} onclick={onsave}>
    <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#download" /></svg>
    <span class="full">{t('savePng')}</span>
    <span class="brief">{t('save')}{#if w}<span class="dimensions num">{dims(w * scale, h * scale)}</span>{/if}</span>
    {#if scale > 1}<span class="multiplier num">{scale}×</span>{/if}
  </button>
  <button class="options" bind:this={optionsButton} popovertarget="export-options" aria-label={moreLabel(scale)} title={t('saveOptions')} disabled={!w}>
    <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#chevron-down" /></svg>
  </button>
</div>
{#if disabled}<span class="sr-only" id="save-why">{disabled}</span>{/if}

<div class="menu" id="export-options" bind:this={options} popover="auto" aria-labelledby="export-title">
  <div class="heading">
    <h2 id="export-title" class="block-title">{t('saveOptions')}</h2>
    <button class="icon-btn" aria-label={t('close')} popovertarget="export-options" popovertargetaction="hide">
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#x" /></svg>
    </button>
  </div>
  {#if w}
    <span class="small muted" id="scale-label">{t('enlarge')}</span>
    <div class="glass-segmented" role="group" aria-labelledby="scale-label">
      {#each exportScales(w, h) as k (k)}
        <button class="glass-segmented__item num" aria-pressed={scale === k} onclick={() => onscale(k)}>{k}×</button>
      {/each}
    </div>
    <div class="readout"><span>{t('finalSize')}</span><strong class="num">{dims(w * scale, h * scale)} px</strong></div>
    <div class="row">
      {#if canCopy}
        <button class="pill-btn" disabled={off} onclick={oncopy}>
          <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#copy" /></svg>{t('copy')}
        </button>
      {/if}
      <button class="pill-btn primary" disabled={off} title={disabled ?? label}
        aria-describedby={disabled ? 'save-why' : undefined} onclick={saveFromOptions}>
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#download" /></svg>{t('savePng')}
      </button>
      {#if canShare}
        <button class="pill-btn" disabled={off} onclick={onshare}>
          <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#share" /></svg>{t('share')}
        </button>
      {/if}
    </div>
  {/if}
</div>

<style>
  .export-bar { display: flex; flex: none; white-space: nowrap; border-radius: 8px; background: var(--button-bg); }
  .export-bar.primary, .pill-btn.primary:not(:disabled) { background: var(--gl-color-primary); color: var(--gl-color-on-primary); }
  .export-bar button {
    display: inline-flex; align-items: center; gap: 8px; justify-content: center; font-size: .875rem; font-weight: 600;
    padding: 0 14px; min-height: 38px; cursor: pointer; background: transparent; border: 0; border-radius: 8px 0 0 8px;
    transition: background-color 150ms;
  }
  .export-bar .options { width: 34px; padding: 0; border-radius: 0 8px 8px 0; position: relative; }
  .options::before { content: ''; width: 1px; height: 55%; position: absolute; left: 0; background: currentColor; opacity: .25; }
  .options .icon { width: 16px; }
  .export-bar [aria-disabled="true"] { cursor: not-allowed; opacity: .55; }
  .export-bar:has([aria-disabled="true"]) { background: var(--button-bg); color: var(--gl-color-text); }
  .brief { display: none; }
  .multiplier { font-size: .8125rem; }
  #export-options { padding: 12px 18px 18px; right: max(10px, env(safe-area-inset-right)); }
  .heading, .readout { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .heading { margin: -3px -8px 6px 0; }
  .glass-segmented { width: 100%; flex-wrap: wrap; margin-top: 6px; }
  .glass-segmented__item { padding-inline: 3px; flex: 1 0 44px; }
  .readout { margin-top: 16px; flex-wrap: wrap; }
  .row { margin-top: 18px; flex-wrap: wrap; align-items: stretch; }
  .pill-btn { flex: 1 1 7.5rem; overflow-wrap: anywhere; padding-block: 6px; }
  .pill-btn.primary { font-weight: 600; }
  @media (hover: hover) {
    .export-bar button:hover:not([aria-disabled="true"]):not(:disabled) { background: color-mix(in srgb, currentColor 8%, transparent); }
    .pill-btn.primary:not(:disabled):hover { background: var(--primary-hover); }
  }
  @media (any-pointer: coarse) {
    .export-bar button { min-height: 44px; }
    .export-bar .options { width: 44px; }
  }
  @media (max-width: 580px), (max-width: 36rem) {
    #save { padding: 0 5px; min-width: 72px; min-height: 44px; gap: 4px; }
    #save .icon, .full, .multiplier { display: none; }
    .brief { display: grid; line-height: 1.2; gap: 1px; }
    .dimensions { font-size: .75rem; font-weight: 460; white-space: nowrap; }
    .export-bar .options { width: 44px; }
  }
  @media (max-width: 360px), (max-width: 23rem) {
    #save { min-width: 59px; padding-inline: 4px; font-size: clamp(14px, 4.5vw, 1rem); }
  }
  @container layout (max-width: 18rem) {
    #save { font-size: .875rem; padding-inline: 5px; }
  }
</style>

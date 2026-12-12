<script lang="ts">
  import type { Snippet } from 'svelte'
  import { onMount } from 'svelte'
  import icons from '../lib/icons.svg?no-inline'
  import { T } from '../lib/copy.ts'
  import Dialog from './Dialog.svelte'

  let { name, filename, sample, detailsEnabled, onpick, onexample, ondetails, children }: {
    name: string
    filename: string
    sample: string | null
    detailsEnabled: boolean
    onpick: () => void
    onexample: (path: string) => void
    ondetails: () => void
    children: Snippet
  } = $props()

  const examples = Object.entries(T.samples).map(([key, label]) => ({
    label,
    path: key === 'lake' ? 'lake-day.webp' : `samples/${key}.png`,
    thumb: key === 'lake' ? 'lake-day.webp' : `samples/${key}-thumb.png`,
  }))
  const current = $derived(examples.find(e => e.path === sample))
  let help = $state(false)
  let dark = $state(document.documentElement.dataset.theme === 'dark')
  let options: HTMLDivElement
  let documentButton: HTMLButtonElement

  function setTheme(night: boolean) {
    dark = night
    const theme = night ? 'dark' : 'light'
    document.documentElement.dataset.theme = theme
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', night ? '#202225' : '#ffffff')
  }
  function switchTheme() {
    setTheme(!dark)
    try { localStorage.setItem('pixilate-theme', dark ? 'dark' : 'light') } catch { /* Session only. */ }
  }
  function showGuide() {
    if (options.matches(':popover-open')) {
      options.hidePopover()
      documentButton.focus()
    }
    help = true
  }
  onMount(() => setTheme(dark))
</script>

{#snippet utilities()}
  <button class="icon-btn" aria-label={T.help} title={T.help} onclick={showGuide}>
    <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#help" /></svg>
    <span>{T.help}</span>
  </button>
  <button class="icon-btn" title={dark ? T.light : T.dark} aria-label={dark ? T.light : T.dark} onclick={switchTheme}>
    <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#{dark ? 'sun' : 'moon'}" /></svg>
    <span>{dark ? T.light : T.dark}</span>
  </button>
{/snippet}

<header class="top">
  <div class="start">
    <h1 class="brand"><img src="{import.meta.env.BASE_URL}mark.svg" alt="" width="28" height="28" /><span>{T.app}</span></h1>
    <button class="open" class:primary={!!sample || !name} title={T.openImage} aria-label={T.openImage} onclick={onpick}>
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#folder" /></svg>
      <span>{T.openImage}</span><span class="brief">{T.open}</span>
    </button>
  </div>
  <div class="document">
    <button class="filename" bind:this={documentButton} popovertarget="image-options"
      aria-label="{T.documentMenu}, {current ? T.example + ' · ' + current.label : name || T.examples}" title={name || T.examples}>
      {#if current}<span class="example">{T.example}</span>{/if}
      <span class="name" class:sample-name={!!current}>{current?.label ?? (filename || T.examples)}</span>
      <svg class="icon chevron" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#down" /></svg>
    </button>
    <button class="icon-btn info" aria-label={T.details} title={T.details} onclick={ondetails} disabled={!detailsEnabled}>
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#info" /></svg>
    </button>
  </div>
  <div class="end">
    <div class="utils">{@render utilities()}</div>
    {@render children()}
  </div>
</header>

<div id="image-options" class="menu" popover="auto" bind:this={options}>
  {#if name}<p class="current num">{name}</p>{/if}
  <h2 class="block-title">{T.examples}</h2>
  <div class="samples">
    {#each examples as e (e.path)}
      <button onclick={() => { options.hidePopover(); onexample(e.path) }} aria-pressed={e.path === sample}>
        <img width="44" height="34" src={import.meta.env.BASE_URL + e.thumb} loading="lazy" alt="" />
        {e.label}
        {#if e.path === sample}<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#check"/></svg>{/if}
      </button>
    {/each}
  </div>
  <div class="compact-utils">{@render utilities()}</div>
</div>

<Dialog open={help} labelledby="help-title" onclose={() => (help = false)}>
  <div class="help-head">
    <h2 id="help-title">{T.help}</h2>
    <button class="icon-btn" aria-label={T.close} onclick={() => (help = false)}>
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#x" /></svg>
    </button>
  </div>
  <div class="guide-body">
    {#each T.guide as [title, text] (title)}
      <section><h3>{title}</h3><p>{text}</p></section>
    {/each}
    <a class="linkish" href="https://github.com/Shilo/pixilate" target="_blank" rel="noreferrer">
      {T.source}<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#external" /></svg>
    </a>
  </div>
</Dialog>

<style>
  .top {
    grid-area: top; display: grid; grid-template-columns: 1fr minmax(0, auto) 1fr; align-items: center;
    padding: env(safe-area-inset-top) max(20px, env(safe-area-inset-right)) 0 max(22px, env(safe-area-inset-left));
    border-bottom: 1px solid var(--gl-border-subtle); background: var(--surface-solid);
    min-height: var(--head-h); gap: 14px;
  }
  .start, .end, .brand, .document, .filename, .open, .utils { display: flex; align-items: center; }
  .end { justify-content: flex-end; gap: 16px; }
  .start { gap: 22px; }
  .brand {
    flex: none; gap: 8px; font-size: 1.3125rem; font-weight: 700; line-height: 1; letter-spacing: -.035em;
    color: var(--gl-color-text-heading);
  }
  .brand::after { content: ''; width: 1px; height: 24px; background: var(--gl-border-medium); margin-left: 14px; }
  .open, .filename, .samples button {
    cursor: pointer; border: 0; background: transparent; font-size: .875rem; border-radius: 8px; min-height: 38px; gap: 9px;
    font-weight: 560; padding: 0 10px; transition: background-color .15s;
  }
  .open { padding: 0 15px; font-weight: 600; flex: none; background: var(--button-bg); }
  .open .icon, .info .icon { width: 18px; height: 18px; }
  .open.primary { background: var(--gl-color-primary); color: var(--gl-color-on-primary); }
  .filename { min-width: 0; gap: 7px; }
  .example { color: var(--gl-color-text-muted); font-weight: 450; }
  .example::after { content: '/'; margin-left: 7px; opacity: .55; }
  .name { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; max-width: 25vw; }
  .chevron { width: 15px; height: 15px; color: var(--gl-color-text-muted); }
  .info { width: 34px; }
  .brief, .compact-utils, .utils span { display: none; }
  .current { font-size: .8125rem; color: var(--gl-color-text-muted); padding: 4px 8px 12px; overflow-wrap: anywhere; }
  #image-options { inset-inline: 0; margin-inline: auto; width: min(288px, 100vw - 24px); }
  .menu h2 { padding: 6px 8px 8px; }
  .samples button { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 48px; text-align: start; }
  .samples img { object-fit: contain; image-rendering: pixelated; border-radius: 5px; }
  .samples .icon { margin-left: auto; color: var(--ring); }
  .help-head { display: flex; align-items: center; justify-content: space-between; padding: 18px 20px 10px 24px; }
  .help-head h2 { font-size: 1.3125rem; letter-spacing: -.025em; }
  .guide-body { padding: 4px 24px 24px; overflow: auto; }
  .guide-body h3 { font-size: 1rem; margin-bottom: 4px; }
  .guide-body p { color: var(--gl-color-text-muted); line-height: 1.5; }
  .guide-body section { margin-bottom: 18px; }
  .guide-body a { min-height: 44px; gap: 6px; }
  @media (hover: hover) {
    .open:hover, .filename:hover, .samples button:hover { background: var(--hover); }
    .open.primary:hover { background: var(--primary-hover); }
  }
  @media (any-pointer: coarse) {
    .open, .filename { min-height: 44px; }
    .info { width: 44px; }
  }
  @media (max-width: 950px), (max-width: 62rem) {
    .top { grid-template-columns: auto minmax(0, 1fr) auto; padding-inline: max(12px, env(safe-area-inset-left)) max(12px, env(safe-area-inset-right)); gap: 6px; }
    .start { gap: 12px; }
    .brand span, .brand::after { display: none; }
    .document { justify-content: center; }
    .end { gap: 6px; }
  }
  @media (max-width: 700px), (max-width: 44rem) {
    .utils { display: none; }
    .compact-utils { display: grid; margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--gl-border-subtle); }
    .compact-utils button { width: 100%; justify-content: start; padding-inline: 12px; gap: 12px; font-size: .875rem; }
    .filename { padding: 0 4px; }
    .open { padding-inline: 12px; gap: 7px; }
  }
  @media (max-width: 580px), (max-width: 36rem) {
    .open span:not(.brief), .sample-name, .example::after { display: none; }
    .brief { display: inline; }
    .brand img { width: 24px; height: 24px; }
    .start { gap: 8px; }
    .example { color: inherit; font-weight: 560; }
    .top { gap: 2px; padding-inline: max(9px, env(safe-area-inset-left)) max(9px, env(safe-area-inset-right)); }
    .filename { gap: 3px; }
    .info { width: 44px; height: 44px; }
  }
  @media (max-width: 383px), (max-width: 24rem) {
    .brand { position: absolute; clip-path: inset(50%); width: 1px; overflow: hidden; }
    .open { padding-inline: 10px; }
  }
  @media (max-width: 340px) {
    .open .icon { display: none; }
    .open { padding-inline: 12px; }
  }
  @container layout (max-width: 18rem) {
    .top { grid-template-columns: 1fr 1fr; row-gap: 0; }
    .open .icon, .brand { display: none; }
    .document { grid-column: 1 / -1; grid-row: 2; }
    .name { max-width: 60vw; }
  }
</style>

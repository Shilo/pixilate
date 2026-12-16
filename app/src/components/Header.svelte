<script lang="ts">
  import type { Snippet } from 'svelte'
  import { onMount } from 'svelte'
  import icons from '../lib/icons.svg?no-inline'
  import { T } from '../lib/copy.ts'
  import { browserLocale, languageChoice, pickLanguage, t } from '../lib/i18n.ts'
  import { languageMenu } from '../lib/language-menu.ts'
  import type { MenuItem } from '../lib/menu.ts'
  import Dialog from './Dialog.svelte'
  import Menu from './Menu.svelte'

  let { name, filename, sample, detailsEnabled, inspectorOpen, keysAnywhere, onkeys, reset, onpick, onpaste, onexample, ondetails, oninspector, children }: {
    name: string
    filename: string
    sample: string | null
    detailsEnabled: boolean
    inspectorOpen: boolean | null
    keysAnywhere: boolean
    onkeys: (on: boolean) => void
    reset: (() => void) | null | undefined // null: nothing to reset; undefined: the Tools panel has it (phones)
    onpick: () => void
    onpaste: (() => void) | null // null: this browser cannot read the clipboard from a button
    onexample: (path: string) => void
    ondetails: () => void
    oninspector: () => void
    children: Snippet
  } = $props()

  const examples = $derived(Object.entries(T.samples).map(([key, label]) => ({
    label,
    path: key === 'lake' ? 'lake-day.webp' : `samples/${key}.png`,
    thumb: key === 'lake' ? 'lake-day.webp' : `samples/${key}-thumb.png`,
  })))
  const current = $derived(examples.find(e => e.path === sample))
  let automatic = $state(browserLocale())
  let languageFailed = $state(false)
  let help = $state(false)
  let dark = $state(document.documentElement.dataset.theme === 'dark')
  const themeLabel = $derived(dark ? t('light') : t('dark'))
  let options: HTMLDivElement
  // Settings first, then information, with the links out of the app last.
  const more = $derived<MenuItem[]>([
    languageMenu(automatic, loaded => (languageFailed = !loaded)),
    { label: themeLabel, icon: dark ? 'sun' : 'moon', run: switchTheme },
    'sep',
    // Phones move Details here to leave the image name room in the header.
    { label: t('details'), icon: 'info', class: 'details', disabled: !detailsEnabled, run: ondetails },
    { label: t('help'), icon: 'circle-help', run: () => (help = true) },
    { label: t('sourceCode'), icon: 'github', href: 'https://github.com/Shilo/pixilate' },
    { label: t('terms'), icon: 'file-text', href: 'https://github.com/Shilo/Shilo/blob/main/TERMS.md' },
  ])
  // A failed download says so for a moment beside the menu.
  $effect(() => {
    if (!languageFailed) return
    const timer = setTimeout(() => (languageFailed = false), 6000)
    return () => clearTimeout(timer)
  })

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
  function browserChanged() {
    automatic = browserLocale()
    if (!languageChoice()) void pickLanguage('')
  }
  onMount(() => setTheme(dark))
</script>

<svelte:head><title>{t('pageTitle')}</title></svelte:head>
<svelte:window onlanguagechange={browserChanged} />

<header class="top">
  <div class="start">
    <h1 class="brand">
      <picture>
        <source media="(max-width: 67rem)" srcset="{import.meta.env.BASE_URL}brand/{dark ? 'mark.svg' : 'mark-light.svg'}" />
        <img src="{import.meta.env.BASE_URL}brand/inline{dark ? '' : '-light'}.svg" alt={T.app} />
      </picture>
    </h1>
    <button class="open" title={t('openHint')} aria-label={t('openImage')} onclick={onpick}>
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#folder-open" /></svg>
      <span>{t('openImage')}</span><span class="brief">{t('open')}</span>
    </button>
  </div>
  <div class="document">
    <button class="filename" popovertarget="image-options"
      aria-label="{t('documentMenu')}, {current ? t('example') + ' · ' + current.label : name || t('examples')}" title={name || t('examples')}>
      {#if current}<span class="example">{t('example')}</span>{/if}
      <span class={['name', { 'sample-name': !!current }]}>{current?.label ?? (filename || t('examples'))}</span>
      <svg class="icon chevron" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#chevron-down" /></svg>
    </button>
    <button class="icon-btn info" aria-label={t('details')} title={t('details')} onclick={ondetails} disabled={!detailsEnabled}>
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#info" /></svg>
    </button>
  </div>
  <div class="end">
    {#if reset !== undefined}
      <!-- Its place is kept, so nothing beside it moves when there is something to reset. -->
      <button class="icon-btn filled" style:visibility={reset ? null : 'hidden'} aria-label={t('reset')} title={t('reset')} onclick={reset}>
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#rotate-ccw" /></svg>
      </button>
    {/if}
    {@render children()}
    {#if inspectorOpen !== null}
      {@const label = inspectorOpen ? t('hideSettings') : t('showSettings')}
      <!-- The label and icon carry the state, so the button never shows a pressed look. -->
      <button class="icon-btn filled" aria-label={label} title={label} aria-controls="inspector"
        onclick={(e) => { e.currentTarget.focus({ preventScroll: true }); oninspector() }}>
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#{inspectorOpen ? 'panel-right-close' : 'panel-right-open'}" /></svg>
      </button>
    {/if}
    <button class="icon-btn filled more-btn" popovertarget="more-menu" aria-haspopup="menu" aria-label={t('more')} title={t('more')}>
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#ellipsis" /></svg>
    </button>
  </div>
</header>

<div id="image-options" class="menu" popover="auto" bind:this={options}>
  {#if name}<p class="current num">{name}</p>{/if}
  {#if onpaste}
    <button class="pill-btn paste" onclick={() => { options.hidePopover(); onpaste() }}>
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#clipboard-paste" /></svg>{t('keyPaste')}
    </button>
  {/if}
  <p class="small hint">{t('openHint')}</p>
  <h2 class="block-title">{t('examples')}</h2>
  <div class="samples">
    {#each examples as e (e.path)}
      <button onclick={() => { options.hidePopover(); onexample(e.path) }} aria-pressed={e.path === sample}>
        <img width="44" height="34" src={import.meta.env.BASE_URL + e.thumb} loading="lazy" alt="" />
        {e.label}
        {#if e.path === sample}<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#check"/></svg>{/if}
      </button>
    {/each}
  </div>
</div>

<Menu id="more-menu" label={t('more')} items={more} />
{#if languageFailed}<p role="alert" class="language-error">{t('languageFailed')}</p>{/if}

<Dialog open={help} labelledby="help-title" onclose={() => (help = false)}>
  <div class="help-head">
    <h2 id="help-title">{t('help')}</h2>
    <button class="icon-btn" aria-label={t('close')} onclick={() => (help = false)}>
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#x" /></svg>
    </button>
  </div>
  <div class="guide-body">
    {#each T.guide as [title, text] (title)}
      <section><h3>{title}</h3><p>{text}</p></section>
    {/each}
    <section class="keys">
      <h3>{t('keys')}</h3>
      <table><tbody>{#each T.keyRows as [k, a] (k)}<tr><th scope="row"><kbd>{k}</kbd></th><td>{a}</td></tr>{/each}</tbody></table>
      <label class="glass-toggle key-switch">
        <input class="glass-toggle__input" type="checkbox" role="switch" checked={keysAnywhere} aria-describedby="keys-hint" onchange={(e) => onkeys(e.currentTarget.checked)} />
        <span class="glass-toggle__track"><span class="glass-toggle__thumb"></span></span>
        <span class="glass-toggle__label">{t('quickKeys')}</span>
      </label>
      <p class="small" id="keys-hint">{t('quickKeysHint')}</p>
    </section>
    <a class="linkish" href="https://github.com/Shilo/pixilate" target="_blank" rel="noreferrer">
      {t('source')}<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#external-link" /></svg>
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
  .start, .end, .brand, .document, .filename, .open { display: flex; align-items: center; }
  .end { justify-content: flex-end; gap: 8px; }
  /* Toolbar buttons beside Save share its filled look. */
  .icon-btn.filled { background: var(--button-bg); color: var(--gl-color-text); }
  .start { gap: 22px; }
  .brand { flex: none; gap: 8px; }
  .brand img { display: block; width: auto; height: 30px; }
  .brand::after { content: ''; width: 1px; height: 24px; background: var(--gl-border-medium); margin-left: 14px; }
  .open, .filename, .samples button {
    cursor: pointer; border: 0; background: transparent; font-size: .875rem; border-radius: 8px; min-height: 38px; gap: 9px;
    font-weight: 560; padding: 0 10px; transition: background-color .15s;
  }
  .open { padding: 0 15px; font-weight: 600; flex: none; background: var(--button-bg); }
  .open .icon, .info .icon { width: 18px; height: 18px; }
  .document { min-width: 0; }
  .filename { min-width: 0; gap: 7px; }
  .example { color: var(--gl-color-text-muted); font-weight: 450; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .example::after { content: '/'; margin-left: 7px; opacity: .55; }
  .name { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; max-width: 25vw; }
  .chevron { width: 15px; height: 15px; color: var(--gl-color-text-muted); }
  .info { width: 34px; }
  .brief, :global(#more-menu .details) { display: none; }
  .more-btn { anchor-name: --more-button; }
  /* Right-aligned under the button, kept on screen. */
  :global(#more-menu) {
    --more-w: min(280px, 100vw - 24px);
    position: fixed; width: var(--more-w);
    inset: calc(var(--head-h) - 3px) clamp(12px, anchor(--more-button right, 12px), 100vw - var(--more-w) - 12px) auto auto;
  }
  .language-error {
    position: fixed; top: calc(var(--head-h) + 4px); right: 12px; z-index: 30; max-width: min(320px, 100vw - 24px);
    padding: 12px 14px; border: 1px solid var(--gl-border-medium); border-radius: 12px;
    background: var(--floating); box-shadow: var(--menu-shadow); font-size: .875rem;
  }
  .current { font-size: .8125rem; color: var(--gl-color-text-muted); padding: 4px 8px 12px; overflow-wrap: anywhere; }
  #image-options { inset-inline: 0; margin-inline: auto; width: min(288px, 100vw - 24px); }
  .paste { width: 100%; }
  .hint { color: var(--gl-color-text-muted); line-height: 1.4; padding: 8px 8px 10px; }
  .menu h2 { padding: 6px 8px 8px; }
  .samples button { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 48px; text-align: start; overflow-wrap: anywhere; }
  .samples img { object-fit: contain; image-rendering: pixelated; border-radius: 5px; }
  .samples .icon { margin-left: auto; color: var(--ring); }
  .help-head { display: flex; align-items: center; justify-content: space-between; padding: 18px 20px 10px 24px; }
  .help-head h2 { font-size: 1.3125rem; letter-spacing: -.025em; }
  .guide-body { padding: 4px 24px 24px; overflow: auto; }
  .guide-body h3 { font-size: 1rem; margin-bottom: 4px; }
  .guide-body p { color: var(--gl-color-text-muted); line-height: 1.5; }
  .guide-body section { margin-bottom: 18px; }
  .guide-body a { min-height: 44px; gap: 6px; }
  .keys table { border-collapse: collapse; font-size: .875rem; }
  .keys th, .keys td { text-align: start; padding: 4px 12px 4px 0; vertical-align: top; }
  .keys th { font-weight: 500; }
  .key-switch { min-height: 44px; margin-top: 8px; }
  kbd { font-family: inherit; font-size: .8125rem; padding: 1px 6px; border-radius: 5px; border: 1px solid var(--gl-border-medium); }
  @media (hover: hover) {
    .open:hover, .filename:hover, .samples button:hover { background: var(--hover); }
  }
  @media (any-pointer: coarse) {
    .open, .filename { min-height: 44px; }
    .info { width: 44px; }
  }
  @media (max-width: 67rem) {
    .top { grid-template-columns: auto minmax(0, 1fr) auto; padding-inline: max(12px, env(safe-area-inset-left)) max(12px, env(safe-area-inset-right)); gap: 6px; }
    .start { gap: 12px; }
    .brand::after { display: none; }
    .brand img { width: 28px; height: 28px; }
    .document { justify-content: center; }
    .end { gap: 6px; }
  }
  /* Leave room for the inspector toggle and longer translations on landscape phones. */
  @media (max-width: 700px), (max-width: 44rem), (max-width: 54rem) and (max-height: 559px) {
    .filename { padding: 0 4px; }
    .open { padding-inline: 12px; gap: 7px; }
    .info { display: none; }
    :global(#more-menu .details) { display: flex; }
  }
  @media (max-width: 48rem), (max-width: 62rem) and (max-height: 559px) {
    .open span:not(.brief) { display: none; }
    .brief { display: inline; }
  }
  @media (max-width: 580px), (max-width: 36rem), (max-width: 44rem) and (min-aspect-ratio: 3/2) {
    .sample-name, .example::after { display: none; }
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
  @media (max-width: 364px) {
    /* Keep room for translated document and save labels on narrow phones. */
    .open .brief { display: none; }
    .open { min-width: 44px; justify-content: center; padding-inline: 6px; }
    .filename { padding-inline: 0; }
  }
  @container layout (max-width: 18rem) {
    .top { grid-template-columns: 1fr 1fr; row-gap: 0; }
    .open .icon, .brand { display: none; }
    .open .brief { display: inline; }
    .document { grid-column: 1 / -1; grid-row: 2; }
    .name { max-width: 60vw; }
  }
</style>

<script lang="ts">
  import type { Snippet } from 'svelte'
  import { onMount } from 'svelte'
  import { localeName } from 'whisper-i18n'
  import icons from '../lib/icons.svg?no-inline'
  import { T } from '../lib/copy.ts'
  import { browserLocale, currentLocale, languageChoice, languageLabel, locales, pickLanguage, t } from '../lib/i18n.ts'
  import Dialog from './Dialog.svelte'

  let { name, filename, sample, detailsEnabled, inspectorOpen, onpick, onexample, ondetails, oninspector, children }: {
    name: string
    filename: string
    sample: string | null
    detailsEnabled: boolean
    inspectorOpen: boolean | null
    onpick: () => void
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
  const languageName = $derived(localeName(currentLocale()))
  let automatic = $state(browserLocale())
  let languageFailed = $state(false)
  let help = $state(false)
  let dark = $state(document.documentElement.dataset.theme === 'dark')
  const themeLabel = $derived(dark ? t('light') : t('dark'))
  let options: HTMLDivElement
  let more: HTMLDivElement
  let moreButton: HTMLButtonElement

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
  async function switchLanguage(select: HTMLSelectElement) {
    languageFailed = false
    if (await pickLanguage(select.value) === false) {
      select.value = languageChoice()
      languageFailed = true
    }
  }
  function browserChanged() {
    automatic = browserLocale()
    if (!languageChoice()) void pickLanguage('')
  }
  function showGuide() {
    if (more.matches(':popover-open')) {
      more.hidePopover()
      moreButton.focus()
    }
    help = true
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
    <button class={['open', { primary: !!sample || !name }]} title={t('openImage')} aria-label={t('openImage')} onclick={onpick}>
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
    <button class="icon-btn more-btn" bind:this={moreButton} popovertarget="more-menu" aria-label={t('more')} title={t('more')}>
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#ellipsis" /></svg>
    </button>
    {#if inspectorOpen !== null}
      {@const label = inspectorOpen ? t('hideSettings') : t('showSettings')}
      <!-- The label and icon carry the state, so the button never shows a pressed look. -->
      <button class="icon-btn" aria-label={label} title={label} aria-controls="inspector"
        onclick={(e) => { e.currentTarget.focus({ preventScroll: true }); oninspector() }}>
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#{inspectorOpen ? 'panel-right-close' : 'panel-right-open'}" /></svg>
      </button>
    {/if}
    {@render children()}
  </div>
</header>

<div id="image-options" class="menu" popover="auto" bind:this={options}>
  {#if name}<p class="current num">{name}</p>{/if}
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

<div id="more-menu" class="menu more" popover="auto" bind:this={more}>
  <!-- Phones move Details here to leave the image name room in the header. -->
  <button class="item details" disabled={!detailsEnabled} onclick={() => { more.hidePopover(); ondetails() }}>
    <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#info" /></svg>
    <span class="label">{t('details')}</span>
  </button>
  <button class="item" onclick={showGuide}>
    <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#circle-help" /></svg>
    <span class="label">{t('help')}</span>
  </button>
  <hr />
  <label class="item language">
    <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#globe" /></svg>
    <span class="label">{t('language')}</span>
    <span class="value">{languageName}</span>
    <svg class="icon chevron" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#chevron-down" /></svg>
    <select aria-label={t('language')} value={languageChoice()} onchange={e => switchLanguage(e.currentTarget)}
      onblur={() => (languageFailed = false)}>
      <option value="">{t('automatic')} · {localeName(automatic)}</option>
      {#each locales as id (id)}
        <option value={id} lang={id}>{languageLabel(id)}</option>
      {/each}
    </select>
  </label>
  {#if languageFailed}<p role="alert" class="language-error">{t('languageFailed')}</p>{/if}
  <button class="item" onclick={switchTheme}>
    <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#{dark ? 'sun' : 'moon'}" /></svg>
    <span class="label">{themeLabel}</span>
  </button>
</div>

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
  .end { justify-content: flex-end; gap: 16px; }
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
  .open.primary { background: var(--gl-color-primary); color: var(--gl-color-on-primary); }
  .document { min-width: 0; }
  .filename { min-width: 0; gap: 7px; }
  .example { color: var(--gl-color-text-muted); font-weight: 450; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .example::after { content: '/'; margin-left: 7px; opacity: .55; }
  .name { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; max-width: 25vw; }
  .chevron { width: 15px; height: 15px; color: var(--gl-color-text-muted); }
  .info { width: 34px; }
  .brief, .item.details { display: none; }
  .more-btn { anchor-name: --more-button; }
  /* The menu and the language picker share one spot: right-aligned under the button, kept on screen. */
  .more { --more-w: min(280px, 100vw - 24px); --more-right: clamp(12px, anchor(--more-button right, 12px), 100vw - var(--more-w) - 12px); }
  .more { inset: calc(var(--head-h) - 3px) var(--more-right) auto auto; width: var(--more-w); padding: 6px; }
  .item {
    display: flex; align-items: center; gap: 12px; width: 100%; min-height: 40px; padding: 4px 10px;
    border: 0; border-radius: 8px; background: transparent; color: inherit; cursor: pointer;
    font: 500 .875rem/1.3 var(--gl-font-family); text-align: start; transition: background-color .15s;
  }
  .item .icon { width: 18px; height: 18px; color: var(--gl-color-text-muted); }
  .item:focus-visible { outline: 2px solid var(--ring); outline-offset: -2px; }
  .label { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .value { color: var(--gl-color-text-muted); font-weight: 450; text-align: end; }
  .item .chevron { width: 15px; height: 15px; margin-inline-start: -6px; }
  .more hr { border: 0; border-top: 1px solid var(--gl-border-subtle); margin: 5px 8px; }
  .language-error { padding: 2px 10px 8px; font-size: .8125rem; color: var(--gl-color-text-muted); }
  .language { position: relative; }
  .language select { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; font-size: 16px; }
  .language:has(:focus-visible) { outline: 2px solid var(--ring); outline-offset: -2px; }
  .language:has(select:open) { background: var(--accent-bg); color: var(--ring); }
  .language:has(select:open) :is(.icon, .value) { color: inherit; }
  .language option { color: var(--gl-color-text); background: var(--floating); }
  /* Keep native keyboard navigation, typeahead and the system picker on older browsers. */
  @supports (appearance: base-select) and selector(::picker(select)) {
    .language select, .language select::picker(select) { appearance: base-select; }
    .language select {
      opacity: 1; border: 0; padding: 0; outline: none; background: transparent;
      color: transparent; font-size: 0; min-inline-size: 0;
    }
    .language select::picker-icon { display: none; }
    .language select::picker(select) {
      position: fixed; position-area: none; position-try-fallbacks: none;
      inset: calc(var(--head-h) - 3px) 12px auto auto;
      right: var(--more-right); margin: 0; padding: 7px;
      width: var(--more-w); max-height: calc(100dvh - var(--head-h) - 14px);
      overflow: auto; overscroll-behavior: contain; scroll-padding: 7px;
      background: var(--floating); color: var(--gl-color-text); box-shadow: var(--menu-shadow);
      border: 1px solid var(--gl-border-medium); border-radius: 14px;
      font: 400 .875rem/1.35 var(--gl-font-family);
    }
    .language option {
      display: flex; align-items: center; gap: 10px; padding: 8px 12px; min-height: 38px;
      white-space: normal; overflow-wrap: anywhere; cursor: pointer; border-radius: 8px;
      font: inherit; background: transparent;
    }
    .language option::checkmark { order: 1; margin-inline-start: auto; font-weight: 700; }
    @media (hover: hover) { .language option:hover { background: var(--hover); } }
    .language option:checked { background: var(--accent-bg); color: var(--ring); font-weight: 600; }
    .language option:focus-visible { outline: 2px solid var(--ring); outline-offset: -2px; }
    .language option:first-child { margin-bottom: 6px; }
    @media (any-pointer: coarse) { .language option { min-height: 44px; } }
  }
  .current { font-size: .8125rem; color: var(--gl-color-text-muted); padding: 4px 8px 12px; overflow-wrap: anywhere; }
  #image-options { inset-inline: 0; margin-inline: auto; width: min(288px, 100vw - 24px); }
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
  @media (hover: hover) {
    .open:hover, .filename:hover, .samples button:hover, .item:not(:disabled):hover { background: var(--hover); }
    .open.primary:hover { background: var(--primary-hover); }
  }
  @media (any-pointer: coarse) {
    .open, .filename, .item { min-height: 44px; }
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
    .item.details { display: flex; }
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

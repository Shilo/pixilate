<script lang="ts">
  import { tick } from 'svelte'
  import icons from '../lib/icons.svg?no-inline'
  import { t } from '../lib/i18n.ts'
  import type { Action, MenuItem } from '../lib/menu.ts'

  // A popover menu that behaves like a native one. Arrow keys, Home, End and typing a letter move between rows;
  // Escape or the left arrow steps back. A submenu flies out beside the menu for a mouse when there is room, and
  // otherwise (touch, keyboard without room, narrow screens) takes the menu's place under a Back row.
  // The popover is placed by its owner through the id. One level of submenu.
  let { id, label, items }: { id: string; label: string; items: MenuItem[] } = $props()

  type Level = 'root' | 'child'
  const HOVER_DELAY = 200
  const CHILD_WIDTH = 300 // the widest flyout, to check for room beside the menu
  let host: HTMLDivElement
  let root = $state<HTMLDivElement>()
  let child = $state<HTMLDivElement>()
  // Open submenus are kept by position, so their rows follow `items` when it changes while open.
  let drill = $state<number | null>(null)
  let fly = $state.raw<{ index: number; row: HTMLElement; side: 'left' | 'right' } | null>(null)
  const submenu = (index: number | undefined) => {
    const item = index === undefined ? undefined : items[index]
    return item && item !== 'sep' && 'items' in item ? item : null
  }
  const drilled = $derived(submenu(drill ?? undefined))
  const flown = $derived(submenu(fly?.index))
  let pending: ReturnType<typeof setTimeout> | undefined
  const mouse = () => matchMedia('(hover: hover) and (pointer: fine)').matches

  const rows = (panel?: HTMLElement) =>
    panel ? [...panel.querySelectorAll<HTMLElement>('[role^="menuitem"]')].filter(row => row.getClientRects().length) : []
  function focusIn(panel?: HTMLElement) {
    const list = rows(panel)
    ;(list.find(row => row.getAttribute('aria-checked') === 'true') ?? list.find(row => !row.classList.contains('back')))?.focus()
  }

  function close() {
    clearTimeout(pending)
    host.hidePopover()
  }
  async function toggled(e: ToggleEvent) {
    clearTimeout(pending)
    drill = null
    fly = null
    if (e.newState !== 'open') return
    await tick()
    focusIn(root)
  }
  function choose(item: Action) {
    if (item.disabled) return
    close()
    void item.run()
  }

  function room(): 'left' | 'right' | null {
    const box = host.getBoundingClientRect()
    if (box.left - 8 >= CHILD_WIDTH) return 'left'
    if (innerWidth - box.right - 8 >= CHILD_WIDTH) return 'right'
    return null
  }
  // A hover only ever shows the flyout; replacing the menu takes a click, a tap or a key.
  async function open(index: number, row: HTMLElement, focus: boolean, touch = false, hovered = false) {
    clearTimeout(pending)
    if (fly?.index === index) {
      if (focus) focusIn(child)
      return
    }
    const side = !touch && mouse() ? room() : null
    if (side) {
      fly = { index, row, side }
      await tick()
      place(row)
      if (focus) focusIn(child)
    } else if (!hovered) {
      fly = null
      drill = index
      await tick()
      focusIn(root)
    }
  }
  // Line the flyout up with its row, inside the window.
  function place(row: HTMLElement) {
    if (!child) return
    const top = host.getBoundingClientRect().top
    child.style.maxHeight = `${innerHeight - 16}px`
    const wanted = row.getBoundingClientRect().top - 7
    child.style.top = `${Math.max(8, Math.min(wanted, innerHeight - 8 - child.offsetHeight)) - top}px`
  }
  // Closing a flyout that holds the focus hands it back to its row.
  function shut(restore = !!child?.contains(document.activeElement)) {
    clearTimeout(pending)
    const row = fly?.row
    fly = null
    if (restore) row?.focus()
  }
  async function back() {
    const index = drill
    drill = null
    await tick()
    root?.querySelector<HTMLElement>(`[data-index="${index}"]`)?.focus()
  }

  function hover(e: PointerEvent, item: MenuItem, index: number, level: Level) {
    clearTimeout(pending)
    if (e.pointerType !== 'mouse' || level === 'child' || drill || !mouse()) return
    const row = e.currentTarget as HTMLElement
    if (typeof item !== 'string' && 'items' in item) pending = setTimeout(() => open(index, row, false, false, true), HOVER_DELAY)
    else if (fly) pending = setTimeout(() => shut(), HOVER_DELAY)
  }

  function keydown(e: KeyboardEvent, level: Level) {
    clearTimeout(pending)
    const list = rows(level === 'child' ? child : root)
    const index = list.indexOf(e.target as HTMLElement)
    let next: HTMLElement | undefined
    switch (e.key) {
      case 'ArrowDown': next = list[(index + 1) % list.length]; break
      case 'ArrowUp': next = list[(index - 1 + list.length) % list.length]; break
      case 'Home': next = list[0]; break
      case 'End': next = list.at(-1); break
      case 'ArrowRight':
        if (list[index]?.hasAttribute('aria-haspopup')) list[index].click()
        break
      case 'ArrowLeft':
      case 'Escape':
        if (level === 'child') shut(true)
        else if (fly) shut()
        else if (drill !== null) void back()
        else if (e.key === 'Escape') return // the popover closes itself
        break
      case 'Tab':
        close()
        return
      default: {
        if (e.key.length !== 1 || e.key === ' ' || e.altKey || e.ctrlKey || e.metaKey) return
        const key = e.key.toLocaleLowerCase()
        next = [...list.slice(index + 1), ...list.slice(0, index + 1)]
          .find(row => row.querySelector('.label')?.textContent?.toLocaleLowerCase().startsWith(key))
      }
    }
    e.preventDefault()
    e.stopPropagation()
    if (!next) return
    if (level === 'root' && fly) shut()
    next.focus()
  }
</script>

{#snippet content(item: Exclude<MenuItem, 'sep'>)}
  {#if item.icon}<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#{item.icon}" /></svg>{/if}
  <span class="label" lang={item.lang}>{item.label}</span>
  {#if item.value}<span class="value">{item.value}</span>{/if}
{/snippet}

{#snippet list(entries: MenuItem[], level: Level)}
  {#each entries as item, i (i)}
    {#if item === 'sep'}
      <hr />
    {:else if 'href' in item}
      <a class={['item', item.class]} role="menuitem" tabindex="-1" href={item.href} target="_blank" rel="noreferrer"
        onclick={() => setTimeout(close)} onpointerenter={e => hover(e, item, i, level)} onpointerleave={() => clearTimeout(pending)}>
        {@render content(item)}
        <svg class="icon end" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#external-link" /></svg>
      </a>
    {:else if 'items' in item}
      <button class={['item', item.class]} role="menuitem" tabindex="-1" aria-haspopup="menu" aria-expanded={level === 'root' && fly?.index === i}
        data-index={i} onclick={e => open(i, e.currentTarget, true, 'pointerType' in e && e.pointerType === 'touch')}
        onpointerenter={e => hover(e, item, i, level)} onpointerleave={() => clearTimeout(pending)}>
        {@render content(item)}
        <svg class="icon end" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#chevron-right" /></svg>
      </button>
    {:else}
      <button class={['item', item.class]} role={item.checked === undefined ? 'menuitem' : 'menuitemradio'} tabindex="-1"
        aria-checked={item.checked} aria-disabled={item.disabled || undefined}
        onclick={() => choose(item)} onpointerenter={e => hover(e, item, i, level)} onpointerleave={() => clearTimeout(pending)}>
        {@render content(item)}
        {#if item.checked !== undefined}<svg class="icon end check" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#check" /></svg>{/if}
      </button>
    {/if}
  {/each}
{/snippet}

<svelte:window onresize={() => { if (fly) shut() }} />

<div {id} class="host" popover="auto" bind:this={host} ontoggle={toggled}>
  <div class="panel" role="menu" tabindex="-1" aria-label={drilled?.label ?? label} bind:this={root} onkeydown={e => keydown(e, 'root')}>
    {#if drilled}
      <button class="item back" role="menuitem" tabindex="-1" onclick={back}>
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#chevron-left" /></svg>
        <span class="label">{t('back')}</span>
      </button>
      <hr />
      {@render list(drilled.items, 'root')}
    {:else}
      {@render list(items, 'root')}
    {/if}
  </div>
  {#if fly && flown}
    <div class={['panel', 'child', fly.side]} role="menu" tabindex="-1" aria-label={flown.label} bind:this={child}
      onkeydown={e => keydown(e, 'child')}>
      {@render list(flown.items, 'child')}
    </div>
  {/if}
</div>

<style>
  .host { margin: 0; padding: 0; border: 0; background: transparent; overflow: visible; color: var(--gl-color-text); }
  .host:popover-open { animation: unfold 160ms cubic-bezier(.16,1,.3,1); }
  .panel {
    padding: 6px; max-height: calc(100dvh - var(--head-h) - 14px); overflow: auto; overscroll-behavior: contain;
    background: var(--floating); border: 1px solid var(--gl-border-medium); border-radius: 14px; box-shadow: var(--menu-shadow);
  }
  .panel:focus { outline: none; }
  .child { position: absolute; width: max-content; min-width: 220px; max-width: 300px; }
  .child.left { right: calc(100% + 4px); }
  .child.right { left: calc(100% + 4px); }
  .item {
    display: flex; align-items: center; gap: 12px; width: 100%; min-height: 40px; padding: 4px 10px;
    border: 0; border-radius: 8px; background: transparent; color: inherit; cursor: pointer; text-decoration: none;
    font: 500 .875rem/1.3 var(--gl-font-family); text-align: start; transition: background-color .15s;
  }
  .item .icon { width: 18px; height: 18px; color: var(--gl-color-text-muted); }
  .item .end { width: 15px; height: 15px; }
  .item .check { color: var(--ring); }
  .item[aria-checked="false"] .check { visibility: hidden; }
  .item[aria-checked="true"] { font-weight: 600; }
  .item[aria-disabled="true"] { opacity: .5; cursor: not-allowed; }
  .item:focus-visible { outline: 2px solid var(--ring); outline-offset: -2px; }
  .item[aria-expanded="true"] { background: var(--hover); }
  .label { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .value { color: var(--gl-color-text-muted); font-weight: 450; text-align: end; }
  hr { border: 0; border-top: 1px solid var(--gl-border-subtle); margin: 5px 8px; }
  @media (hover: hover) { .item:not([aria-disabled="true"]):hover { background: var(--hover); } }
  @media (any-pointer: coarse) { .item { min-height: 44px; } }
</style>

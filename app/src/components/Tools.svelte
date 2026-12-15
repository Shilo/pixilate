<script lang="ts">
  import { t } from '../lib/i18n.ts'
  import type { Tools as ToolSettings, Report, Size } from '../lib/types.ts'
  interface Props { tools: ToolSettings; size: Size; hasAlpha: boolean; report?: Report | null; bgKept?: string | null; onchange: (tools: ToolSettings) => void }
// Explicit, composable stages, all off by default (spec §8.3): background, trim (basis 'cells'), colours.
  // iOS layout: label and help on the left, the switch on the right.
  import { dims } from '../lib/copy.ts'
  import icons from '../lib/icons.svg?no-inline'

  let { tools, size, hasAlpha, report = null, bgKept = null, onchange }: Props = $props()
  const canTrim = $derived(hasAlpha || tools.background)
  const set = (k: keyof ToolSettings, v: ToolSettings[keyof ToolSettings]) => {
    const next = { ...tools, [k]: v }
    if (k === 'background' && !v && !hasAlpha) next.trim = false // cropping needs transparent edges
    onchange(next)
  }
  const box = $derived(tools.trim ? report?.trim?.box : null)
  const uncut = $derived(!!box && !box[0] && !box[1] && box[2] === report!.input.width && box[3] === report!.input.height)
</script>

{#snippet toggle(key: "background" | "trim", label: string, help: string, disabled: boolean, why: string | null)}
  <label class="glass-toggle row-toggle" class:off={disabled} title={help}>
    <span class="txt">
      <span class="glass-toggle__label">{label}</span>
      <span class="sr-only" id="{key}-help">{help}</span>
    </span>
    <input class="glass-toggle__input" type="checkbox" role="switch" aria-label={label} checked={tools[key]} {disabled} aria-describedby="{key}-help"
      onchange={(e) => set(key, e.currentTarget.checked)} />
    <span class="glass-toggle__track"><span class="glass-toggle__thumb"></span></span>
  </label>
  <!-- Why it did nothing. The icon has its own place beside the switch, so it never moves the panel. -->
  {#if why}
    <button class="icon-btn why" style:anchor-name="--{key}-why" popovertarget="{key}-why" aria-label={t('toolWhy', { name: label })} title={t('toolWhy', { name: label })}>
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#triangle-alert" /></svg>
    </button>
    <p class="menu why-text" id="{key}-why" popover="auto" style:position-anchor="--{key}-why">{why}</p>
  {/if}
{/snippet}

<div class="tools">
  <div class="item">
    {@render toggle('background', t('bgLabel'), t('bgHelp'), false, bgKept)}
  </div>

  <div class="item">
    {@render toggle('trim', t('trimLabel'), canTrim ? t('trimHelp') : t('trimNeeds'), !canTrim, uncut ? t('trimNone') : null)}
    {#if !uncut && box && size.whole && (size.whole.w !== size.w || size.whole.h !== size.h)}<p class="small muted num" id="crop-result">{dims(size.whole.w, size.whole.h)} → {dims(size.w, size.h)} px</p>{/if}
  </div>
</div>

<style>
  .tools { display: grid; gap: 4px; }
  .item { position: relative; display: flex; flex-direction: column; gap: 4px; }
  .row-toggle { position: relative; width: 100%; align-items: center; gap: 10px; min-height: 36px; }
  .row-toggle .txt { flex: 1; min-width: 0; margin-inline-end: 36px; }
  .row-toggle .glass-toggle__label { font-weight: 460; font-size: .875rem; }
  .row-toggle .glass-toggle__input { inset-inline-end: 0; top: 50%; margin: 0; transform: translateY(-50%); }
  .row-toggle .glass-toggle__track { margin-top: 0; }
  .glass-toggle.off { cursor: not-allowed; }
  .glass-toggle.off .glass-toggle__track { opacity: .55; }
  .glass-toggle.off .txt .glass-toggle__label { color: var(--gl-color-text-muted); }
  .why { position: absolute; top: 0; inset-inline-end: 42px; width: 36px; height: 36px; color: var(--gl-color-warning-on-surface); }
  .why .icon { width: 18px; height: 18px; }
  .why-text {
    inset: auto 12px 12px auto; padding: 12px 14px; width: max-content; max-width: min(280px, 100vw - 24px); font-size: .875rem; line-height: 1.45;
  }
  @supports (position-area: top) {
    .why-text { inset: auto; margin: 6px; position-area: top span-left; position-try-fallbacks: flip-block, top, bottom; }
  }
  .glass-toggle:has(input:focus-visible) .glass-toggle__track { outline: 2px solid var(--ring); outline-offset: 2px; }
  @media (any-pointer: coarse) { .row-toggle, .why { min-height: 44px; } }
</style>

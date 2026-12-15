<script lang="ts">
  import { t } from '../lib/i18n.ts'
  import type { Tools as ToolSettings, Report, Size } from '../lib/types.ts'
  interface Props { tools: ToolSettings; size: Size; hasAlpha: boolean; report?: Report | null; bgKept?: string | null; onchange: (tools: ToolSettings) => void }
// Explicit, composable stages, all off by default (spec §8.3): background, trim (basis 'cells'), colours.
  // iOS layout: label and help on the left, the switch on the right.
  import { dims } from '../lib/copy.ts'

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

{#snippet toggle(key: "background" | "trim", label: string, help: string, disabled: boolean)}
  <label class="glass-toggle row-toggle" class:off={disabled} title={help}>
    <span class="txt">
      <span class="glass-toggle__label">{label}</span>
      <span class="sr-only" id="{key}-help">{help}</span>
      {#if disabled}<span class="requirement small muted" aria-hidden="true">{help}</span>{/if}
    </span>
    <input class="glass-toggle__input" type="checkbox" role="switch" aria-label={label} checked={tools[key]} {disabled} aria-describedby="{key}-help"
      onchange={(e) => set(key, e.currentTarget.checked)} />
    <span class="glass-toggle__track"><span class="glass-toggle__thumb"></span></span>
  </label>
{/snippet}

<div class="tools">
  <div class="item">
    {@render toggle('background', t('bgLabel'), t('bgHelp'), false)}
    {#if bgKept}<p class="small warn">{bgKept}</p>{/if}
  </div>

  <div class="item">
    {@render toggle('trim', t('trimLabel'), canTrim ? t('trimHelp') : t('trimNeeds'), !canTrim)}
    {#if uncut}<p class="small muted">{t('trimNone')}</p>
    {:else if box && size.whole && (size.whole.w !== size.w || size.whole.h !== size.h)}<p class="small muted num" id="crop-result">{dims(size.whole.w, size.whole.h)} → {dims(size.w, size.h)} px</p>{/if}
  </div>
</div>

<style>
  .tools { display: grid; gap: 4px; }
  .item { display: flex; flex-direction: column; gap: 4px; }
  .row-toggle { position: relative; width: 100%; align-items: center; gap: 10px; min-height: 36px; }
  .requirement { display: block; margin-top: 3px; }
  .row-toggle .txt { flex: 1; min-width: 0; }
  .row-toggle .glass-toggle__label { font-weight: 460; font-size: .875rem; }
  .row-toggle .glass-toggle__input { inset-inline-end: 0; top: 50%; margin: 0; transform: translateY(-50%); }
  .row-toggle .glass-toggle__track { margin-top: 0; }
  .glass-toggle.off { cursor: not-allowed; }
  .glass-toggle.off .glass-toggle__track { opacity: .55; }
  .glass-toggle.off .txt .glass-toggle__label { color: var(--gl-color-text-muted); }
  .warn { color: var(--gl-color-warning-on-surface); }
  .glass-toggle:has(input:focus-visible) .glass-toggle__track { outline: 2px solid var(--ring); outline-offset: 2px; }
  @media (any-pointer: coarse) { .row-toggle { min-height: 44px; } }
</style>

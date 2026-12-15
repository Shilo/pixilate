<script lang="ts">
  import { detail, preview } from '../lib/stylePreview.ts'
  import icons from '../lib/icons.svg?no-inline'
  import { t } from '../lib/i18n.ts'
  import type { Candidate, ResultReply } from '../lib/types.ts'
  interface Props { hasGrid: boolean; onsize: () => void; result: ResultReply; source: Candidate; shown: string | null; onchoose: (id: string) => void }
  import { PLAIN_STYLES, STYLE_ORDER, styleDesc, styleLabel, styleName } from '../lib/copy.ts'

  let { hasGrid, onsize, result, source, shown, onchoose }: Props = $props()

  const waiting = $derived(result.candidates.length === 1 && result.candidates[0].id === 'original')
  const area = $derived(detail(result.candidates, source))
  const description = $derived(styleDesc(shown, result.candidates.find(c => c.id === shown)?.report.route, hasGrid))
  const descriptions = $derived([...STYLE_ORDER.map(id => styleDesc(id)), styleDesc('grid', 'raster', hasGrid)])
  const own = STYLE_ORDER.slice(0, -PLAIN_STYLES.length)
  function thumb(c: Candidate) {
    return (node: HTMLCanvasElement) => {
      const { data, edge } = preview(c, source, area)
      node.width = node.height = edge
      node.getContext('2d')!.putImageData(new ImageData(data, edge, edge), 0, 0)
    }
  }
</script>

<fieldset class="styles">
  <legend class="sr-only">{t('style')}</legend>
  {#each waiting ? [['original']] : [own, PLAIN_STYLES] as group, g (g)}
    <div class={['opts', { waiting, plain: !waiting && g === 1 }]}>
      {#each group as sid (sid)}
        {@const c = result.candidates.find(item => item.id === sid)}
        {@const best = sid === result.recommended}
        <label class:on={sid === shown} class:off={!c}>
          <input
            type="radio" name="style" class="sr-only" value={sid} checked={sid === shown} disabled={!c}
            aria-label={styleName(sid, c?.report.route ?? null, best, hasGrid)}
            onclick={() => onchoose(sid)}
            onchange={() => { if (shown !== sid) onchoose(sid) }}
          />
          <span class="swatch">
            {#if c}
              <canvas class="thumb" {@attach thumb(c)} aria-hidden="true"></canvas>
            {/if}
            {#if sid === shown}<svg viewBox="-5 -5 34 34" class="selected" aria-hidden="true"><use href="{icons}#check" width="24" height="24" /></svg>{/if}
            {#if best}
              <svg viewBox="-6 -6 36 36" class="best" aria-hidden="true"><use href="{icons}#star" width="24" height="24" /></svg>
            {/if}
          </span>
          <span class="name">{styleLabel(sid)}</span>
        </label>
      {/each}
      {#if waiting}
        <button class="text-action" onclick={onsize}>{t('chooseSize')}<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#chevron-right" /></svg></button>
      {/if}
    </div>
  {/each}
</fieldset>
<!-- Every description shares one grid cell, so the longest sets the height and switching styles never moves the page. -->
<div class="descriptions stack">
  {#each descriptions as text (text)}<p class:on={text === description}>{text}</p>{/each}
</div>

<style>
  fieldset { border: 0; margin: 0; padding: 0; min-width: 0; }
  /* Two rows at every width and in every language: Pixilate's styles, then the plain resizes, smaller, below a line. */
  .opts { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
  .plain { grid-template-columns: repeat(2, minmax(0, 1fr)); margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--gl-border-subtle); }
  .plain label { flex-direction: row; gap: 10px; min-height: 44px; }
  .plain .swatch { flex: none; width: 44px; height: 44px; }
  .plain .name { text-align: start; }
  .off { opacity: .48; cursor: default; }
  .name { text-align: center; line-height: 1.25; hyphens: auto; overflow-wrap: anywhere; }
  label { position: relative; display: flex; flex-direction: column; align-items: center; gap: 7px; cursor: pointer; -webkit-tap-highlight-color: transparent; }
  .swatch { display: block; position: relative; width: 100%; height: 64px; background: var(--seg-track); border-radius: 7px; }
  .thumb { display: block; width: 100%; height: 100%; object-fit: contain; image-rendering: pixelated; border-radius: inherit; }
  .name { font-size: .8125rem; color: var(--gl-color-text-muted); font-weight: 560; }
  .opts.waiting { display: flex; align-items: center; justify-content: space-between; }
  .opts.waiting label { flex: 1; width: auto; flex-direction: row; gap: 12px; min-height: 44px; }
  .waiting .swatch { flex: none; width: 44px; height: 44px; }
  .waiting button { min-height: 44px; max-width: 52%; }
  .on .swatch { outline: 2px solid var(--ring); outline-offset: 2px; }
  .on .name { color: var(--ring); }
  .best {
    position: absolute; top: 2px; left: 2px; width: 16px; height: 18px; border-radius: 50%;
    background: var(--seg-track); color: var(--ring); fill: currentColor; stroke: currentColor; stroke-width: 2; stroke-linejoin: round;
  }
  .selected {
    position: absolute; bottom: 4px; right: 4px; width: 17px; height: 17px; border-radius: 50%;
    background: var(--gl-color-primary); stroke: var(--gl-color-on-primary); stroke-width: 3.5; fill: none; stroke-linecap: round; stroke-linejoin: round;
  }
  label:has(input:focus-visible) { outline: 2px solid var(--ring); outline-offset: 5px; border-radius: 7px; }
  @media (hover: hover) { label:not(.on):hover .swatch { outline: 2px solid var(--gl-border-medium); outline-offset: 2px; } }
  .descriptions { font-size: .8125rem; line-height: 1.5; color: var(--gl-color-text-muted); }
  .descriptions p { margin: 0; }
  @media (max-height: 800px) { .opts:not(.plain, .waiting) .swatch { height: 52px; } }
  @media (forced-colors: active) { .on .swatch { outline: 3px solid Highlight; } }
</style>

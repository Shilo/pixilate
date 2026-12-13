<script lang="ts">
  import icons from '../lib/icons.svg?no-inline'
  import { t } from '../lib/i18n.ts'
  import type { Candidate, ResultReply } from '../lib/types.ts'
  interface Props { source: string; result: ResultReply; shown: string | null; onchoose: (id: string) => void }
  import { STYLE_ORDER, styleLabel, styleName } from '../lib/copy.ts'

  let { source, result, shown, onchoose }: Props = $props()

  // Draw from the same RGBA buffer as the main canvas, including transparent margins.
  function thumb(c: Candidate) {
    return (node: HTMLCanvasElement) => {
      node.width = c.width
      node.height = c.height
      node.getContext('2d')!.putImageData(new ImageData(c.rgba as Uint8ClampedArray<ArrayBuffer>, c.width, c.height), 0, 0)
    }
  }
</script>

<fieldset class="styles">
  <legend class="sr-only">{t('style')}</legend>
  <div class="opts">
    {#each STYLE_ORDER as sid (sid)}
      {@const c = result.candidates.find(item => item.id === sid)}
      {@const best = sid === result.recommended}
      <label class:on={sid === shown} class:direct={sid === 'original' || sid === 'nearest'} class:off={!c}>
        <input
          type="radio" name="style" class="sr-only" value={sid} checked={sid === shown} disabled={!c}
          aria-label={styleName(sid, c?.report.route ?? null, best)}
          onclick={() => onchoose(sid)}
          onchange={() => { if (shown !== sid) onchoose(sid) }}
        />
        <span class="swatch">
          {#if c && sid === 'original'}
            <img class="thumb" class:opaque={!c.report.output.transparent} src={source} alt="" draggable="false" />
          {:else if c}
            <canvas class="thumb" class:opaque={!c.report.output.transparent} {@attach thumb(c)} aria-hidden="true"></canvas>
          {/if}
          {#if sid === shown}<svg viewBox="-5 -5 34 34" class="selected" aria-hidden="true"><use href="{icons}#check" width="24" height="24" /></svg>{/if}
          {#if best && sid !== shown}
            <svg viewBox="-6 -6 36 36" class="best" aria-hidden="true"><title>{t('recommended')}</title><use href="{icons}#star" width="24" height="24" /></svg>
          {/if}
        </span>
        <span class="name">{styleLabel(sid)}</span>
      </label>
    {/each}
  </div>
</fieldset>

<style>
  fieldset { border: 0; margin: 0; padding: 0; min-width: 0; }
  .opts { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 12px 10px; }
  label { grid-column: span 2; }
  label.direct { grid-column: span 3; flex-direction: row; min-height: 44px; }
  .direct .swatch { flex: none; width: 42px; height: 38px; }
  .off { opacity: .48; cursor: default; }
  .name { overflow-wrap: anywhere; line-height: 1.25; }
  @container (max-width: 15rem) {
    label.direct { flex-direction: column; }
    .name { text-align: center; }
  }
  label { position: relative; display: flex; flex-direction: column; align-items: center; gap: 7px; cursor: pointer; -webkit-tap-highlight-color: transparent; }
  .swatch { display: block; position: relative; width: 100%; height: 62px; background: var(--seg-track); border-radius: 7px; }
  .thumb { display: block; width: 100%; height: 100%; object-fit: contain; image-rendering: pixelated; padding: 4px; border-radius: inherit; }
  .opaque { object-fit: cover; padding: 0; }
  .name { font-size: .8125rem; color: var(--gl-color-text-muted); font-weight: 520; }
  .on .swatch { outline: 2px solid var(--ring); outline-offset: 2px; }
  .on .name { color: var(--ring); font-weight: 620; }
  .best {
    position: absolute; bottom: 4px; right: 4px; width: 18px; height: 18px; border-radius: 50%;
    background: var(--seg-track); color: var(--ring); fill: currentColor; stroke: currentColor; stroke-width: 2; stroke-linejoin: round;
  }
  .selected {
    position: absolute; bottom: 4px; right: 4px; width: 17px; height: 17px; border-radius: 50%;
    background: var(--gl-color-primary); stroke: var(--gl-color-on-primary); stroke-width: 3.5; fill: none; stroke-linecap: round; stroke-linejoin: round;
  }
  label:has(input:focus-visible) { outline: 2px solid var(--ring); outline-offset: 5px; border-radius: 7px; }
  @media (hover: hover) { label:not(.on):hover .swatch { outline: 2px solid var(--gl-border-medium); outline-offset: 2px; } }
  @media (max-height: 800px) { .swatch { height: 50px; } }
  @media (forced-colors: active) { .on .swatch { outline: 3px solid Highlight; } }
</style>

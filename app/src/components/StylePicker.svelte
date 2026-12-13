<script lang="ts">
  import { t } from '../lib/i18n.ts'
  import type { Candidate, ResultReply } from '../lib/types.ts'
  interface Props { result: ResultReply; shown: string | null; onchoose: (id: string) => void }
  import { STYLE_ORDER, styleLabel, styleName } from '../lib/copy.ts'
  import { styleIdOf } from '../lib/opts.ts'

  let { result, shown, onchoose }: Props = $props()
  const list = $derived(STYLE_ORDER.map((id) => result.candidates.find((c) => c.id === id)).filter((c): c is Candidate => !!c))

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
  <div class="opts" class:four={list.length === 4}>
    {#each list as c (c.id)}
      {@const best = c.id === result.recommended}
      {@const sid = styleIdOf(c, result)}
      <label class:on={c.id === shown}>
        <input
          type="radio" name="style" class="sr-only" value={c.id} checked={c.id === shown}
          aria-label={styleName(sid, c.report.route, best)}
          onchange={() => onchoose(c.id)}
        />
        <span class="swatch">
          <canvas class="thumb" class:opaque={!c.report.output.transparent} {@attach thumb(c)} aria-hidden="true"></canvas>
          {#if c.id === shown}<svg viewBox="0 0 16 16" class="selected" aria-hidden="true"><path d="m4 8 3 3 5-6"/></svg>{/if}
          {#if best && c.id !== shown}
            <span class="best" aria-hidden="true" title={t('recommended')}>★</span>
          {/if}
        </span>
        <span class="name">{styleLabel(sid)}</span>
      </label>
    {/each}
  </div>
</fieldset>

<style>
  fieldset { border: 0; margin: 0; padding: 0; min-width: 0; }
  .opts { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(4.4rem, 100%), 1fr)); gap: 12px; }
  .opts.four { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
  .name { text-align: center; overflow-wrap: anywhere; line-height: 1.25; }
  @container (max-width: 17rem) {
    .opts.four { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  label { position: relative; display: flex; flex-direction: column; align-items: center; gap: 7px; cursor: pointer; -webkit-tap-highlight-color: transparent; }
  .swatch { display: block; position: relative; width: 100%; height: 62px; background: var(--seg-track); border-radius: 7px; }
  .thumb { display: block; width: 100%; height: 100%; object-fit: contain; image-rendering: pixelated; padding: 4px; border-radius: inherit; }
  .opaque { object-fit: cover; padding: 0; }
  .name { font-size: .8125rem; color: var(--gl-color-text-muted); font-weight: 520; }
  .on .swatch { outline: 2px solid var(--ring); outline-offset: 2px; }
  .on .name { color: var(--ring); font-weight: 620; }
  .best {
    position: absolute; bottom: 4px; right: 4px; width: 18px; height: 18px; text-align: center;
    background: var(--seg-track); color: var(--ring); font-size: 13px; line-height: 18px; border-radius: 50%;
  }
  label:only-child { flex-direction: row; gap: 14px; }
  label:only-child .swatch { width: 68px; height: 46px; }
  .selected {
    position: absolute; bottom: 4px; right: 4px; width: 17px; height: 17px; border-radius: 50%;
    background: var(--gl-color-primary); stroke: var(--gl-color-on-primary); stroke-width: 1.8; fill: none; stroke-linecap: round;
  }
  label:has(input:focus-visible) { outline: 2px solid var(--ring); outline-offset: 5px; border-radius: 7px; }
  @media (hover: hover) { label:not(.on):hover .swatch { outline: 2px solid var(--gl-border-medium); outline-offset: 2px; } }
  @media (max-height: 800px) { .swatch { height: 50px; } }
  @media (forced-colors: active) { .on .swatch { outline: 3px solid Highlight; } }
</style>

<script lang="ts">
  import { t } from '../lib/i18n.ts'
  import type { Tools } from '../lib/types.ts'
  import { COLOURS } from '../lib/opts.ts'

  let { swatches, value, onchange }: {
    swatches: string[]; value: Tools['colors']; onchange: (limit: Tools['colors']) => void
  } = $props()

  // Sample the lightness range for this strip. Details keeps all the original swatches.
  function brightness(colour: string) {
    const rgb = parseInt(colour.slice(1), 16)
    return (rgb >> 16) * 299 + (rgb >> 8 & 255) * 587 + (rgb & 255) * 114
  }
  const palette = $derived.by(() => {
    const sorted = [...swatches].sort((a, b) => brightness(a) - brightness(b))
    if (sorted.length <= 16) return sorted
    return Array.from({ length: 16 }, (_, i) => sorted[Math.round(i * (sorted.length - 1) / 15)])
  })
</script>

<div class="glass-segmented colours" role="group" aria-label={t('colours')}>
  {#each COLOURS as c (c)}
    <button class="glass-segmented__item num" aria-pressed={value === c} onclick={() => onchange(c)}>{c === 'auto' ? t('auto') : c}</button>
  {/each}
</div>
{#if palette.length}
  <div class="swatches" aria-hidden="true">
    {#each palette as colour (colour)}<span style:background-color={colour} title={colour}></span>{/each}
  </div>
{/if}

<style>
  .swatches { display: flex; height: 20px; margin-top: 2px; overflow: hidden; border-radius: 5px; }
  .swatches span { flex: 1; forced-color-adjust: none; }
  .colours {
    display: grid; width: 100%; gap: 0;
    grid-template-columns: minmax(44px, 1.35fr) repeat(5, minmax(44px, 1fr));
  }
  .colours .glass-segmented__item { padding-inline: 2px; }
  /* Keep all six limits on one row or two equal rows in a narrow inspector. */
  @container (max-width: 318px) or (max-width: 19rem) {
    .colours { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  }
</style>

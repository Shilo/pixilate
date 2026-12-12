<script lang="ts">
  import { t } from '../lib/i18n.ts'
  import type { Info, Result } from '../lib/types.ts'
  interface Props { swatches: string[]; open: boolean; ready: boolean; toast: string; onclose: () => void; variant: string; info: Info | null; result: Result | null; shown: string | null; onrecipe: () => void; oncopyhash: (hash: string) => void }
// Plain report of the shown result (spec §8.7). Raw engine text appears only in the one Technical
  // disclosure at the end.
  import Dialog from './Dialog.svelte'
  import icons from '../lib/icons.svg?no-inline'
  import { T, dims, periodLabel, styleLabel, styleDesc, reason, warningSentences, bgLine, trimCaption, failedStyle, metaClaim, cleanLine, bestIs } from '../lib/copy.ts'
  import { styleIdOf } from '../lib/opts.ts'
  import { countColours } from '../lib/geometry.ts'

  let { swatches, open, ready, toast, onclose, variant, info, result, shown, onrecipe, oncopyhash }: Props = $props()

  const c = $derived(result?.candidates.find((x) => x.id === shown) ?? null)
  const r = $derived(c?.report ?? null)
  const g0 = $derived(info?.grid ?? null)
  const label = $derived(c ? styleLabel(styleIdOf(c, result)) : '')
  const best = $derived(!!c && c.id === result!.recommended)
  const bestCand = $derived(result?.candidates.find((x) => x.id === result.recommended) ?? null)
  const convGridDiffers = $derived(!!(r?.grid && g0 && (r.grid.native[0] !== g0.native[0] || r.grid.native[1] !== g0.native[1])))
  // decode warnings are listed once, under Image
  const notes = $derived(r ? warningSentences(r.warnings.filter((w) => !(info?.warnings ?? []).includes(w))) : [])
  const technical = $derived.by(() => {
    const out = []
    if (result) out.push(`${t('technicalRec')}: ${result.recommendation.rule}: ${result.recommendation.evidence}`)
    if (r || g0) out.push(t('technicalGrid') + ':', ...(r?.grid?.evidence ?? g0!.evidence))
    if (r?.warnings.length) out.push(t('technicalWarnings') + ':', ...r.warnings)
    if (r) out.push(t('technicalStages') + ': ' + JSON.stringify({ background: r.background, trim: r.trim, cleanup: r.cleanup }))
    for (const f of result?.failed ?? []) out.push(`${t('technicalFailed', { style: f.id })}: ${f.message}`)
    if (r) out.push(t('technicalOptions') + ': ' + JSON.stringify(r.recipe.options))
    return out.join('\n')
  })
</script>

<Dialog {open} {onclose} {variant} labelledby="details-title">
  <div class="head">
    <h2 class="glass-modal__title" id="details-title">{t('details')}</h2>
    <button class="icon-btn close" aria-label={t('close')} onclick={onclose}><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="{icons}#x" /></svg></button>
  </div>
  <div role="status" class="notice">{toast}</div>
  <div class="body">
    {#if c && r}
      <section>
        <h3>{t('dResult')}</h3>
        <dl>
          <dt>{t('style')}</dt><dd>{label}{best ? ` · ${t('best')}` : ''}</dd>
          <dt>{t('size')}</dt><dd class="num">{dims(c.width, c.height)}</dd>
          <dt>{t('coloursUsed')}</dt><dd class="num">{r.output.colors ?? countColours(c.rgba)}{r.output.colorsAllowed ? ` (${t('allowedLimit', { count: r.output.colorsAllowed })})` : ''}</dd>
          <dt>{t('seeThrough')}</dt><dd>{r.output.transparent ? t('yes') : t('no')}</dd>
        </dl>
        {#if swatches.length}
          <ul class="sw" aria-label={t('coloursUsed')}>
            {#each swatches as s (s)}<li style:background={s} aria-label={s} title={s}></li>{/each}
          </ul>
        {/if}
      </section>

      <section>
        <h3>{t('dWhy')}</h3>
        {#if best}
          <p>{reason(result!.recommendation, g0?.class)}</p>
        {:else}
          <p>{label}: {styleDesc(styleIdOf(c, result), r.route)}</p>
          {#if bestCand}<p class="muted">{bestIs(styleLabel(styleIdOf(bestCand, result)), reason(result!.recommendation, g0?.class))}</p>{/if}
        {/if}
      </section>
    {/if}

    {#if g0}
      <section>
        <h3>{t('dGrid')}</h3>
        <dl>
          <dt>{t('dGrid')}</dt><dd>{t(`gridClass_${g0.class}`)}</dd>
          {#if g0.confidence > 0}<dt>{t('confidence')}</dt><dd class="num">{Math.round(g0.confidence * 100)} %</dd>{/if}
          {#if g0.class !== 'none'}
            <dt>{t('blockSize')}</dt><dd class="num">{periodLabel(g0.period)} px</dd>
            <dt>{t('nativeSize')}</dt><dd class="num">{dims(g0.native[0], g0.native[1])}</dd>
          {/if}
          {#if g0.candidates?.filter((k) => k.sx > 1 && k.sx === k.sy).length! > 1}
            <dt>{t('alternatives')}</dt><dd class="num">{g0.candidates!.filter((k) => k.sx > 1 && k.sx === k.sy).slice(1, 5).map((k) => dims(k.countX, k.countY)).join(', ')}</dd>
          {/if}
          {#if convGridDiffers}<dt>{t('usedGrid')}</dt><dd class="num">{dims(r!.grid!.native[0], r!.grid!.native[1])}</dd>{/if}
        </dl>
      </section>
    {/if}

    {#if r}
      <section>
        <h3>{t('dNotes')}</h3>
        {#each notes as s (s)}<p>{s}</p>{:else}<p class="muted">{t('noNotes')}</p>{/each}
      </section>

      {#if r.background?.mode || r.trim?.enabled || c!.id === 'clean'}
        <section>
          <h3>{t('dTools')}</h3>
          {#if r.background?.mode}<p>{bgLine(r.background)}</p>{/if}
          {#if r.trim?.enabled}<p class="num">{trimCaption(r)}</p>{/if}
          {#if c!.id === 'clean'}<p>{cleanLine(r)}</p>{/if}
        </section>
      {/if}
    {/if}

    {#if info}
      <section>
        <h3>{t('dImage')}</h3>
        <dl>
          <dt>{t('size')}</dt><dd class="num">{dims(info.width, info.height)}</dd>
          <dt>{t('format')}</dt><dd>{info.format?.toUpperCase()}</dd>
          <dt>{t('decodeMode')}</dt><dd>{info.decode === 'js' ? t('exactMode') : t('compatMode')}</dd>
          <dt>{t('seeThrough')}</dt><dd>{info.hasAlpha ? t('yes') : t('no')}</dd>
        </dl>
        {#each warningSentences(info.warnings) as s (s)}<p>{s}</p>{/each}
        {#if info.generator?.confidence?.startsWith('declared')}<p>{metaClaim(info.generator.family)}</p>{/if}
      </section>
    {/if}

    {#if result && ((result.alias.clean && result.alias.clean !== 'clean') || result.failed.length)}
      <section>
        <h3>{t('dOther')}</h3>
        {#if result.alias.clean && result.alias.clean !== 'clean'}<p>{t('cleanNone')}</p>{/if}
        {#each result.failed as f (f.id)}<p>{failedStyle(f.id, f.code)}</p>{/each}
      </section>
    {/if}

    {#if c && r}
      <section>
        <h3>{t('dRepro')}</h3>
        <dl>
          <dt>{t('engine')}</dt><dd class="num">{r.recipe.engine.id} {r.recipe.engine.version}</dd>
          <dt>{t('hash')}</dt>
          <dd class="hash">
            {#if c.hash}<code>{c.hash}</code> <button class="glass-badge glass-badge--interactive tap" onclick={() => oncopyhash(c.hash!)}>{t('copy')}</button>
            {:else}<span class="muted">{t('unavailable')}</span>{/if}
          </dd>
        </dl>
        <p class="small muted">{t('copyNote')}</p>
        <button class="glass-btn glass-btn--secondary glass-btn--sm" disabled={!ready} onclick={onrecipe}>{t('saveRecipe')}</button>
      </section>
    {/if}

    <section>
      <details>
        <summary>{t('keys')}</summary>
        <table>
          <tbody>{#each T.keyRows as [k, a] (k)}<tr><th scope="row"><kbd>{k}</kbd></th><td>{a}</td></tr>{/each}</tbody>
        </table>
      </details>
      {#if technical}
        <details>
          <summary>{t('technical')}</summary>
          <pre>{technical}</pre>
        </details>
      {/if}
    </section>
  </div>
</Dialog>

<style>
  .head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 12px 16px 8px 20px; flex: none; }
  .notice:not(:empty) { padding: 6px 20px; background: var(--accent-bg); color: var(--ring); overflow-wrap: anywhere; }
  .close { flex: none; }
  .body { padding: 0 20px 20px; display: flex; flex-direction: column; gap: 18px; overflow: auto; min-height: 0; overscroll-behavior: contain; }
  .body > * { max-width: 60ch; }
  section { display: flex; flex-direction: column; gap: 6px; }
  h3 { font-size: .8125rem; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; color: var(--gl-color-text-muted); margin: 0; }
  dl { display: grid; grid-template-columns: 11em minmax(0, 1fr); gap: 4px 12px; margin: 0; }
  dt { color: var(--gl-color-text-muted); }
  dd { margin: 0; min-width: 0; overflow-wrap: anywhere; }
  .hash code, pre { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: .8125rem; }
  .hash code { word-break: break-all; }
  pre { white-space: pre-wrap; overflow-wrap: anywhere; margin: 6px 0 0; max-height: 280px; overflow: auto; }
  summary { cursor: pointer; font-weight: 560; min-height: 36px; padding-block: 8px; color: var(--ring); }
  .sw { display: flex; flex-wrap: wrap; gap: 4px; list-style: none; margin: 0; padding: 0; }
  .sw li { width: 20px; height: 20px; border-radius: 5px; border: 1px solid var(--gl-border-subtle); forced-color-adjust: none; }
  table { border-collapse: collapse; font-size: .875rem; }
  th, td { text-align: start; padding: 4px 12px 4px 0; vertical-align: top; }
  th { font-weight: 500; white-space: nowrap; }
  kbd { font-family: inherit; font-size: .8125rem; padding: 1px 6px; border-radius: 5px; border: 1px solid var(--gl-border-medium); }
  .glass-btn--sm { align-self: flex-start; width: auto; padding: 0 16px; }
  @media (pointer: coarse) {
    summary, .tap { min-height: 44px; }
    .close { width: 44px; height: 44px; }
  }
  @media (max-width: 420px) {
    dl { grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr); gap: 6px; }
    th { white-space: normal; }
  }
</style>

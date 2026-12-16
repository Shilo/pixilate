<script lang="ts">
  import { t } from '../lib/i18n.ts'
  import type { Info, Result } from '../lib/types.ts'
  interface Props { open: boolean; ready: boolean; toast: string; onclose: () => void; variant: string; info: Info | null; result: Result | null; shown: string | null; onrecipe: () => void; oncopyhash: (hash: string) => void; oncopycolours: (colours: string[]) => void }
// Plain report of the shown result (spec §8.7): what you get, how its size came about, what to know. Everything
  // measured for experts, and raw engine text, sits in the one Technical disclosure at the end.
  import Dialog from './Dialog.svelte'
  import icons from '../lib/icons.svg?no-inline'
  import { dims, decimal, gridLine, periodLabel, styleLabel, styleDesc, reason, warningSentences, bgLine, failedStyle, makerName, cleanLine, bestIs } from '../lib/copy.ts'
  import { countColours, paletteSwatches } from '../lib/geometry.ts'

  let { open, ready, toast, onclose, variant, info, result, shown, onrecipe, oncopyhash, oncopycolours }: Props = $props()

  const c = $derived(result?.candidates.find((x) => x.id === shown) ?? null)
  const r = $derived(c?.report ?? null)
  const g0 = $derived(info?.grid ?? null)
  const own = $derived(result?.settings.grid ?? null)
  const maker = $derived(info?.generator?.confidence?.startsWith('declared') ? makerName(info.generator.family) : null)
  // the sampled styles follow the grid only at sizes that fit it
  const redrawn = $derived(!!r && (c!.id === 'grid' || c!.id === 'clean') && r.route === 'raster' && !!(own || (g0 && g0.class !== 'none')))
  // the squares behind the picture, after any crop
  const squares = $derived(r?.trim?.enabled ? r.trim.cells : own ? [own.cols, own.rows] : g0 && g0.class !== 'none' ? g0.suggestedSize : null)
  const matched = $derived(!!c && !!squares && !redrawn && c.width === squares[0] && c.height === squares[1])
  // every visible colour of the shown pixels; a plain resize can have thousands
  const swatches = $derived(open && c ? paletteSwatches(c.rgba, Infinity) : [])
  const SHOWN = 64
  const label = $derived(c ? styleLabel(c.id) : '')
  const best = $derived(!!c && c.id === result!.recommended)
  const bestCand = $derived(result?.candidates.find((x) => x.id === result.recommended) ?? null)
  const notes = $derived([
    ...warningSentences([...(r?.warnings ?? []), ...(info?.warnings ?? [])]),
    ...(r?.background?.mode ? [bgLine(r.background)!] : []),
    ...(c?.id === 'clean' ? [cleanLine(r)] : []),
    ...(result?.failed ?? []).map((f) => failedStyle(f.id, f.code)),
  ])
  const technical = $derived.by(() => {
    const out = []
    if (result?.recommended) out.push(`${t('technicalRec')}: ${result.recommendation.rule}: ${result.recommendation.evidence}`)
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
          <dt>{t('size')}</dt><dd class="num">{dims(c.width, c.height)} px</dd>
          <dt>{t('seeThrough')}</dt><dd>{r.output.transparent ? t('yes') : t('no')}</dd>
          <dt>{t('style')}</dt>
          <dd>{label}{best ? ` · ${t('recommended')}` : ''}
            {#if best}<p>{reason(result!.recommendation, g0?.class)}</p>
            {:else}<p>{styleDesc(c.id, r.route, redrawn)}</p>{#if bestCand}<p>{bestIs(styleLabel(bestCand.id), reason(result!.recommendation, g0?.class))}</p>{/if}{/if}
          </dd>
          <dt>{t('coloursUsed')}</dt><dd class="num">{r.output.colors ?? countColours(c.rgba)}{r.output.colorsAllowed ? ` (${t('allowedLimit', { count: r.output.colorsAllowed })})` : ''}</dd>
        </dl>
        {#if swatches.length}
          <ul class="sw" aria-label={t('coloursUsed')}>
            {#each swatches.slice(0, SHOWN) as s (s)}<li style:background={s} aria-label={s} title={s}></li>{/each}
            {#if swatches.length > SHOWN}<li class="rest num">+{swatches.length - SHOWN}</li>{/if}
          </ul>
          {#if navigator.clipboard?.writeText}
            <button class="glass-btn glass-btn--secondary glass-btn--sm" disabled={!ready} onclick={() => oncopycolours(swatches)}>{t('copyColours')}</button>
          {/if}
        {/if}
      </section>
    {/if}

    {#if info && g0}
      <section>
        <h3>{t('dSteps')}</h3>
        <ol class="steps">
          <li><span>{t('original')}</span><b class="num">{dims(info.width, info.height)} px</b></li>
          <li><span>{t('dGrid')}</span><b class="num">{gridLine(info, own)}</b></li>
          {#if r?.trim?.enabled && r.trim.cells}<li><span>{t('dCropped')}</span><b class="num">{t('dSquares', { size: dims(r.trim.cells[0], r.trim.cells[1]) })}</b></li>{/if}
          {#if c}<li><span>{t('dPng')}</span><b class="num">{matched ? t('dPixelEach', { size: dims(c.width, c.height) }) : `${dims(c.width, c.height)} px`}</b></li>{/if}
        </ol>
        {#if redrawn}<p>{t('dRedrawn')}</p>{/if}
      </section>
    {/if}

    {#if notes.length}
      <section>
        <h3>{t('dNotes')}</h3>
        {#each notes as s (s)}<p>{s}</p>{/each}
      </section>
    {/if}

    {#if c && r && info && g0}
      <section>
        <button class="glass-btn glass-btn--secondary glass-btn--sm" disabled={!ready} onclick={onrecipe}>{t('saveRecipe')}</button>
        <details>
          <summary>{t('technical')}</summary>
          <dl>
            <dt>{t('format')}</dt><dd>{info.format?.toUpperCase()} · {info.decode === 'js' ? t('exactMode') : t('compatMode')}</dd>
            {#if maker}<dt>{t('madeWith')}</dt><dd>{t('metaClaim', { family: maker })}</dd>{/if}
            {#if g0.class !== 'none'}
              <dt>{t('squareSize')}</dt><dd class="num">{periodLabel(g0.period)} px</dd>
              <dt>{t('gridScore')}</dt><dd class="num">{t('gridScoreOf', { score: decimal(g0.confidence) })}</dd>
            {/if}
            {#if g0.candidates?.filter((k) => k.sx > 1 && k.sx === k.sy).length! > 1}
              <dt>{t('alternatives')}</dt><dd class="num">{g0.candidates!.filter((k) => k.sx > 1 && k.sx === k.sy).slice(1, 5).map((k) => dims(k.countX, k.countY)).join(', ')}</dd>
            {/if}
            <dt>{t('engine')}</dt><dd class="num">{r.recipe.engine.id} {r.recipe.engine.version}</dd>
            <dt>{t('hash')}</dt>
            <dd class="hash">
              {#if c.hash}<code>{c.hash}</code> <button class="glass-badge glass-badge--interactive tap" onclick={() => oncopyhash(c.hash!)}>{t('copy')}</button>
              {:else}<span class="muted">{t('unavailable')}</span>{/if}
            </dd>
          </dl>
          <p class="small muted">{t('copyNote')}</p>
          <pre>{technical}</pre>
        </details>
      </section>
    {/if}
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
  dd p { margin: 2px 0 0; color: var(--gl-color-text-muted); }
  .hash code, pre { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: .8125rem; }
  .hash code { word-break: break-all; }
  pre { white-space: pre-wrap; overflow-wrap: anywhere; margin: 6px 0 0; max-height: 280px; overflow: auto; }
  summary { cursor: pointer; font-weight: 560; min-height: 36px; padding-block: 8px; color: var(--ring); }
  .sw { display: flex; flex-wrap: wrap; gap: 4px; list-style: none; margin: 0; padding: 0; }
  .sw li { width: 20px; height: 20px; border-radius: 5px; border: 1px solid var(--gl-border-subtle); forced-color-adjust: none; }
  .sw .rest { width: auto; padding-inline: 4px; border-color: transparent; font-size: .8125rem; line-height: 18px; color: var(--gl-color-text-muted); }
  .steps { list-style: none; margin: 0; padding: 0; }
  .steps li { position: relative; display: grid; grid-template-columns: 11em minmax(0, 1fr); gap: 12px; padding: 0 0 10px 18px; }
  .steps li:last-child { padding-bottom: 0; }
  .steps li::before { content: ''; position: absolute; left: 0; top: .45em; width: 8px; height: 8px; border-radius: 2px; background: var(--ring); }
  .steps li:not(:last-child)::after { content: ''; position: absolute; left: 3px; top: calc(.45em + 10px); bottom: calc(-.45em + 2px); width: 2px; background: var(--gl-border-medium); }
  .steps span { color: var(--gl-color-text-muted); }
  .steps b { font-weight: 560; overflow-wrap: anywhere; }
  details[open] { display: grid; gap: 10px; }
  .glass-btn--sm { align-self: flex-start; width: auto; padding: 0 16px; }
  @media (pointer: coarse) {
    summary, .tap { min-height: 44px; }
    .close { width: 44px; height: 44px; }
  }
  @media (max-width: 420px) {
    dl { grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr); gap: 6px; }
    .steps li { grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr); gap: 6px; }
  }
</style>

# Raster style evaluation, December 13, 2026

## Decision and scope

**CODE-DERIVED.** Engine 0.14.11 uses the same area footprints and palette algorithm as 0.14.10. For large opaque reductions without a grid, the selected shade now contributes half the pre-palette color and the unfiltered 4×4 sample mean contributes half. Clean builds its own smaller automatic palette and favors nearby repeated shades when removing isolated pixels. The [algorithm reference](../algorithm-reference.md) lists the eligibility checks. Faithful still duplicates Smooth without a grid. A separate Adaptive style can address a different sampling strategy.

**OBSERVED, local-only, not rights-cleared.** In the first gallery sheet at 24 px the car’s lights blend more gradually into the green haze. Fewer bright dots dominate the spider. Some sparkle disappears, and the figure among patterned fabrics remains hard to read. Small subjects can still lose faces. The bundled transparent cat still loses eye highlights in Clean at 32 px. The alpha guard excludes it from this change. The showcase dog at 24 px shows why the two routes merit separate review. Its grid-based Clean and raster Smooth draw the eyes and mouth differently.

## Method

**VERIFIED method.** The [measurement script](../../prototype/scripts/raster-metrics.mjs) runs the editor at 887e3e3 (0.14.6), 719a31f (0.14.10) and the working version. Each row is one source, target and style. Means weight trials equally. The editor may route Clean through the grid on sprites. Ground truth uses the generated sprite. For scenes and gallery material the reference is the source averaged in premultiplied linear light at target size, converted to sRGB bytes. G2 measures mean OKLab distance and charges one for alpha disagreement. G8 measures color agreement on thin, isolated and dither pixels in that reference. The high number of unique shades in an area average can make almost every cell a feature. This proxy cannot identify a face, measure legibility or establish preference. G7 measures silhouette intersection over union. Q4 counts exact-color singletons without an equal eight-neighbor and classifies a subset as noise. Distinctness is the mean fraction of pixels differing in alpha or by more than 0.05 OKLab between Smooth and Clean.

**OBSERVED.** The first broad trial failed both regression ratchets. Committed bicubic G8 fell to 0.0762 against 0.3061 and trimmed-subject IoU fell to 0.9193 against 0.9277. Blending before background removal can change the mask. The revised rule keeps keying and trim on the original sampler. A noisy two-color control lost 0.1233 snapped match in the first trial. Counting occupied four-bit RGB groups screens out this case. A later distance-limited replacement pass left orphan pairs swapping colors. Reading earlier replacements and weighting distance by support reduced the number of isolated shades. No baseline was rewritten.

## Gallery

**OBSERVED, local-only, not rights-cleared.** 58 derivatives at widths 24 and 48, rounded proportional heights, stretch fit. The last 20 sorted images were reserved for final evaluation. Earlier runs generated their sheets without using these images for tuning. The table shows all 116 trials per style. All silhouettes scored 1.000 because the images are opaque.

| Style | Engine | Area error ↓ | G8 proxy ↑ | Orphans | Noise | Colors | Distinctness |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Smooth | 887e3e3 | .06257 | .44938 | 147.80 | 73.10 | 23.09 | 7.739% |
| Smooth | 719a31f | .06257 | .44938 | 147.80 | 73.10 | 23.09 | 7.733% |
| Smooth | 0.14.11 | .04252 | .53120 | 156.73 | 78.93 | 21.25 | 7.202% |
| Clean | 887e3e3 | .06576 | .45089 | 41.24 | 10.66 | 20.90 | 7.739% |
| Clean | 719a31f | .06575 | .45086 | 41.25 | 10.66 | 20.90 | 7.733% |
| Clean | 0.14.11 | .04493 | .52780 | 28.50 | 6.79 | 17.88 | 7.202% |

**OBSERVED, local-only, not rights-cleared.** On the 40 held-out trials, area error fell from .05998 to .04236 for Smooth and .06128 to .04389 for Clean. G8 rose from .47707 to .55591 and .47835 to .55390 respectively against 719a31f. Clean orphans fell from 39.68 to 30.70 and noise from 10.08 to 7.25. Smooth orphans rose from 134.90 to 145.25 and noise from 62.08 to 67.75. Distinctness fell from 6.047% to 5.805%. Clean is flatter, though the fraction of visibly different cells decreased.

**OBSERVED, local-only, not rights-cleared.** Wins / losses on those 40 trials, with ties omitted. Lower area error and fewer orphans win. The per-case ground truth rule cannot be applied to gallery material.

| Style | Against | Area | G8 | Orphans | Noise |
| --- | --- | ---: | ---: | ---: | ---: |
| Smooth | either | 29 / 0 | 29 / 0 | 12 / 16 | 12 / 16 |
| Clean | 887e3e3 | 31 / 1 | 30 / 0 | 27 / 2 | 24 / 4 |
| Clean | 719a31f | 29 / 0 | 29 / 0 | 27 / 2 | 24 / 4 |

## Synthetic results

**OBSERVED.** The held-out seeds are 1201–1204. Development seeds are 1 and 2. The generated scene set uses all four no-grid kinds at width 24. The sprite set uses six procedural sprites with GPT-like, Gemini-like, mixel-detail and drift-heavy degradation, cell size 8, internal scale 1 and preserved alpha. The reference includes the full generated canvas and uses the harness phase adjustment. Clean can use the grid here. The two styles differ by 3.819% on the 96 held-out sprite trials in all three versions.

| Set and style | Engine | Snapped match | Mean error | G8 | IoU | Orphans | Noise | Colors |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Sprite Smooth | all three | .82597 | .11931 | .83562 | .90926 | 4.61 | 2.34 | 5.35 |
| Sprite Clean | all three | .92135 | .05493 | .90230 | .95726 | 3.42 | 2.20 | 4.10 |
| Scene Smooth | either prior | — | .06531 | .42932 | 1 | 86.00 | 49.06 | 25.38 |
| Scene Smooth | 0.14.11 | — | .03939 | .49460 | 1 | 64.19 | 28.31 | 22.88 |
| Scene Clean | 887e3e3 | — | .06950 | .43299 | 1 | 29.19 | 8.44 | 23.25 |
| Scene Clean | 719a31f | — | .06950 | .43280 | 1 | 29.19 | 8.44 | 23.25 |
| Scene Clean | 0.14.11 | — | .04224 | .47912 | 1 | 7.25 | 1.25 | 16.25 |

**OBSERVED.** The 48 development and 96 held-out sprite cases tied both prior versions on snapped match for both styles. No case met the D40 loss condition, which requires a drop greater than .03 plus a decline on a secondary measure. On 16 held-out scenes, both styles won 13 and lost zero on area error against either version. Smooth won 12 and lost one on G8. Clean won 11 and lost two. Smooth reduced orphans in five and increased them in seven. Clean reduced orphans in eight and increased them in two. Scene distinctness fell from 8.755% at 887e3e3 and 8.736% at 719a31f to 6.747%. The gains are on continuous-tone proxies. There is no demonstrated sprite recovery gain.

**CODE-DERIVED.** The committed, showcase and seed-one benchmark sprite matrices request background processing, which excludes the new branch. No-grid controls in those matrices use width 48 from at most 256 source columns, below the 6× cutoff. The new branch therefore leaves their conversions unchanged relative to 719a31f. The additional 24 px scene tests exercise the branch.

## Checks

**VERIFIED.** Type checking passed. All 17 test files passed with one worker and a 30 second default timeout, including both ratchets. Vitest reported 386 passes, two expected failures and 22 skipped tests. A concurrent run had six timeouts and two timing failures. No test assertions or baseline values were relaxed.

**OBSERVED, local-only, not rights-cleared.** The seed-one benchmark completed 906 cases without conversion or candidate errors. The 420 primary synthetic cases had median recoverable snapped match .9874. The comparison used a fresh cache and three low-priority shards. All 390 records parsed with zero engine or reference errors, and the merge completed. The private real-sample archive was absent. The gallery study above was run separately.

## Reproduction

Use Node 24.22.1 and npm 11.19.1 from prototype with Git history for both revisions. Set PIXILATE_LOCAL to the private .local directory for the optional showcase crops, baseline and gallery. Run the benchmarks at low priority with no more than eight processes. Reference comparisons cache cases, so start with an empty comparison cache.

~~~sh
npm run check
npm test -- --maxWorkers=1 --testTimeout=30000
npm run bench -- --seeds 1
node scripts/compare.mjs --seeds 1
node scripts/compare.mjs --seeds 1 --merge
node scripts/raster-metrics.mjs
node scripts/raster-metrics.mjs gallery
node scripts/raster-sheets.mjs
~~~

The measurement script writes JSON lines. Group by set, style and engine version and average each metric, omitting nulls. Pair by set, image ID, width and style to count wins and losses. Sheets go to the private raster-sheets directory. Names use the set, target width and zero-based first row. Each page contains up to five rows with a source thumbnail, current Nearest, Smooth and Clean, then the same three editor slots at 887e3e3. Widths are 16, 24, 32, 48 and 64 px. The fixed sheet layout uses a gray backing for transparency.

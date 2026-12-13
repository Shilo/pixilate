# Raster style evaluation, December 13, 2026

## Iteration 3

**CODE-DERIVED.** A transparent cutout could lose its midtones before the palette stage. Both earlier versions excluded it from the continuous-tone branch. In a large reduction the selector could pick alternating highlights and outline ink, then Clean could spread the ink into isolated highlights. Increasing the six-color limit alone would leave this failure unchanged. Engine 0.14.15 weights the unfiltered samples by coverage and keeps the selector’s mask. It extends the isolated-shade passes to rich cutouts at 12× and above. Clean uses 90% mean and starts with eight colors. It retries with sixteen when over 5% of visible cells exceed .10 OKLab quantization error. This is a global threshold before cleanup. A small face can still lose detail. See the [algorithm reference](../algorithm-reference.md) for route exclusions.

### Repeated gallery

**OBSERVED, local-only, not rights-cleared.** Same 100 trials as iteration 2. The gallery informed development and is unsuitable for independent evaluation. Area error and isolated pixels fell, with some loss of strong edges. Against 719a31f, Clean had 69 wins and zero losses for area error and 68 wins and zero losses for orphans. Against 887e3e3 those counts were 75/4 and 68/1. Clean still has isolated pixels, including protected accents and dither.

| Revision | Style | Area error ↓ | Orphans | Noise | Colors | Edge recall | G8 proxy | Distinctness |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 719a31f | Smooth | .06217 | 158.78 | 73.38 | 20.40 | .79174 | .46155 | 6.60% |
| 9168055 | Smooth | .04546 | 122.75 | 52.80 | 18.15 | .81090 | .53706 | 18.07% |
| Iteration 3 | Smooth | .04546 | 122.75 | 52.80 | 18.15 | .81090 | .53706 | 19.54% |
| 719a31f | Clean | .06346 | 45.17 | 11.35 | 18.39 | .68027 | .46301 | 6.60% |
| 9168055 | Clean | .05758 | 35.99 | 7.36 | 10.60 | .74745 | .44279 | 18.07% |
| Iteration 3 | Clean | .03902 | 31.06 | 6.77 | 11.94 | .74171 | .57764 | 19.54% |

### Independent checks

**OBSERVED.** On eight generated scenes at fresh seeds 3701 and 3702, Clean area error fell from .06621 at 719a31f and .05934 at 9168055 to .03145. Orphans fell from 20.125 and 3.000 to 2.125. G8 rose from .42606 and .34413 to .54848. Strong-edge recall fell from .50060 and .53113 to .47033. Six area comparisons improved versus 9168055, with two ties. Against 719a31f four improved and two worsened. Smooth tied 9168055 on every scene. Both styles tied both baselines and 9168055 on snapped match for all 48 generated sprite trials.

**VERIFIED** on 89 committed cases and **OBSERVED, local-only, not rights-cleared** on 86 showcase cases. Against 719a31f and 887e3e3 each ground-truth case tied on snapped match, mean error and G8, giving zero D40 losses. Area-reference measures have no ground truth and are outside D40.

### Shuffled review method

**OBSERVED, local-only, not rights-cleared.** The review used 26 previously seen sources and 40 fresh sources at widths 64, 47 and 32 with proportional heights. All three engines used editor defaults and stretch fit. Each triplet showed the source and two unlabeled outputs. Revision order and left/right placement were shuffled. Identical pairs for a given source and width shared a judgment. One reviewer recorded flatter appearance and subject loss before decoding the key. Subject loss includes illegible lettering and severe loss of a defining material color even if the outline is still recognizable. This is a stricter test than iteration 2. Prior exposure makes some earlier outputs recognizable. Use only the fresh subset for held-out evidence.

**OBSERVED, local-only, not rights-cleared.** There were 291 distinct triplets for 594 revision trials. Counts include losses shared by both styles. One identical Smooth output appeared beside different Clean outputs and received opposite loss judgments. Keep this uncertainty in mind for differences of one case.

| Set | Revision | Clean flatter | Smooth flatter | Tie | Clean lost | Smooth lost |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Previously seen, 78 | 719a31f | 59 | 12 | 7 | 12 | 10 |
| Previously seen, 78 | 9168055 | 59 | 13 | 6 | 13 | 10 |
| Previously seen, 78 | Iteration 3 | 65 | 10 | 3 | 10 | 9 |
| Fresh, 120 | 719a31f | 100 | 7 | 13 | 21 | 14 |
| Fresh, 120 | 9168055 | 104 | 8 | 8 | 21 | 15 |
| Fresh, 120 | Iteration 3 | 113 | 3 | 4 | 21 | 16 |
| All, 198 | 719a31f | 159 | 19 | 20 | 33 | 24 |
| All, 198 | 9168055 | 163 | 21 | 14 | 34 | 25 |
| All, 198 | Iteration 3 | 178 | 13 | 7 | 31 | 25 |

**OBSERVED, local-only, not rights-cleared.** The previously seen failures in material color at 32 and 47 px improved. The second character retained more midtones but had softer facial features. On fresh sources Clean recovered a small detail at 32 px and lost definition in a complex interior at 64 px. The held-out subject-loss count tied both earlier revisions. Small lettering, complex scenes and texture remain difficult.

### Fresh batch metrics

**OBSERVED, local-only, not rights-cleared.** The same 120 fresh trials using the gallery measures. The editor may choose a grid, so these figures include unchanged cases. Against 9168055, Clean improved area error on 42 trials and tied on 78. It reduced orphans on 29 trials and increased them on 12. Smooth improved area error on 18 and tied on 102. Its orphan count improved on nine trials and worsened on nine. Smooth’s mean noise count increased slightly.

| Revision | Style | Area error ↓ | Orphans | Noise | Colors | Edge recall | G8 proxy | Distinctness |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 719a31f | Smooth | .11552 | 201.83 | 111.41 | 28.93 | .80266 | .29798 | 18.96% |
| 9168055 | Smooth | .10666 | 178.71 | 94.32 | 28.48 | .81593 | .31688 | 23.77% |
| Iteration 3 | Smooth | .09198 | 177.04 | 95.06 | 29.37 | .82402 | .35019 | 25.88% |
| 719a31f | Clean | .13553 | 28.11 | 7.75 | 23.47 | .63662 | .30289 | 18.96% |
| 9168055 | Clean | .13148 | 21.57 | 4.92 | 19.70 | .65152 | .29784 | 23.77% |
| Iteration 3 | Clean | .10531 | 16.65 | 3.73 | 18.75 | .67036 | .33617 | 25.88% |

### Verification

**VERIFIED.** Node 24.22.1, npm 11.19.1. Type checking reported zero errors and warnings. The serial suite passed all 19 files with 420 passes, two expected failures and 22 skips. The first run flagged the old profile version in the stroke test. Its profile expectation now matches version 6. Both ratchets passed with unchanged baselines.

**OBSERVED, local-only, not rights-cleared.** The first benchmark stopped without a diagnostic. The full rerun completed all 906 cases with zero conversion or candidate errors. Median recoverable snapped match was .9874 on 420 primary synthetic cases. The comparison used five low-priority shards and a fresh cache. All 390 records parsed with zero engine or reference errors and the merge completed.

**OBSERVED, local-only, not rights-cleared.** The [style judge](style-judge.md) compared 5bdea66 against 719a31f on seeds 101–112. All comparable outputs tied. **CODE-DERIVED.** Both judge suites use CANVAS_OPTS with automatic background removal, which excludes D79 and D83. The judge checks preservation on this path. The gallery and fresh batch above exercise background-off conversion. Original has fewer comparable outputs because 719a31f only offers it at source size.

| Style | Ground truth W/T/L | Raster W/T/L |
| --- | ---: | ---: |
| Original | 0/281/0 | 0/0/0 |
| Nearest | 0/3361/0 | 0/399/0 |
| Faithful | 0/3361/0 | 0/399/0 |
| Clean | 0/3361/0 | 0/399/0 |
| Smooth | 0/3361/0 | 0/399/0 |

## Iteration 2

**CODE-DERIVED.** Engine 0.14.14 keeps the existing eligibility checks for opaque, large reductions without a grid. Smooth mixes the selected shade equally with the footprint mean. It joins an isolated shade only to a similar neighbor. Clean takes one quarter of the mean and three quarters of the selector, then builds a palette of at most six colors on Auto. It joins unprotected singletons regardless of dominance. Both passes preserve interior light or dark accents and dither. Neither guarantees zero isolated pixels. The [algorithm reference](../algorithm-reference.md) details the guards, explicit color controls and separate grid behavior.

**OBSERVED, local-only, not rights-cleared.** Trial choices mattered. A cap of eight with the same area blend as Smooth gave only 6.36% distinctness. Six with no blend gave 23.25% but raised area error to .06543 and made small subjects hard to read. The quarter blend improved error to .05758 at 18.07% distinctness. Fine facial details and single-use colors can still disappear. Adaptive was unavailable for this comparison.

### Five-width gallery comparison

**OBSERVED, local-only, not rights-cleared.** The original held-out set comprised the final 20 sorted derivatives, tested at 16, 24, 32, 48 and 64 px with proportional heights. Each of the 100 trials has equal weight. These images were seen during iteration 2, so this is a repeated evaluation. Seeds 2701 and 2702 were reserved for a fresh check. The editor chooses the route for each style. The color count includes distinct opaque RGB values. Orphans have no equal eight-neighbor. Noise is the Q4 subset. Edge recall counts horizontal and vertical reference transitions of at least .10 OKLab that also exceed or meet .10 at the same boundary in the output. It measures strong edge retention, can reward excess contrast, and ignores spurious edges. G8 uses the area reference described below and cannot establish subject recognition.

| Revision | Style | Area error ↓ | Orphans | Noise | Colors | Edge recall | G8 proxy | Distinctness |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 887e3e3 | Smooth | .06217 | 158.78 | 73.38 | 20.40 | .79174 | .46155 | 6.61% |
| 719a31f | Smooth | .06217 | 158.78 | 73.38 | 20.40 | .79174 | .46155 | 6.60% |
| 2a3e7da | Smooth | .04487 | 163.32 | 74.97 | 18.62 | .81646 | .53848 | 6.16% |
| Iteration 2 | Smooth | .04546 | 122.75 | 52.80 | 18.15 | .81090 | .53706 | 18.07% |
| 887e3e3 | Clean | .06348 | 45.15 | 11.35 | 18.39 | .67988 | .46305 | 6.61% |
| 719a31f | Clean | .06346 | 45.17 | 11.35 | 18.39 | .68027 | .46301 | 6.60% |
| 2a3e7da | Clean | .04614 | 36.73 | 8.44 | 16.79 | .75578 | .53707 | 6.16% |
| Iteration 2 | Clean | .05758 | 35.99 | 7.36 | 10.60 | .74745 | .44279 | 18.07% |

**OBSERVED, local-only, not rights-cleared.** In ascending width order distinctness was 21.30%, 21.18%, 23.63%, 18.24% and 6.00% against 9.56%, 7.28%, 6.19%, 4.82% and 5.14% at 719a31f. On the previous 24/48 subset, distinctness rose from 6.047% through 5.805% to 19.708%. Smooth area error went from .05998 through .04236 to .04296 and orphan counts from 134.90 through 145.25 to 96.35. On the 69 trials where Smooth changed, final Smooth averaged 31.81 orphans and 11.32 noise pixels. Clean averaged 5.93 colors, 11.87 orphans and .97 noise pixels.

**OBSERVED, local-only, not rights-cleared.** Against 719a31f, Smooth won/lost 69/0 on area error, 67/2 on orphans and 68/1 on G8. Clean scored 57/12, 67/1 and 28/40 respectively. Against 887e3e3 the Smooth counts were identical and Clean scored 63/16, 67/2 and 30/43. Remaining cases tied. The D40 rule requires ground truth and does not apply to these proxies.

### Shuffled visual check

**OBSERVED, local-only, not rights-cleared.** One reviewer saw the input and two unlabeled outputs with independent left/right shuffles. The reviewer recorded which looked flatter and whether the main subject or lettering was lost before reading the key. These are subjective judgments, with prior exposure to some images. A flatter result can also be harder to read. The gallery and showcase used 32 px. Two irregular generated sprites and all 24 manifest entries used widths 64, 47 and 32. The grid route remained available. Each comparison counts once.

| Set | Clean flatter | Smooth flatter | Tie | Both lost | Clean alone lost | Smooth alone lost |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Gallery development split | 37 | 0 | 1 | 10 | 4 | 0 |
| Showcase | 5 | 4 | 11 | 0 | 0 | 0 |
| Irregular sprites | 4 | 2 | 0 | 0 | 0 | 0 |
| Manifest | 57 | 8 | 7 | 6 | 4 | 2 |
| Total | 103 | 14 | 19 | 16 | 8 | 2 |

**OBSERVED, local-only, not rights-cleared.** Clean made broad shadows and light bands more legible on simple portraits. Dark scenes, dense patterns and tiny figures were much less reliable. Smooth kept more modeling in faces. Both retained the two irregular sprites at all three widths, though some eyes and outlines broke apart at 32 px.

### Ground truth and generated scenes

**OBSERVED.** The 48 development and 96 held-out sprite trials below tied both earlier revisions and iteration 1 on snapped match for both styles. All 48 additional sprite trials at seeds 2701 and 2702 also tied. This gives zero D40 losses. The generated sprites use transparency, so this verifies preservation outside the new branch. On 16 scenes at seeds 1201–1204, Smooth averaged .04057 error, 16.50 orphans and .49322 G8. Clean averaged .06612, 3.13 and .30862. Distinctness rose from 8.74% at 719a31f to 32.53%. Clean lost eight area comparisons and ten G8 comparisons against that revision.

**OBSERVED.** On eight fresh scenes, Smooth reduced area error from .06164 at 719a31f to .03826 with six wins and two ties. Orphans fell from 75.63 to 12.75. Clean error went from .06643 to .06000 with four wins, two losses and two ties. Orphans fell from 21.38 to 2.75, but G8 fell from .42887 to .32396. Distinctness rose from 8.79% to 30.95%.

**VERIFIED** on 89 committed ground-truth cases and **OBSERVED, local-only, not rights-cleared** on 86 showcase cases. The gates command reproduced the same snapped match, mean error and G8 per case at all four revisions. No case crossed the D40 snapped-match threshold of a drop greater than .03. The separate regression suite also passed both ratchets. No baselines changed.

### Iteration 2 verification

**VERIFIED.** Node 24.22.1 and npm 11.19.1. Type checking passed. The final serial run with a 90-second default timeout passed 18 files, with 406 passes, two expected failures and 22 skips. The previous serial run measured 154 ms against the unchanged 100 ms grid-reducer limit. The rerun passed without changing that assertion.

**OBSERVED, local-only, not rights-cleared.** The seed-one benchmark completed 906 cases with zero conversion or candidate errors. Median recoverable snapped match was .9874 on the 420 primary synthetic cases. The benchmark started during the palette trial. Its background-on sprite cases and sub-6× no-grid controls exclude the branch under study. The final reference comparison used four low-priority shards from a fresh cache, verified 390/390 records with zero errors and completed the merge.

## Iteration 1 archive

The remaining results refer to 2a3e7da before merging the separate direct color-limit changes. Its engine version was 0.14.11. The merged version used 0.14.13.

### Decision and scope

**CODE-DERIVED.** Engine 0.14.11 uses the same area footprints and palette algorithm as 0.14.10. For large opaque reductions without a grid, the selected shade now contributes half the pre-palette color and the unfiltered 4×4 sample mean contributes half. Clean builds its own smaller automatic palette and favors nearby repeated shades when removing isolated pixels. The [algorithm reference](../algorithm-reference.md) lists the eligibility checks. Faithful still duplicates Smooth without a grid. A separate Adaptive style can address a different sampling strategy.

**OBSERVED, local-only, not rights-cleared.** In the first gallery sheet at 24 px the car’s lights blend more gradually into the green haze. Fewer bright dots dominate the spider. Some sparkle disappears, and the figure among patterned fabrics remains hard to read. Small subjects can still lose faces. The bundled transparent cat still loses eye highlights in Clean at 32 px. The alpha guard excludes it from this change. The showcase dog at 24 px shows why the two routes merit separate review. Its grid-based Clean and raster Smooth draw the eyes and mouth differently.

### Method

**VERIFIED method.** The [measurement script](../../prototype/scripts/raster-metrics.mjs) runs the editor at 887e3e3 (0.14.6), 719a31f (0.14.10) and the working version. Each row is one source, target and style. Means weight trials equally. The editor may route Clean through the grid on sprites. Ground truth uses the generated sprite. For scenes and gallery material the reference is the source averaged in premultiplied linear light at target size, converted to sRGB bytes. G2 measures mean OKLab distance and charges one for alpha disagreement. G8 measures color agreement on thin, isolated and dither pixels in that reference. The high number of unique shades in an area average can make almost every cell a feature. This proxy cannot identify a face, measure legibility or establish preference. G7 measures silhouette intersection over union. Q4 counts exact-color singletons without an equal eight-neighbor and classifies a subset as noise. Distinctness is the mean fraction of pixels differing in alpha or by more than 0.05 OKLab between Smooth and Clean.

**OBSERVED.** The first broad trial failed both regression ratchets. Committed bicubic G8 fell to 0.0762 against 0.3061 and trimmed-subject IoU fell to 0.9193 against 0.9277. Blending before background removal can change the mask. The revised rule keeps keying and trim on the original sampler. A noisy two-color control lost 0.1233 snapped match in the first trial. Counting occupied four-bit RGB groups screens out this case. A later distance-limited replacement pass left orphan pairs swapping colors. Reading earlier replacements and weighting distance by support reduced the number of isolated shades. No baseline was rewritten.

### Gallery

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

### Synthetic results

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

### Checks

**VERIFIED.** Type checking passed. All 17 test files passed with one worker and a 30 second default timeout, including both ratchets. Vitest reported 386 passes, two expected failures and 22 skipped tests. A concurrent run had six timeouts and two timing failures. No test assertions or baseline values were relaxed.

**OBSERVED, local-only, not rights-cleared.** The seed-one benchmark completed 906 cases without conversion or candidate errors. The 420 primary synthetic cases had median recoverable snapped match .9874. The comparison used a fresh cache and three low-priority shards. All 390 records parsed with zero engine or reference errors, and the merge completed. The private real-sample archive was absent. The gallery study above was run separately.

## Reproduction

Use Node 24.22.1 and npm 11.19.1 from prototype with history for 887e3e3, 719a31f and 9168055. The fresh command uses seeds 3701 and 3702. Use the script at 9168055 to reproduce the earlier seed pair. Set PIXILATE_LOCAL to the private .local directory for the optional showcase crops, baseline and gallery. Run the benchmarks at low priority with no more than eight processes. Reference comparisons cache cases, so start with an empty comparison cache.

~~~sh
npm run check
npm test -- --maxWorkers=1 --testTimeout=90000
npm run bench -- --seeds 1
node scripts/compare.mjs --seeds 1
node scripts/compare.mjs --seeds 1 --merge
node scripts/raster-metrics.mjs
node scripts/raster-metrics.mjs gallery
node scripts/raster-metrics.mjs fresh
node scripts/raster-metrics.mjs gates
node scripts/raster-sheets.mjs
~~~

For the three-revision review, run the sheet script with the argument `compare` followed by source PNG paths. Each row contains four triplets. The separate key uses zero-based input indices. For matching metrics pass `batch` and the same paths to the metrics script.

For the older shuffled sheets, pass the argument `blind` to the sheet script followed by additional PNG paths in the desired input order. This uses the first 38 gallery items and all showcase crops, then each additional input at three widths. Read the triplets across each row. Record judgments before opening the separately written key. The gallery metrics command uses the last 20 items at all five widths.

The measurement script writes JSON lines. Group by set, style and engine version and average each metric, omitting nulls. Pair by set, image ID, width and style to count wins and losses. Sheets go to the private raster-sheets directory. Names use the set, target width and zero-based first row. Each page contains up to five rows with a source thumbnail, current Nearest, Smooth and Clean, then the same three editor slots at 887e3e3. Widths are 16, 24, 32, 48 and 64 px. The fixed sheet layout uses a gray backing for transparency.

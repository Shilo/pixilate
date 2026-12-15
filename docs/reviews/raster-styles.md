# Raster style evaluation

## Smooth without averaging, December 15, 2026 (D109)

**OBSERVED, local-only, not rights-cleared** Every Smooth output that changed since `887e3e3` on the local AI images at 48, 96 and 128 px (63 pairs), shown as blind shuffled pairs beside the source. GPT 6.2 Sol and Claude Fable 5.2 voted independently. Cells are averaging better / tie / picked samples better.

| Pictures | Sol | Fable |
| --- | ---: | ---: |
| Transparent cutouts (36) | 11 / 14 / 11 | 4 / 10 / 22 |
| Opaque (27) | 14 / 0 / 13 | 7 / 0 / 20 |
| All (63) | 25 / 14 / 24 | 11 / 10 / 42 |

Fable's reasons were faded color, gray specks in lettering and softer outlines. With one rater even and the other clearly against, the averaging was removed. The sections below that describe it are history.

## Clean without averaging, December 15, 2026 (D110)

**OBSERVED, local-only, not rights-cleared** 28 blind sheets at 96 and 128 px: 16 opaque, 12 cutouts. Each shows the source beside shuffled columns of Smooth, Nearest, averaging Clean, source-color Clean and Clean from `887e3e3`; identical outputs share a column. The same two raters ranked them. Cells are source-color Clean ranked higher / tied / lower, opaque sheets only.

| Source-color Clean against | Sol | Fable |
| --- | ---: | ---: |
| Averaging Clean | 15 / 1 / 0 | 15 / 1 / 0 |
| Smooth | 8 / 0 / 8 | 12 / 0 / 4 |
| Nearest | 4 / 0 / 12 | 6 / 0 / 10 |

Averaging turned blue, red and gold details brown and gray. Nearest keeps thousands of colors, which breaks the clean palette the app promises, so Clean is recommended. Both raters preferred Smooth on two flat poster-like pictures. All cutout outputs are identical with and without the change.

## Heavy opaque reductions, December 14, 2026

**CODE-DERIVED.** Above 16× on both axes, D88 already skipped the extra mean blend on opaque pictures. The selector still worked from filtered samples, with priority for thin ridges. A weak grid could instead quantize at the recovered lattice and reduce again. D105 samples the original raster once for Clean when a weak grid would need shrinking on both axes, or when there is no grid. It excludes trim, background removal, explicit grids, manual periods, alpha and limited palettes. See the [implementation](../../prototype/src/lib/core/resample.ts) and [route selection](../../prototype/src/lib/core/pipeline.ts).

In each footprint take the centers of 5 × 5 equal rectangles. Form an OKLab estimate with separable weights 1, 2, 3, 2, 1. Move it away from the mean of estimates in its clipped 3 × 3 neighborhood by half their difference. Choose the sample minimizing squared OKLab distance to that guide plus 0.001 times squared distance from center in sample steps. Ties take the first in row order. Quantize with up to 48 colors on Auto, then use the shading orphan pass. The guide never supplies an output color. Quantization can still move the chosen color.

**OBSERVED, local-only, not rights-cleared.** Tune on L, then freeze before viewing M. Point sampling aliased single marks, while dominant samples lost small glints. The guided pick kept more structure in reflections and colored outlines. Compare the 44 weak or absent grid presets from the third lineup round at their original dimensions, Contain, Auto, no trim or background removal. Render the source beside a fresh four-way shuffle of ec16761 Clean, D105 Clean, Nearest and Smooth. All Clean outputs have binary alpha. Nearest retained partial alpha on 21 inputs. Smooth and Nearest were byte-identical between revisions. Clean changed on 5 of 15 L, 16 of 26 M, one gallery example and neither of the two additional cutouts. All 21 nonopaque inputs kept identical Clean pixels, including the three D96 regressions and the earlier silver armor case. The remaining unchanged input had a weak grid smaller than the requested size.

Means below cover changed images only. Compare the fitted picture without padding to a linear-light area reduction. Error is mean Euclidean OKLab distance. Count an edge wherever horizontally or vertically adjacent colors differ by at least 0.10 OKLab. Match at the same boundary and average per-image recall and F1. Noise is the Q4 noise orphan count per image. These measures favor correctly located transitions and penalize spurious ones. They cannot decide visual preference.

| Set | Output | Colors | Noise | Error | Edge recall | Edge F1 |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| L (5) | ec16761 Clean | 42.0 | 29.6 | .1204 | .583 | .576 |
| L | D105 Clean | 45.2 | 191.6 | .0742 | .834 | .720 |
| L | Nearest | 2378.0 | 718.4 | .1257 | .643 | .560 |
| L | Smooth | 43.8 | 385.6 | .1140 | .790 | .666 |
| M (16) | ec16761 Clean | 28.4 | 13.6 | .1032 | .607 | .575 |
| M | D105 Clean | 35.0 | 120.1 | .0711 | .767 | .679 |
| M | Nearest | 1599.9 | 394.3 | .1133 | .579 | .512 |
| M | Smooth | 33.1 | 196.4 | .0946 | .761 | .647 |

**OBSERVED, local-only, not rights-cleared.** D105 had lower error and higher edge F1 than Nearest on all 22 changed images. It produced more noise orphans than ec16761 Clean on all 22. Very small lettering and dense repeating textures still break up. Independent raters later preferred it, see the blind picks below.

**OBSERVED, procedural.** Extra coverage for this scale uses all four `noGrid` generators, ten consecutive seeds per base, Stretch with each dimension floored after division by 18. Mean area error for ec16761 Clean → D105 was .0645 → .0319 at base 1000 and .0681 → .0333 at base 3000. Edge F1 rose from .278 to .411 and .242 to .390 respectively, excluding images without detected or reference edges. These are diagnostic reductions without pixel-art ground truth.

**OBSERVED, procedural and local-only, not rights-cleared.** Against ec16761, one bench seed at each of bases 1000 and 3000 gave zero D40 losses. Input and default output hashes, all candidate hashes and recommendation IDs matched on 906 cases per base (2,287 and 2,285 candidate outputs). All 390 comparison cases were present in the first matrix, with no engine errors. Only one comparison input cleared the size threshold for background-off Stretch and its Clean output also matched. The style judge tied on every style across 3,361 tuning and 2,244 held-out ground-truth cases plus 399 raster cases per split. Background removal excludes D105, so the judge measures collateral changes. **VERIFIED** both committed and showcase ratchets passed without baseline edits.

**Blind picks.** **OBSERVED, local-only, not rights-cleared.** Two independent raters, GPT 6.2 Sol and Claude Fable 5.2, chose one of four shuffled 64 px outputs (main Clean, new Clean, Nearest, Smooth) for each of the 44 preset reductions, with the key kept separately:

| Cases | Rater | New Clean | Main Clean | Nearest | Smooth |
| --- | --- | ---: | ---: | ---: | ---: |
| 22 changed | Sol | 8 | 2 | 6 | 6 |
| 22 changed | Fable | 9 | 7 | 3 | 3 |

On the 22 unchanged cases (transparent sources, where both Cleans are identical), Clean was picked 8 and 10 times. In the previous round on main, Clean was picked 4 and 4 times over all 44, and Nearest about half the time.

## Heavy reductions of clear grids, December 14, 2026 (D106)

D105 left pictures with a clear grid on the old route, which samples the cells and then reduces them again. D106 uses the D105 sampler there too.

**OBSERVED, local-only, not rights-cleared.** GPT 6.2 Sol and Claude Fable 5.2 compared Clean before and after, blind and independently, on every opaque L, M and V picture with a clear grid whose output changed. Cells are after / tie / before.

| Long side | Cases | Sol | Fable |
| --- | ---: | --- | --- |
| 64 px | 16 | 11 / 0 / 5 | 14 / 0 / 2 |
| 48 px | 22 | 18 / 1 / 3 | 17 / 0 / 5 |
| 32 px, not half the grid | 19 | 18 / 0 / 1 | 15 / 1 / 3 |
| 32 px, exactly half the grid | 6 | 2 / 0 / 4 | 2 / 0 / 4 |

Both raters preferred the old route on the same four of the six exact 2:1 reductions, where every output pixel covers 2 × 2 whole cells, so D106 keeps it there. Both also slightly prefer the old route on two dense textures at 64 px (grass, cobblestones) and on the grass at 48 px. Twelve of the 63 cases are V pictures. The 2 × 2 exception was added after these ratings, so it has not been tested on unseen pictures.

When asked to pick one of Faithful, Clean, Smooth and Nearest for the 16 clear-grid pictures at 64 px, the raters did not agree on a style (first choices Sol 5 / 6 / 1 / 4, Fable 4 / 2 / 5 / 5), so the recommendation there is unchanged.

## Cutout accents, December 14, 2026

**CODE-DERIVED.** D87 moved the selected lightness 80% toward the mean before D89 chose a covered sample near that lightness and the original chroma. A narrow dark stroke surrounded by bright fill could therefore turn into fill before quantization. D96 keeps the original selection for ink (L ≤ .35) and for a selection at least .15 below the covered mean. The latter catches colored marks that are lighter than the ink threshold. Supported outlines still take priority. Smooth, the palette budget and cleanup are unchanged.

**OBSERVED, local-only, not rights-cleared.** On the three reported regressions at a 64 px long side, count locations where the original raster selector chose L ≤ .35 and the final Clean pixel stayed visible and at or below that threshold. The counts include the entire sprite, including its outline. They measure retention of an existing pick and cannot tell whether the selector found every detail.

| Lineup ID | Dark selections | Retained at `284d3df` | Retained at D96 |
| --- | ---: | ---: | ---: |
| L14 | 214 | 148 | 214 |
| M07 | 407 | 251 | 403 |
| M29 | 317 | 193 | 315 |

**OBSERVED, local-only, not rights-cleared.** At 32, 47 and 64 px the silver armor stayed silver. The portrait kept zero warm dark pixels (L < .4 and red more than eight byte values above blue) in the top 29% at each size. An experiment that let repeated dark neighbors absorb isolated mixed shades darkened the smallest portrait's white detail, so we discarded it.

### Blind Clean review against `887e3e3`

**OBSERVED, local-only, not rights-cleared.** The implementer rated the [lineup](style-lineup.md) using a fresh `--blind-seed`, choosing the preferred finished pixel art before opening the key. Exact matches count as ties. Prior exposure to earlier trials and the diagnostic sheets makes this a blinded side assignment with a familiar reviewer. An independent review could differ.

| Set | Win / tie / loss | Mean Clean × Smooth difference at 284d3df | At D96 |
| --- | ---: | ---: | ---: |
| L | 6 / 34 / 2 | 19.81% | 19.72% |
| M | 8 / 52 / 6 | 20.60% | 20.59% |
| X | 0 / 2 / 1 | 15.93% | 16.26% |
| All | 14 / 88 / 9 | 20.17% | 20.14% |

The three reported regressions tied, as did the portrait. The silver armor won. **The zero-loss target is still open.** On the eleven raster cases with at least 5% clear pixels, the score was 2 / 5 / 4. The older result had more even lettering (L10), simpler folds (M10), clearer ends (M32) and more legible face detail (M39). The corresponding grid subset scored 4 / 23 / 1. The remaining 72 cases scored 8 / 60 / 4. These preferences compare against the historical editor, so they also include differences outside D96.

**VERIFIED.** The [regression tests](../../prototype/test/raster-continuous.test.js) exercise dark ink on dark fill, a midtone on bright fill, a bright glint and a narrow stroke through the full Clean pipeline. **OBSERVED.** On 32 fresh 256×256 gradient cutouts reduced to 16×16 (seeds 8721–8752, varying the color, direction and offset of a 4×16 stroke), the selector picked dark ink 32 times. Clean retained it zero times at `284d3df` and 32 times at D96. Across 96 separate 16× held-out sprite trials per style (seeds 7101–7104), one Clean emSnap fell by .00435 and all other emSnap values tied. Neither style had a D40 loss.

**VERIFIED.** Both quality ratchets passed without baseline changes. The one-seed bench matched `284d3df` on 906 output hashes, 2,287 candidate hashes and all recommendations. The reference comparison completed 390 cases and four scenes without errors. In a separate background-off replay, all 108 comparison inputs with at least 5% clear pixels matched the previous Clean output byte for byte. The other inputs cannot enter D96. The bench and comparison began during tuning. The bench and style judge use automatic background removal, which bypasses D96. These runs check collateral changes. Every judge style tied on all 3,760 tuning and 2,643 holdout cases against `284d3df`.

## Iteration 4

December 13, 2026

**CODE-DERIVED.** On large cutouts the previous coverage-weighted mean mixed outline, fill and highlights. It reduced error against an area average even when the subject looked faded. Both styles now take one covered sample for a supported outline. Smooth lifts extreme interior shadows. Clean flattens the interior while protecting highlights, uses up to sixteen automatic colors and limits how far an isolated color may move. Opaque reductions above 16× on both axes skip extra averaging because each working sample already covers more than 4×4 source pixels. See the [algorithm reference](../algorithm-reference.md) for thresholds and eligibility.

### Measurement

**CODE-DERIVED.** The [metrics script](../../prototype/scripts/raster-metrics.mjs) compares the same editor slots at 719a31f, 9168055, 7727ef5 and the working version, with background removal and trim off. The editor can choose a grid. Widths are 64, 47 and 32 with proportional heights and stretch fit. The repeated gallery uses 16, 24, 32, 48 and 64. Each trial has equal weight.

* Outline survival projects the centers of visible source pixels with toe-OKLab L ≤ .30 beside transparency onto target cells. It measures the fraction landing on a visible cell at or below .30. A missed alpha cell counts as a miss. Neighbors are orthogonal and visibility starts at alpha 128. A thin line straddling two cells can score poorly even when visually continuous.
* Halo counts output boundary cells whose source footprint contains both outline ink and lighter pixels (L ≥ .45). The output must lie 20–80% of the way between their mean lightnesses and within .05 in the a,b plane of that interpolation. This is a proxy. Real intermediate shades can count. The two boundary statistics omit trials without source ink.
* Range is visible p95 minus p5 of L, using .001 bins. Contrast averages absolute lightness steps between opaque horizontal and vertical neighbors. Noise can increase contrast. The area reference, Q4 orphan and noise counts, G8, IoU and distinctness use the iteration 1 method below. Edge recall uses the iteration 2 definition.
* For review, run the [sheet script](../../prototype/scripts/raster-sheets.mjs) with the argument `review` followed by the input PNG paths, and the metrics script with `batch` followed by the same paths. The private key gives zero-based source indices. Each strip shows the input and up to three unique outputs of a single style. Byte-identical outputs share a slot and a judgment. Both slot order and strip order are shuffled. Record ranks and loss flags before decoding the key. Prior exposure to some images and the visual signatures of each style limit blinding.

### Blind review

**OBSERVED, local-only, not rights-cleared.** One reviewer (the implementing agent) answered “Which would you keep as finished pixel art?” and separately flagged loss of the defining subject, material or legibility. No human panel was involved. Each row below gives wins/ties/losses for iteration 4. Counts include unchanged editor slots. Of 198 trials per style, 165 were byte-identical to 719a31f and 135 to iteration 3. Across changed outputs alone, the preference for iteration 4 over 719a31f was 17/8/8 for Smooth and 20/1/12 for Clean.

| Set | Style | vs 719a31f | vs iteration 3 | Subject lost, 719a31f / 3 / 4 |
| --- | --- | ---: | ---: | ---: |
| 24 sources | Smooth | 9/61/2 | 14/54/4 | 9/7/8 |
| 24 sources | Clean | 8/60/4 | 14/54/4 | 15/12/12 |
| Two sources | Smooth | 0/5/1 | 3/3/0 | 0/0/0 |
| Two sources | Clean | 1/3/2 | 3/3/0 | 0/0/0 |
| 40 sources | Smooth | 8/107/5 | 41/78/1 | 17/17/17 |
| 40 sources | Clean | 11/103/6 | 42/78/0 | 26/28/26 |
| All | Smooth | 17/173/8 | 58/135/5 | 26/24/25 |
| All | Clean | 20/166/12 | 59/135/4 | 41/40/38 |

**OBSERVED, local-only, not rights-cleared.** The first blind pass kept iteration 3 on opaque inputs. Against 719a31f the first pass scored 20/143/35 Smooth and 23/136/39 Clean. The 40-source subset had 28 Clean losses versus 26. Small controls, lettering and complex interiors often looked too soft. The opaque guard returned 60 style outputs to the earlier pixels. All 396 final output tiles matched a previously rated tile at the same source, size and style. The table reuses those judgments without rescoring. The 40-source subset was held out for the cutout change. It informed the opaque guard and iteration 3 had already used it. These are repeated observations, with no independent confirmation of the final preference counts.

**OBSERVED, local-only, not rights-cleared.** The two reported examples retained light armor and dark outlines at all three sizes. On the first example Clean mean outline survival rose from 33.9% in iteration 3 to 55.8%, halo fell from 59.0 to 1.67 cells, and range rose from .522 to .823 (source .749). Small accents and pale patches remain uneven. For the six additional sheets, rank the remaining sources by their worst style and width, taking the drop from 719a31f to iteration 3 in outline survival, range and contrast, plus the increase in halo divided by four times target width. These sheets show better outlines but also some lost interior marks, particularly at 32 px.

### Metric tables

**OBSERVED, local-only, not rights-cleared.** 69 trials with dark source outlines.

| Style | Revision | Survival | Halo | Source range | Range | Contrast | Area error | Edge recall | Orphans |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Clean | 719a31f | 48.42% | 0.52 | 0.6954 | 0.6984 | 0.1863 | 0.1950 | 0.7325 | 18.46 |
| Clean | 2 | 48.42% | 0.52 | 0.6954 | 0.6984 | 0.1863 | 0.1950 | 0.7325 | 18.46 |
| Clean | 3 | 37.46% | 18.46 | 0.6954 | 0.5977 | 0.1368 | 0.1456 | 0.7749 | 9.49 |
| Clean | 4 | 50.85% | 1.00 | 0.6954 | 0.6961 | 0.1759 | 0.1740 | 0.7731 | 18.96 |
| Smooth | 719a31f | 52.32% | 1.35 | 0.6954 | 0.7232 | 0.2188 | 0.1517 | 0.8426 | 67.29 |
| Smooth | 2 | 52.32% | 1.35 | 0.6954 | 0.7232 | 0.2188 | 0.1517 | 0.8426 | 67.29 |
| Smooth | 3 | 42.67% | 18.99 | 0.6954 | 0.6456 | 0.1689 | 0.1103 | 0.8716 | 60.30 |
| Smooth | 4 | 53.59% | 1.81 | 0.6954 | 0.7223 | 0.2085 | 0.1487 | 0.8436 | 53.86 |

**OBSERVED, local-only, not rights-cleared.** 198 trials across all three sets.

| Style | Revision | Source range | Range | Contrast | Area error | Orphans | Noise | Colors | Edge recall | G8 proxy | IoU | Distinctness |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Clean | 719a31f | 0.6568 | 0.6497 | 0.1365 | 0.1339 | 26.87 | 7.36 | 22.14 | 0.6462 | 0.3162 | 0.9807 | 18.44% |
| Clean | 2 | 0.6568 | 0.6333 | 0.1343 | 0.1303 | 20.06 | 4.39 | 18.74 | 0.6604 | 0.3102 | 0.9807 | 22.19% |
| Clean | 3 | 0.6568 | 0.5861 | 0.1064 | 0.1058 | 15.20 | 2.97 | 17.57 | 0.6797 | 0.3511 | 0.9810 | 24.27% |
| Clean | 4 | 0.6568 | 0.6489 | 0.1328 | 0.1265 | 27.04 | 7.69 | 21.22 | 0.6604 | 0.3256 | 0.9810 | 19.11% |
| Smooth | 719a31f | 0.6568 | 0.6795 | 0.1736 | 0.1118 | 182.85 | 98.58 | 27.65 | 0.8056 | 0.3112 | 0.9908 | 18.44% |
| Smooth | 2 | 0.6568 | 0.6620 | 0.1644 | 0.1046 | 157.05 | 79.51 | 27.25 | 0.8146 | 0.3251 | 0.9908 | 22.19% |
| Smooth | 3 | 0.6568 | 0.6349 | 0.1470 | 0.0901 | 154.62 | 79.15 | 27.94 | 0.8248 | 0.3636 | 0.9908 | 24.27% |
| Smooth | 4 | 0.6568 | 0.6792 | 0.1700 | 0.1108 | 178.17 | 95.01 | 27.82 | 0.8060 | 0.3113 | 0.9908 | 19.11% |

**OBSERVED, local-only, not rights-cleared.** 120 trials on the 40-source split.

| Style | Revision | Source range | Range | Contrast | Area error | Orphans | Noise | Colors | Edge recall | G8 proxy | IoU | Distinctness |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Clean | 719a31f | 0.6608 | 0.6486 | 0.1365 | 0.1355 | 28.11 | 7.75 | 23.47 | 0.6366 | 0.3029 | 0.9827 | 18.96% |
| Clean | 2 | 0.6608 | 0.6291 | 0.1333 | 0.1315 | 21.57 | 4.92 | 19.70 | 0.6515 | 0.2978 | 0.9827 | 23.76% |
| Clean | 3 | 0.6608 | 0.5826 | 0.1027 | 0.1053 | 16.65 | 3.73 | 18.75 | 0.6704 | 0.3362 | 0.9830 | 25.88% |
| Clean | 4 | 0.6608 | 0.6470 | 0.1336 | 0.1289 | 28.39 | 8.07 | 22.44 | 0.6505 | 0.3075 | 0.9830 | 19.43% |
| Smooth | 719a31f | 0.6608 | 0.6798 | 0.1770 | 0.1155 | 201.82 | 111.41 | 28.93 | 0.8027 | 0.2980 | 0.9910 | 18.96% |
| Smooth | 2 | 0.6608 | 0.6577 | 0.1658 | 0.1067 | 178.71 | 94.32 | 28.48 | 0.8159 | 0.3169 | 0.9910 | 23.76% |
| Smooth | 3 | 0.6608 | 0.6336 | 0.1480 | 0.0920 | 177.04 | 95.06 | 29.37 | 0.8240 | 0.3502 | 0.9910 | 25.88% |
| Smooth | 4 | 0.6608 | 0.6794 | 0.1731 | 0.1145 | 196.84 | 107.43 | 29.18 | 0.8027 | 0.2982 | 0.9910 | 19.43% |

**OBSERVED, local-only, not rights-cleared.** 100 repeated gallery trials.

| Style | Revision | Source range | Range | Contrast | Area error | Orphans | Noise | Colors | Edge recall | G8 proxy | IoU | Distinctness |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Clean | 719a31f | 0.4949 | 0.5008 | 0.0858 | 0.0635 | 45.17 | 11.35 | 18.39 | 0.6803 | 0.4630 | 1.0000 | 6.60% |
| Clean | 2 | 0.4949 | 0.4596 | 0.0794 | 0.0576 | 35.99 | 7.36 | 10.60 | 0.7474 | 0.4428 | 1.0000 | 18.07% |
| Clean | 3 | 0.4949 | 0.4210 | 0.0566 | 0.0390 | 31.06 | 6.77 | 11.94 | 0.7417 | 0.5776 | 1.0000 | 19.54% |
| Clean | 4 | 0.4949 | 0.4329 | 0.0616 | 0.0436 | 31.76 | 7.03 | 12.36 | 0.7338 | 0.5541 | 1.0000 | 17.78% |
| Smooth | 719a31f | 0.4949 | 0.5133 | 0.0972 | 0.0622 | 158.78 | 73.38 | 20.40 | 0.7917 | 0.4615 | 1.0000 | 6.60% |
| Smooth | 2 | 0.4949 | 0.4542 | 0.0759 | 0.0455 | 122.75 | 52.80 | 18.15 | 0.8109 | 0.5371 | 1.0000 | 18.07% |
| Smooth | 3 | 0.4949 | 0.4542 | 0.0759 | 0.0455 | 122.75 | 52.80 | 18.15 | 0.8109 | 0.5371 | 1.0000 | 19.54% |
| Smooth | 4 | 0.4949 | 0.4631 | 0.0796 | 0.0484 | 124.53 | 54.05 | 18.50 | 0.8092 | 0.5251 | 1.0000 | 17.78% |

**OBSERVED, local-only, not rights-cleared.** Distinctness in iteration 4 was 18.93%, 15.02% and 19.43% respectively on the 24-, two- and 40-source sets. Within the 69 dark-outline trials alone it was 9.69%. Clean averaged 14.57 colors versus 22.32 in Smooth there. Relative to 719a31f, outline survival improved in both styles, with a modest increase in intermediate boundary shades and Clean orphans. Relative to iteration 3 the lightness range recovered at the cost of higher area error. Gallery contrast and range are below 719a31f, but edge recall increased in both styles and isolated pixels fell.

### Verification

**VERIFIED.** Node 24.22.1, npm 11.19.1. Type checking passed. The serial suite passed all 20 files with 428 passes, two expected failures and 22 skips. Both ratchets held without baseline changes.

**VERIFIED** on 89 committed cases and **OBSERVED, local-only, not rights-cleared** on 86 showcase cases. All tied 719a31f on snapped match, mean error and G8. No D40 losses.

**OBSERVED.** The fresh and large commands run four degradation presets at cell sizes 8 (seeds 4701–4702) and 16 (4801–4802) with transparency retained. On 48 sprite trials per size and style, snapped match tied 719a31f except for one Clean gain at 16. Both styles had one extra orphan in one 16× trial. Only a few trials reached the cutout branch. On the eight scenes at the first seed pair, mean area error fell from .07098 to .04220 for Smooth and .07321 to .03060 for Clean. At the second pair it fell from .06314 to .03949 and .06650 to .03340. Clean had three individual area losses across the two pairs. Scenes have no ground truth and are outside D40.

**OBSERVED, local-only, not rights-cleared.** The seed-one benchmark completed 906 cases with zero conversion or candidate errors. Median recoverable snapped match was .9874 on 420 primary synthetic cases. The benchmark began before the cutout change. **CODE-DERIVED.** Its sprite cases use background processing and its no-grid controls stay below 6×. Neither exercises the revised path.

**OBSERVED, local-only, not rights-cleared.** The four comparison shards completed all 390 cases with zero engine or reference errors. The unsharded cache check and merge succeeded. They ran alongside development. Of the cases reduced by at least 12× on each axis, only exact integer enlargements used keep-alpha. The sole reduction above 16× on both axes completed after the opaque guard landed.

**OBSERVED, local-only, not rights-cleared.** The [style judge](style-judge.md) used seeds 101–112 and eight below-normal workers. The first run omitted private raster directories because path concatenation expected a trailing separator. Joining paths restored all 399 raster cases. **CODE-DERIVED.** Both suites request background processing. The new sampler is excluded. Gains against 719a31f include changes from main. Original is comparable only at source size in the older engine.

| Style | Ground truth W/T/L | Raster W/T/L |
| --- | ---: | ---: |
| Original | 0/281/0 | 0/0/0 |
| Nearest | 0/3361/0 | 0/399/0 |
| Faithful | 33/3328/0 | 0/399/0 |
| Clean | 39/3322/0 | 0/399/0 |
| Smooth | 0/3361/0 | 0/399/0 |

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

**OBSERVED, local-only, not rights-cleared.** The [style judge](style-judge.md) compared 5bdea66 against 719a31f on seeds 101–112. All comparable outputs tied. **CODE-DERIVED.** Both judge suites use CANVAS_OPTS with automatic background removal, which excludes D80 and D84. The judge checks preservation on this path. The gallery and fresh batch above exercise background-off conversion. Original has fewer comparable outputs because 719a31f only offers it at source size.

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

Use Node 24.22.1 and npm 11.19.1 from prototype with history for 887e3e3, 719a31f, 9168055 and 7727ef5. The fresh command uses seeds 4701 and 4702. Use the scripts at 7727ef5 and 9168055 to reproduce the two earlier seed pairs. Set PIXILATE_LOCAL to the private .local directory for the optional showcase crops, baseline and gallery. Run the benchmarks at low priority with no more than eight processes. Reference comparisons cache cases, so start with an empty comparison cache.

~~~sh
npm run check
npm test -- --maxWorkers=1 --testTimeout=90000
npm run bench -- --seeds 1
node scripts/compare.mjs --seeds 1
node scripts/compare.mjs --seeds 1 --merge
node scripts/raster-metrics.mjs
node scripts/raster-metrics.mjs gallery
node scripts/raster-metrics.mjs fresh
node scripts/raster-metrics.mjs large
node scripts/raster-metrics.mjs gates
node scripts/raster-sheets.mjs
~~~

For the three-revision review, run the sheet script with the argument `compare` followed by source PNG paths. Each row contains four triplets. The separate key uses zero-based input indices. For matching metrics pass `batch` and the same paths to the metrics script.

For the older shuffled sheets, pass the argument `blind` to the sheet script followed by additional PNG paths in the desired input order. This uses the first 38 gallery items and all showcase crops, then each additional input at three widths. Read the triplets across each row. Record judgments before opening the separately written key. The gallery metrics command uses the last 20 items at all five widths.

The measurement script writes JSON lines. Group by set, style and engine version and average each metric, omitting nulls. Pair by set, image ID, width and style to count wins and losses. Sheets go to the private raster-sheets directory. Names use the set, target width and zero-based first row. Each page contains up to five rows with a source thumbnail, current Nearest, Smooth and Clean, then the same three editor slots at 887e3e3. Widths are 16, 24, 32, 48 and 64 px. The fixed sheet layout uses a gray backing for transparency.

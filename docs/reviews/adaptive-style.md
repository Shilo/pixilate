# Adaptive style

December 13, 2026 · Author baseline 0.14.10 · Challenge on 0.14.12 (D93–D94) · [Final re-measurement](#final-re-measurement-after-d80d90) on 0.14.19 (D95) · Node 24.22.1

## Status

**Shipped in engine 0.16.0 as an optional editor style, by owner decision ([D113](../planning/prototype-algorithm-design.md#deviations)).** The measurements below still hold: it stays close to Smooth. This page was written when D95 rejected it. The current code is [adaptive.ts](../../prototype/src/lib/core/adaptive.ts), described in the [algorithm reference](../algorithm-reference.md#6-adaptive). The one-off scripts named below (`adaptive-eval`, `adaptive-final`, `adaptive-parity`) were not kept; use the [style judge](style-judge.md).

**D95, December 13:** Adaptive was rebuilt on the final Smooth and Clean and measured again. The [final re-measurement](#final-re-measurement-after-d80d90) shows the new Smooth already delivers what Adaptive was for. On the real AI-image sets Adaptive changed 1.4–4.1 % of Smooth's pixels and looked the same on contact sheets. Every variant that looked different lost small features. The rest of this page records the experiment for reference. The engine code is at commit `46c27ff`.

## Purpose

Adaptive merges noisy texture into clean, flat color areas while keeping outlines, eyes, highlights and thin lines. Try it on photos, paintings and AI illustrations when Smooth looks speckled.

**CODE-DERIVED, at `46c27ff`.** Adaptive was a sixth editor style. It reached the editor only through `editorCandidates` and did not change the other five styles. It was not part of `convertCandidates` and never affected the recommendation. `convert(…, { route: 'adaptive' })` produced the same pixels. The app was never wired.

## Decision

**INFERRED, author baseline.** The initial recommendation was to ship Adaptive as an optional editor style beside Smooth. The adversarial review below supersedes that recommendation, and the final re-measurement rejects the style.

- On gridless and weak-grid raster images, Adaptive gives the cleanest raster output so far. It has fewer stray pixels and colors than Smooth, it follows edges more closely than any other style, and it keeps nearly all small features. Clean simplifies images through local rules that delete eyes and highlights. Adaptive does this at the labeling stage instead.
- On procedural ground truth, Adaptive scores within a few percent of Smooth. It wins some suites and loses others, and the held-out seeds confirm both patterns. When an exact or approximate grid exists, Faithful and Clean remain better.
- No thin line or subject is lost compared with Smooth. In no case did Adaptive leave an output blank where Smooth did not.

## Method

**CODE-DERIVED** from `adaptive.ts` (at `46c27ff`).

1. Like Smooth, Adaptive area-samples the fitted crop at four times the target size and runs Smooth's own selection: Kuwahara, contrast rule, medoid and paired dots. The palette comes from Smooth's cells, using the user's color options (`palette.ts`). The labels are the palette entries plus transparent.
2. **Data term.** As in Smooth, coverage decides between opaque and transparent: a pixel is opaque when at least 8 of 16 samples are opaque. Among the opaque labels, each of a pixel's 4 × 4 working samples adds its centre-weighted toe-OKLab distance, truncated at τ = 0.08. The color that covers most of the footprint wins, and outliers count only up to τ.
3. **Smoothness term.** Two 4-neighbours with different labels pay a Potts penalty of `0.35 τ / (1 + d² / e²)`. Here `d` is the source contrast across their shared boundary band, color or coverage.
   - The contrast constant `e` is 0.05. Inside texture it is 0.15; texture means more than 20 ridge cells in a 5 × 5 window.
   - A real boundary is therefore cheap to keep. Flat areas merge, and specks inside texture merge into their surroundings.
   - A coverage step always uses 0.05, so silhouettes keep their shape.
4. **Guards.** Some cells keep Smooth's choice and are never relabeled:
   - Smooth's ridge cells (thin dark or light lines and dots) outside texture.
   - 3 × 3 checker dithers, found with Clean's `ditherMask`.
5. Six checkerboard ICM sweeps run. The candidates for each pixel are its current label, its four neighbours' labels and its data optimum. All arithmetic is plain: no randomness, no transcendental functions and no module-level state.
6. **Fallbacks.** Adaptive returns Smooth's cells with a warning in three cases:
   - Fewer than 2 source pixels per output pixel on either axis.
   - No opaque color.
   - A data table larger than 2²⁴ entries.

The Potts relabel rejected in D64 ran on grid cells after τ_merge, with a uniform weight. This one runs on the raster route, uses weights that depend on source edges, and keeps thin features fixed.

## Rejected first: Kopf, Shamir & Peers kernels

**OBSERVED, tuning seeds.** The brief named the [content-adaptive downscaling](https://johanneskopf.de/publications/downscaling/) kernels. Two deterministic EM variants were built, each with a ridge hybrid that hands thin lines to Smooth. Both were rejected. The ridge hybrid fixed the line failures recorded in [content-adaptive-downscaling.md](content-adaptive-downscaling.md): 144/144 intact and 144/144 cut lines. Color images still lost:

| Suite (tuning seeds) | Smooth | Kopf v1 (kernel mean) | Kopf v2 (2-means mode color) | Adaptive (final) |
| --- | ---: | ---: | ---: | ---: |
| Sprites, mean error | 0.0357 | 0.0428 | 0.0397 | 0.0379 |
| Oracle colors, wrong px | 607 | 1352 | 982 | 619 |
| Vector, wrong px | 597 | 1402 | 959 | 601 |
| Vector on alpha, wrong px | 451 | 1150 | 847 | 467 |

On the v1 gallery subset, Smooth beat v1 on noise (68.5 vs 92.5 noise pixels), edge F1 (0.500 vs 0.493) and IoU (0.808 vs 0.786). v1 was also about 10× slower than Smooth. Kernel mean colors create in-between shades, and those shades show up as noise after palette selection. The code is not kept.

## Ground truth

**OBSERVED.** Procedural fixtures only: [synth.js](../../prototype/test/synth.js) sprites, letter-probe glyphs, adaptive-compare shapes, line geometry and procedural gridless vector scenes. The fixtures are correlated within a suite. They are not user preferences. Lower numbers are better, except "intact/cut ok" and "dots kept".

| Suite (tuning seeds 1–3) | Nearest | Faithful | Clean | Smooth | Adaptive |
| --- | ---: | ---: | ---: | ---: | ---: |
| Degraded sprites, mean error (144) | 0.1349 | 0.0187 | 0.0199 | 0.0357 | 0.0379 |
| Oracle colors, wrong px (27) | 2038 | 290 | 288 | 607 | 619 |
| Lettering on alpha, mask errors (90) | 963 | 518 | 517 | 390 | 398 |
| Opaque lettering, mask errors (90) | 963 | 576 | 653 | 253 | 306 |
| Shapes, mask errors (108) | 2356 | 809 | 925 | 351 | 323 |
| Lines intact / cuts kept (144 + 144) | 31 / 47 | 90 / 114 | 90 / 112 | 144 / 144 | 144 / 144 |
| Lines blank / ends missed | 16 / 160 | 6 / 84 | 6 / 96 | 0 / 0 | 0 / 0 |
| Vector, wrong px; dots kept of 71 (24) | 2728; 31 | 597; 37 | 557; 34 | 597; 37 | 601; 36 |
| Vector on alpha, wrong px; dots of 73 (24) | 2704; 21 | 451; 32 | 425; 29 | 451; 32 | 467; 32 |

| Suite (held-out seeds 201–203, new variants) | Nearest | Faithful | Clean | Smooth | Adaptive |
| --- | ---: | ---: | ---: | ---: | ---: |
| Degraded sprites, mean error (144) | 0.1029 | 0.0318 | 0.0332 | 0.0476 | 0.0502 |
| Oracle colors, wrong px (27) | 2253 | 551 | 537 | 726 | 690 |
| Lettering on alpha, mask errors (60) | 865 | 307 | 307 | 163 | 160 |
| Opaque lettering, mask errors (60) | 865 | 491 | 530 | 203 | 199 |
| Shapes, mask errors (108) | 2774 | 493 | 560 | 573 | 558 |
| Lines intact / cuts kept (840 + 840) | 300 / 336 | 465 / 585 | 465 / 585 | 791 / 797 | 791 / 797 |
| Lines blank / ends missed | 60 / 884 | 174 / 660 | 174 / 660 | 2 / 22 | 2 / 22 |
| Vector, wrong px; dots kept of 77 (24) | 2577; 26 | 1067; 33 | 1098; 26 | 854; 35 | 872; 35 |
| Vector on alpha, wrong px; dots of 74 (24) | 2471; 18 | 625; 30 | 579; 24 | 484; 31 | 486; 31 |

Adaptive wins and losses against Smooth, per case:

| Suite | Tuning | Held-out |
| --- | ---: | ---: |
| Sprites | 47 / 61 | 49 / 64 |
| Colors | 9 / 8 | 9 / 8 |
| Opaque lettering | 5 / 19 | 10 / 9 |
| Shapes | 29 / 15 | 26 / 34 |
| Vector | 8 / 9 | 10 / 11 |

Adaptive left no output blank where Smooth did not, in either run.

Adaptive sealed 24 openings in the tuning shapes and 6 in the held-out shapes. Smooth sealed none. Nearest sealed 366 and 148.

## Gallery without ground truth

**OBSERVED, local-only, not rights-cleared.** The gallery has 407 conversions from 58 local style-study images, the local showcase fixtures and the 3 bundled app samples. Targets are 16, 24, 32, 48 and 64 on the long side, plus the proportional size, with contain fit, automatic colors and no background removal. The images are not tracked or named here.

- **Blobs kept**: small high-contrast source features that are still visible.
- **Isolated**: the subset of those features with no other feature within 3 output pixels.
- **Edge F1**: output edges compared with area-mean edges.
- **Fidelity**: mean OKLab distance from the area mean.
- **IoU**: silhouette overlap, transparent sources only.
- **Noise px**: Clean's q4 noise orphans.

| All 407 | Nearest | Faithful | Clean | Smooth | Adaptive |
| --- | ---: | ---: | ---: | ---: | ---: |
| Blobs kept | 95.7% | 97.8% | 94.2% | 99.5% | 99.0% |
| Isolated features kept (of 2571) | 2413 | 2504 | 2365 | 2541 | 2529 |
| Edge F1 | 0.473 | 0.552 | 0.516 | 0.553 | **0.569** |
| Fidelity | 0.0868 | 0.0808 | 0.0966 | 0.0825 | 0.0822 |
| Silhouette IoU | 0.698 | 0.931 | 0.926 | 0.917 | 0.912 |
| Colors | 711 | 25.3 | 21.6 | 34.6 | 23.7 |
| Noise px | 128 | 58 | 9.9 | 68.1 | 42.1 |

| 300 with no grid | Smooth | Adaptive | 107 with a grid | Smooth | Adaptive |
| --- | ---: | ---: | --- | ---: | ---: |
| Blobs kept | 99.5% | 99.0% | Blobs kept | 99.4% | 99.0% |
| Isolated kept | 1858/1880 | 1846/1880 | Isolated kept | 683/691 | 683/691 |
| Edge F1 | 0.495 | 0.516 | Edge F1 | 0.716 | 0.719 |
| IoU | 0.856 | 0.853 | IoU | 0.926 | 0.920 |
| Colors | 22.2 | 20.3 | Colors | 69.5 | 33.5 |
| Noise px | 60.1 | 35.3 | Noise px | 90.5 | 61.2 |

Distinctness:

- Adaptive differs from Smooth in 10.8% of pixels and from Clean in 19.8%. On images without a grid the figures are 12.4% and 17.9%.
- Adaptive's output was unique among the target-size styles in 392 of 407 conversions, and in all 300 conversions without a grid.
- All five target-size styles were mutually distinct in 88 conversions.
- Smooth's fallback ran in 11 conversions, all near-native-size grid images.

Edge F1 against Smooth: 282 wins and 108 losses. Blobs kept against Smooth: 2 wins and 46 losses, by 1–9 blobs.

**OBSERVED, visual review.** Contact sheets cover 80 images at 16–64 px.

- Adaptive is visibly flatter and tidier than Smooth on paintings, photos and AI illustrations.
- It keeps outlines, eyes and thin structures. On one sample, Clean drops the lighthouse tower and Adaptive keeps it.
- It flattens fine texture that Smooth keeps as speckle, such as fur and food detail.

## Worst remaining failures

**OBSERVED.**

1. **Texture specks merged away.** In dense textured scenes Adaptive keeps 2–9 fewer small blobs than Smooth. The worst case kept 82 of 87 blobs at 32 × 48, and a tile atlas kept 463 of 472 at 64 × 64. This is the design trade-off: texture specks merge into their surroundings. A speck that is meaningful in a busy area can be lost.
2. **Sealed openings.** Adaptive sealed 24 of 108 tuning shapes and 6 of 108 held-out shapes. Smooth sealed none. A one-pixel transparent hole is cheaper to merge than to keep when the coverage step is weak.
3. **Opaque lettering on tuning seeds.** Adaptive scored 306 against Smooth's 253, losing 19 cases and winning 5. Merging can thicken strokes. On held-out seeds Adaptive scored 199 against 203 (10 wins, 9 losses).
4. **Grid images.** On exact or approximate pixel art, Adaptive is no better than Smooth on ground truth, and Faithful and Clean beat it clearly. Its palette is still smaller there.
5. **The two held-out blank lines** are Smooth's own: Adaptive keeps Smooth's ridge cells. Raster reduction does not fix them.

## Timing

**OBSERVED, local machine, single process, Node 24.22.1.**

| Case | Smooth | Adaptive |
| --- | ---: | ---: |
| 1024 px source to 64 px, `convert` | 246–443 ms | 323–511 ms |
| Adaptive labeling stage alone, 384 px gallery image to 64 px | 43 ms median (Smooth stage) | 103 ms median, 327 ms max |
| Same at 128 px | | 391 ms median, 1668 ms max |
| Gallery conversions, median / max | 72 / 416 ms | 110 / 540 ms |

`editorCandidates` with all six styles took 459–1023 ms at 1024 → 64. Cost grows with output pixels × palette size. The 2²⁴-entry budget caps memory at 64 MiB.

## Checks

**VERIFIED, December 13, 2026.**

- `adaptive-parity.mjs` (at `46c27ff`) loads the engine at `719a31f` from Git. It compares 24 procedural sprites, clean and degraded, plus every fifth local style-study image (36 images) at 3 widths × 3 option sets. All 1296 Nearest, Faithful, Clean and Smooth outputs and their reports (excluding timings) were identical, as were every recommendation and the `convertCandidates` aliases and hashes. Original's identity path is untouched. Without `--dir` it runs the 24 procedural images (864 outputs).
- `adaptive.test.js` (at `46c27ff`) covers:
  - determinism;
  - exact size for every fit;
  - binary alpha;
  - color limits and supplied palettes;
  - thin lines never blank, with both ends and a cut kept;
  - noise flattening, with the dot kept;
  - transparency;
  - the fallback;
  - editor-only routing.
- `npm test`, `npm run check` and `npm run bench -- --seeds 1` passed. The committed and showcase ratchets held.

## Reproduce

These commands ran on the review branch (`bc90da8`). The scripts were removed along with the code. To rerun them, use the [final section](#reproduce-1).

```sh
cd prototype
npm test -- --no-file-parallelism
npm run check
npm run bench -- --seeds 1
node scripts/adaptive-parity.mjs
node scripts/adaptive-eval.mjs gt
node scripts/adaptive-eval.mjs gt --holdout
node scripts/adaptive-eval.mjs gallery --sheets --local <path to .local>
```

The eval runs at most 8 low-priority child processes (6 by default). `gallery` needs local images under `<local>/style-study` and `<local>/fixtures/showcase`; the bundled app samples are always included. `--sheets` writes contact sheets to `<local>/adaptive-sheets/`.

## Challenge

**CODE-DERIVED.** The review variant starts from Smooth's labels. It fixes the complete alpha mask, including the mask after explicit background removal. A candidate label must lie within 0.12 toe-OKLab of the original Smooth label, with chroma weighted twice. Anchoring the veto to the original label prevents drift between sweeps. Ridge and dither locks still apply. The color veto is a bound on recoloring. Low-contrast opaque shapes can still change.

**OBSERVED, local-only, not rights-cleared.** One reviewer assessed randomized, unlabeled pairs against the source. Each pair was judged once for silhouette, readable details, separable forms and coherent colors. A tie means no meaningful preference at the sheet scale. Each gallery and showcase source was assessed at 48 px on the long side. The two generated sprites were assessed at 64, 48 and 32 px. The 24 live images used the 20 recorded target sizes and 64 px on the long side for the four unrecorded sizes. The sheets use nearest-neighbor enlargement for the outputs.

| Group | Better / worse / tied vs Smooth | Better / worse / tied vs Clean | Pixels changed vs Smooth / Clean |
| --- | ---: | ---: | ---: |
| Gallery, 58 | 24 / 18 / 16 | 39 / 17 / 2 | 12.4% / 16.5% |
| Showcase, 18 | 4 / 2 / 12 | 8 / 7 / 3 | 4.8% / 40.6% |
| Two generated sprites, six sizes | 2 / 1 / 3 | 2 / 3 / 1 | 2.4% / 21.6% |
| Live set, 24 | 6 / 5 / 13 | 19 / 2 / 3 | 4.9% / 51.4% |

**OBSERVED, local-only, not rights-cleared.** Across 407 multi-size conversions, the variant differed from Smooth on 7.0% of pixels and from Clean on 17.6%. It produced a unique output 388 times. On the 300 no-grid conversions the differences were 8.4% and 14.7%, with 299 unique outputs. Against the original Adaptive and Smooth respectively, small-feature retention was 99.4% vs 99.0% and 99.5%, edge F1 was 0.575 vs 0.569 and 0.553, and noise was 48.7 vs 42.1 and 68.1 pixels per conversion. Isolated feature retention was 2538/2571 vs 2529 and 2541. Silhouette IoU matched Smooth at 0.917. The original Adaptive lost small features against Smooth on 46 conversions, with a maximum loss of nine. The guarded variant lost small features on nine conversions, with a maximum loss of two.

**OBSERVED.** Tuning and held-out use the original fixtures. The fresh run uses sprite and color seeds 617, 941 and 2803, different glyph render phases, 48 new vector illustrations, and 108 doorway, slit, loop and enclosed-counter variants. Values are original Adaptive / guarded Adaptive / Smooth.

| Metric | Tuning | Held-out | Fresh |
| --- | ---: | ---: | ---: |
| Shape holes sealed | 24 / 0 / 0 | 6 / 0 / 0 | 0 / 0 / 0 |
| Shape mask errors | 323 / 355 / 351 | 558 / 573 / 573 | 1141 / 1118 / 1118 |
| Opaque lettering mask errors | 306 / 253 / 253 | 199 / 203 / 203 | 316 / 299 / 299 |
| Alpha lettering mask errors | 398 / 390 / 390 | 160 / 163 / 163 | 536 / 561 / 561 |
| Degraded sprite mean error | 0.0379 / 0.0362 / 0.0357 | 0.0502 / 0.0476 / 0.0476 | 0.0634 / 0.0587 / 0.0584 |
| Opaque vector dots kept | 36 / 37 / 37 | 35 / 35 / 35 | 30 / 30 / 30 |
| Alpha vector mask errors | 103 / 107 / 107 | 98 / 102 / 102 | 76 / 108 / 108 |

The loss rule requires a drop of more than 0.03 in emSnap together with worse mean ΔE, within-12 share or G8 recall. Glyph and shape metrics use binary masks. Across sprites, oracle colors, glyphs, shapes and vector scenes, the guarded variant failed the rule against the author in 32 tuning, 36 held-out and 38 fresh cases. Against Smooth the original Adaptive had 32, 29 and 55 losses. The guarded variant had three, zero and two. The separate strand checks matched Smooth throughout. The guarded variant also kept all 71 fresh passages Smooth kept connected to the border.

**OBSERVED.** A narrower color veto with a wider shift allowance protected one-cell holes and straight narrow corridors in a two-tone mask. On tuning shapes it reduced errors from 355 to 339 while keeping the number of sealed holes at zero. It still had 20 loss-rule regressions against the author and two against Smooth on those shapes. It was rejected.

**OBSERVED.** Initializing from the author's data picks under the narrower topology veto reduced shape mask errors to 273 and 535 on the original tuning and held-out splits, with zero sealed holes and zero loss-rule regressions against the author on shapes. It was rejected after 15 held-out shape regressions and 14 tuning opaque-lettering regressions against Smooth. A second experiment allowed alpha flips that preserved local foreground and background connectivity. It retained the author's alpha lettering gains, and introduced five tuning and two held-out alpha-lettering losses against Smooth.

**OBSERVED, local-only, not rights-cleared.** To test a flatter style, neighbor weight rose from 0.35 to 0.62 and the dense-texture contrast constant from 0.15 to 0.18. Mean noise fell from 48.7 to 46.6 pixels on the 407 conversions. A second blind gallery pass gave 23 better, 20 worse and 15 tied against Smooth, and 40 better, 18 worse and zero tied against Clean. The stronger flattening left the procedural loss-rule counts unchanged on the fresh shape, glyph and vector suites. The review retained the lower weight.

**VERIFIED.** All 1,620 outputs across the five existing styles were byte-identical to `9a5cfc1`, with matching stable reports, recommendations and `convertCandidates` hashes. The 18 engine test files, committed and showcase ratchets, and type checks passed. The app's type check passed. The app test run exposed the pending Adaptive integration, with four candidate-count assertions and one warning-copy assertion failing.

**OBSERVED, mixed procedural and local-only, not rights-cleared.** The full seed-1 benchmark finished all 906 cases with zero conversion or candidate errors. The headline recoverable-cell snapped score was 0.9874 and the recommended score was 0.9763, with zero false grid detections across its four gridless controls.

**OBSERVED.** Five warm 1024 → 64 px conversions took 570–715 ms on a procedural textured scene. Two additional procedural texture and palette stress runs peaked at 500 ms and 348 ms. All six editor candidates on the textured scene took 721–984 ms. **OBSERVED, local-only, not rights-cleared.** Five warm 1024 → 64 px conversions took 210–446 ms on a generated sprite. All six editor candidates took 339–519 ms.

Run the author and guarded comparisons for each split. Use `--holdout` or `--fresh` on both commands for the two unseen sets.

```sh
cd prototype
node scripts/adaptive-eval.mjs gt --adaptive-rev ede5afd --records ../.local/adaptive-author.json
node scripts/adaptive-eval.mjs gt --records ../.local/adaptive-guarded.json --against ../.local/adaptive-author.json
```

**INFERRED.** The strongest use is flattening noisy, gridless illustrations and photos while retaining small shapes. The blinded preferences show a modest benefit over Smooth on these inputs and a clearer difference from Clean. The style remains an experiment because it fails the per-case regression gate.

## Final re-measurement after D80–D90

December 13, 2026 · Engine 0.14.19 (constants 49) on the final Smooth and Clean (D80–D89) and Faithful phase alignment (D90) · Node 24.22.1 · Measured at commit `46c27ff` on branch `t3/adaptive-on-final-smooth`

**Verdict: not shipped. No code kept.** After the merge onto `aab9f37`, Adaptive changed 1.4–4.1 % of pixels relative to the new Smooth on the real AI-image sets. At contact-sheet scale it could not be told apart from Smooth. Variants that flattened enough to look different deleted small features and broke subjects. Its only ground-truth win, on flat-colour vector illustrations, amounts to 3–6 pixels per image.

**Purpose tested.** "For busy, speckled AI art and illustrations: it merges stray specks into flat colour areas like Clean, but keeps the eyes, highlights and thin lines that Clean can drop." The new Smooth already keeps those features (98–100 %). It also leaves less speckle than the Smooth the challenge compared against. That leaves no visible job for a sixth style.

**CODE-DERIVED.** The merge ran Adaptive on the new Smooth working image with the same D80/D84 footprint blend (`smoothCells(…, blend)`) and the same `clean(cells, continuous)` pass. Across nine settings, `adaptive-parity.mjs` found the other five styles byte-identical to `aab9f37`. The first run produced 1,305 outputs from 24 procedural images and every fifth `live` image. The second produced 1,215 from the same procedural images and every fifth `codex-live` image. Reports matched once the engine version was excluded.

### Distinctness and quality without ground truth

**OBSERVED, local-only, not rights-cleared.** Every conversion was a proportional stretch, measured with `scripts/adaptive-final.mjs`. The gallery has 318 conversions at 24, 32, 48 and 64 px on the long side: the four bundled samples, 22 local showcase sheets and 54 local photos. The AI corpora have 230 conversions at 32, 48 and 64 px: `live` (24 images), `live2` (40) and `codex-live` (13). Two outputs count as different at a pixel when they differ by more than 0.05 OKLab or in binary alpha. Outline survival counts dark (L ≤ 0.3) source pixels on the alpha boundary whose output pixel stays dark. Halo counts boundary pixels with a mixed ink-to-fill colour. Area error against the area average was not used, because it rewards mud.

| Gallery, 318 | Faithful | Clean | Smooth | Adaptive |
| --- | ---: | ---: | ---: | ---: |
| Small features kept | 96.4 % | 81.0 % | 98.2 % | 98.1 % |
| Isolated features kept (of 2,299) | 2,204 | 1,870 | 2,240 | 2,233 |
| Edge F1 | 0.556 | 0.539 | 0.556 | 0.575 |
| Colours | 24.7 | 16.0 | 32.5 | 23.4 |
| Noise orphans, px | 41.9 | 5.3 | 53.2 | 40.8 |
| Orphans, px | 88.0 | 17.8 | 110.5 | 84.4 |
| Outline survival (cutouts) | 0.398 | 0.464 | 0.438 | 0.442 |
| Halo px (cutouts) | 2.13 | 0.63 | 2.80 | 2.75 |
| Adaptive differs from it | 12.0 % | 25.0 % | 7.0 % | – |

| AI corpora, 230 | Faithful | Clean | Smooth | Adaptive |
| --- | ---: | ---: | ---: | ---: |
| Small features kept | 96.2 % | 91.7 % | 99.7 % | 99.6 % |
| Isolated features kept (of 1,790) | 1,674 | 1,624 | 1,776 | 1,774 |
| Edge F1 | 0.658 | 0.622 | 0.690 | 0.695 |
| Colours | 24.0 | 21.0 | 31.7 | 24.8 |
| Noise orphans, px | 59.4 | 7.1 | 81.7 | 59.7 |
| Orphans, px | 121.9 | 24.1 | 159.6 | 119.5 |
| Outline survival (cutouts) | 0.554 | 0.561 | 0.583 | 0.579 |
| Halo px (cutouts) | 0.54 | 0.31 | 0.58 | 0.62 |
| Adaptive differs from it | 14.9 % | 17.6 % | 3.4 % | – |

Per set, Adaptive differed from Smooth on 2.8 % of pixels in the samples, 3.2 % in the showcase sheets and 8.5 % in the photos. It differed by 3.5 % in `live`, 4.1 % in `live2` and 1.4 % in `codex-live`. Its output equalled Smooth's in 28 of the 548 conversions. In 8 of those it had fallen back to Smooth. The challenge measured 4.8 % on the showcase and 4.9 % on the live set against the old Smooth. Across the AI corpora Adaptive beat Smooth on noise in 156 conversions and lost in 15. On small features it lost 6 and never won. On outline survival it won 4 and lost 9, and on halo it won 1 and lost 8.

**OBSERVED, local-only, not rights-cleared, single viewer, unblinded.** On labeled sheets of all 80 gallery images and 77 AI images, Adaptive and Smooth looked the same at 3–6× zoom. The lower noise count shows up as a few single pixels, mostly in busy scenes, where both styles remain dense texture. Clean posterizes photos and busy scenes into dark, muddy areas. At 32 px it also lost both eyes of a generated character that Smooth and Adaptive kept. Faithful at 32 px did the same. The blind sheets below have not been rated yet.

### Per-case loss rule against the new Smooth

**OBSERVED, procedural.** `adaptive-eval.mjs gt` with records. The D40/D48 rule counts a case as worse when emSnap falls by more than 0.03 and mean ΔE, within-12 or G8 recall also gets worse.

| Split | Better | Worse | Worse cases | Better cases |
| --- | ---: | ---: | --- | --- |
| Tuning | 6 | 3 | oracle colours 1, shapes 2 | opaque vector 6 |
| Held-out | 3 | 0 | – | opaque vector 3 |
| Fresh | 6 | 2 | sprites 1, oracle colours 1 | opaque vector 6 |

The challenge counted 3 / 0 / 2 losses against the old Smooth, so the gate result is the same. Lines stayed at 144/144 intact and cut, with no new blanks and no sealed holes. The one class with a clean win is opaque, gridless flat-colour vector illustrations: 15 better and 0 worse across the three splits. Wrong region pixels fell from 859 to 724, 1,186 to 1,106 and 1,023 to 918 over 24 images per split. That is 3–6 pixels in a 1,000–2,000-pixel image, removed from anti-aliased shape edges. Those edges are only just visible at 6× zoom. Transparent vector scenes, lettering and degraded sprites showed no difference or slight losses.

### Sharpening attempts

**OBSERVED, local-only, not rights-cleared.** These variants ran on the tuning images: `live`, the samples and the showcase sheets, 136 conversions at 32–64 px. Each kept Smooth's alpha. They changed the neighbour weight λ, the colour-move veto, or capped the Auto palette at k colours. Smooth had 99.6 noise px and 42.2 colours, and Clean had 9.9 noise px and 25.8 colours.

| Variant | Noise px | Colours | Small features kept | Feature losses vs Smooth | Differs from Smooth |
| --- | ---: | ---: | ---: | ---: | ---: |
| Merged (λ 0.35, veto 0.12) | 74.7 | 29.6 | 99.6 % | 1 | 3.3 % |
| λ 0.6, veto 0.2 | 62.3 | 29.2 | 99.3 % | 7 | 4.8 % |
| λ 1.0, veto 0.3 | 56.0 | 29.0 | 99.1 % | 10 | 5.9 % |
| k 16 | 50.7 | 16.7 | 99.3 % | 12 | 8.2 % |
| k 16, λ 0.6, veto 0.2 | 43.4 | 16.6 | 99.2 % | 16 | 9.6 % |
| k 12, λ 1.0, veto 0.3 | 33.9 | 13.8 | 98.1 % | 26 | 14.6 % |
| λ 1.5, no veto, texture 8 | 9.7 | 23.1 | 76.5 % | 100 | 19.4 % |

Each step toward a flatter look lost more of the features that justify the style. At λ 1.0 with a 0.3 veto, sheets still matched Smooth. A 12-colour cap merged the lighthouse sample's yellow sun into the peach sky and its red stripes into pink. With the veto off, noise reached Clean's level, but feature retention fell below Clean's. A gold key became a dark brown blob. No variant earned a held-out run, because none passed on the tuning images.

### Checks

**VERIFIED** at `46c27ff`: `npm run check` and the engine tests passed: 21 files, 440 passed and 2 expected failures. With Adaptive in `editorCandidates`, the app tests failed in the same five places the challenge reported: four candidate-count assertions in `parity.test.js` and the unmapped warning in `copy.test.js`. Because Adaptive does not ship, the app was not wired.

**OBSERVED, mixed procedural and local-only, not rights-cleared.** At `46c27ff`, `npm run bench -- --seeds 1` finished all 906 cases with zero errors. The headline was emSnapRec 0.9874 and recommended 0.9763, the same as `aab9f37`. The false-grid rate on the four gridless controls was 0.

**OBSERVED, mixed procedural and local-only, not rights-cleared.** `style-judge.mjs --engine current=. --engine old=git:aab9f37 --jobs 6` scored 3,760 cases: 3,361 with ground truth and 399 raster, on tuning seeds 101–112. The five existing styles produced bytes identical to `aab9f37` in every case.

| Style judge | Smooth | Adaptive |
| --- | ---: | ---: |
| Ground-truth emSnap | 0.793 | 0.760 |
| Ground-truth edge F1 | 0.930 | 0.915 |
| Ground-truth G8 recall | 0.822 | 0.809 |
| Raster feature survival | 93.7 % | 93.4 % |
| Raster noise orphans | 90.3 | 63.7 |
| Raster palette | 34.7 | 24.5 |

Averaged over all trials, Adaptive and Smooth differed on 1.60 % of pixels. That made them the closest pair in the editor; Faithful and Clean differed on 2.56 %. With Adaptive added, the share of trials where every pair of styles differed on at least 1 % of pixels fell from 16.8 % to 10.0 %.

### Blind sheets for a later independent review

**OBSERVED, local-only, not rights-cleared.** Machine-local, never tracked. `.local/adaptive-final/blind-review/` holds one sheet per image. Each row shows the source and then Smooth, Clean and Adaptive in a per-row order from a fixed hash of the row id. The keys are stored in a separate folder. The reviewer instructions are in that folder's `INDEX.md`.

### Reproduce

The engine code was removed after this measurement. Commit `46c27ff` was never published, so this page is the record. With that code the commands were:

```sh
cd prototype
node scripts/adaptive-parity.mjs --dir <local>/live
PIXILATE_LOCAL=<local> node scripts/adaptive-final.mjs --sheets
PIXILATE_LOCAL=<local> node scripts/adaptive-final.mjs --sizes 32,48,64 --set live=<local>/live --set live2=<local>/live2 --set codex=<local>/codex-live --sheets
node scripts/adaptive-eval.mjs gt --records <out>/tuning.json
node scripts/adaptive-eval.mjs gt --holdout --records <out>/holdout.json
node scripts/adaptive-eval.mjs gt --fresh --records <out>/fresh.json
```

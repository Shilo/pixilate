# Style validation, December 13, 2026

**Decision.** Keep Original, Nearest, Faithful, Clean and Smooth in their current order. Use the narrow recommendation safeguard in 0.14.10. Keep Adaptive in research. See the [algorithm reference](../algorithm-reference.md) and [paper review](content-adaptive-downscaling.md).

## Side-by-side editor outputs

**VERIFIED method.** Node 24.22.1. Run from prototype with Git history containing 887e3e3 (0.14.6, before the new Clean passes). The [matrix](../../prototype/scripts/style-matrix.mjs) loads that engine directly from Git, compares dimensions and SHA-256 of decoded RGBA with 0.14.10, deduplicates sources within each group and repeats every twentieth current trial. Original is compared at source size. Every other output must reach the requested dimensions. The derived sizes use stretch fit and rounded source proportions. No color, grid or background override.

**OBSERVED.** Each trial is one source and size, with all five outputs compared between versions. Counts of changed pixels or distinct outputs measure differences, not preferences.

| Group | Sources | Trials | All five distinct | Clean changed | Recommendation changed |
| --- | ---: | ---: | ---: | ---: | ---: |
| Generated native and degraded sprites | 2,100 | 4,800 | 1,936 | 40 | 58 |
| Bundled PNG samples | 4 | 12 | 12 | 3 | 0 |
| Showcase crops | 20 | 120 | 93 | 1 | 0 |
| Gallery derivatives | 58 | 174 | 0 | 29 | 0 |
| Total | 2,182 | 5,106 | 2,041 | 73 | 58 |

Original, Nearest, Faithful and Smooth each matched their previous output in every matrix trial. Targeted dot tests below find changes outside this distribution. Across generated trials, outputs unique among the five occurred 4,800 times for Original, 4,486 for Nearest, 1,966 for Faithful, 2,533 for Clean and 3,634 for Smooth. Original's larger dimensions alone distinguish it. Faithful shares Smooth's resize when there is no grid, as happened throughout the gallery set. Identical output also occurs on exact recovery and when cleanup has nothing to do.

**OBSERVED, local-only, not rights-cleared.** The showcase and gallery rows use external material. The gallery set consists of 51 [OpenAI](https://openai.com/index/introducing-4o-image-generation/) and seven [Google DeepMind](https://deepmind.google/models/nano-banana/) page assets resized to at most 384 px per side. These include photographic material and possible reference inputs. They are neither verified raw model outputs nor a representative sample of AI pixel art. The private sets are excluded from version control.

**OBSERVED, local-only, not rights-cleared.** A separate archive check used six large inputs of mixed provenance and four pixel-art controls, at suggested dimensions when available and at 32 and 64 square. On 29 plain runs Clean changed three crops by one pixel each. Visual inspection found small corner or texture changes, with no clear basis to rank them. The independent audit including background removal and trim observed seven one-pixel Clean changes over 58 runs with no changes to automatic choices or scorer flag counts. These runs overlap and are excluded from the table. Automated quality flags persisted in both engines.

## Targeted regression checks

**OBSERVED.** On synthetic fixtures from [style-challenge](../../prototype/scripts/style-challenge.mjs), the raster path recovered 40 additional dark cells, lost none and missed 24 including low contrast, widely spaced and vertical pairs. Single dots, triples, specks and repeated marks showed no new promotions. Clean improved one opening case and tied 22, including unchanged misses. On 20 lettering trials, horizontal alignment alone scored 24 restored cells and one new error. The affected sample also shifted vertically. Estimating one translation of up to one cell per axis on the old output and applying it to both versions scored 25 recovered and zero lost. Both alignments are available. This measures glyph shape, not absolute position.

**OBSERVED.** Switching all weak grids to raster failed the per-case loss check. Comparing explicit routes on the weak subset of the committed, showcase and held-out matrices found seven, four and ten cases respectively. The committed fake-alpha case at index 60 fell from 0.300 to 0.096 palette-snapped match and mean color error rose from 0.701 to 0.905. A held-out simulated GPT case at index 55 fell from 0.750 to 0.318 (procedural seed 329, matrix seed base 932). The API route remains unchanged.

**OBSERVED.** The [line sweep](../../prototype/scripts/adaptive-lines.mjs) tests whether one line spans both ends or two pieces retain a deliberate cut. A blank mask has no pixels darker than 128. The new editor rule checks for a single opaque color in the initially recommended output. It skips explicit settings, direct wins and transparent silhouettes. Smooth must retain multiple opaque colors and differ at two or more pixels by at least 0.05 OKLab. High-contrast noise can still qualify.

| Trial | 0.14.6 | 0.14.10 |
| --- | ---: | ---: |
| 4× complete lines / 72 | 62 | 65 |
| 4× preserved cuts / 72 | 68 | 68 |
| 4× blank masks / 144 | 3 | 0 |
| New 5× complete lines / 420 | 297 | 380 |
| New 5× preserved cuts / 420 | 381 | 382 |
| New 5× blank masks / 840 | 86 | 2 |

Neither sweep introduced a join across a cut. The 5× trials vary seven slopes, five offsets, four widths and three contrasts. Even Smooth alone leaves two blank masks there.

## Local Adaptive

**OBSERVED.** The [local experiment](../../prototype/scripts/adaptive-local.mjs) asks whether isolated bends can be corrected using nearby source evidence while preserving tips, holes and connectivity. It starts from Smooth. It is distinct from the iterative kernel reference, which can move sampling centers across the whole image.

On 72 shape trials the local rule reduced Smooth's 345 mask errors to 331, improving 13 images and worsening three. Skipping closed contours removed those losses on that set, but a new 108-case set still lost one pixel on a noisy arrow. Disabling removals as well cut that risk and discarded most gains. The first two sets informed those guards. The angle and random sets are additional challenges.

| Opaque masks | Trials | Clean errors | Smooth errors | Raw Adaptive errors | Local additions on open shapes | Better / tied / worse vs Smooth |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Initial bends | 72 | 445 | 345 | 312 | 340 | 3 / 69 / 0 |
| Additional shapes | 108 | 785 | 502 | 370 | 489 | 10 / 98 / 0 |
| Angle sweep | 240 | 1,165 | 1,165 | 1,010 | 1,165 | 0 / 240 / 0 |
| Seeded paths | 288 | 1,819 | 1,649 | 1,563 | 1,648 | 1 / 287 / 0 |

**INFERRED.** Raw Adaptive often improves total shape error while losing important endpoints. On the 288 paths it missed 124 endpoints and split 98 components versus zero missed endpoints and 31 splits for Smooth. The conservative alternative only improved one of 528 fresh angle and path trials. Neither establishes a predictable new user choice. Future work should test color and transparency with annotated endpoints, counters and cuts on independent sprites before adding an option.

## Reproduction

Run each command sequentially at below-normal priority. The optional gallery command takes a local directory of PNGs. Use Node 24.22.1.

~~~sh
node scripts/style-matrix.mjs generated
node scripts/style-matrix.mjs ../app/public/samples
node scripts/style-matrix.mjs showcase
node scripts/style-matrix.mjs <gallery-directory>
node scripts/style-challenge.mjs
node scripts/style-challenge.mjs --horizontal
node scripts/adaptive-lines.mjs
node scripts/adaptive-lines.mjs --extra
node scripts/adaptive-local.mjs --held-out
node scripts/adaptive-local.mjs --held-out --open-only
node scripts/adaptive-local.mjs --extra --open-only
node scripts/adaptive-local.mjs --held-out --open-only --add-only
node scripts/adaptive-local.mjs --extra --open-only --add-only
node scripts/adaptive-local.mjs --angles --open-only --add-only
node scripts/adaptive-local.mjs --random --open-only --add-only
~~~

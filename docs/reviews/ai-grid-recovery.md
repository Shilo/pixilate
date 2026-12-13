# AI grid recovery, December 13, 2026

**Status: not accepted under the engine acceptance rule.** Engine 0.15.0 on branch `t3/recover-drifting-ai-grids` adds a drift fallback to grid detection ([decision D-drift](../planning/prototype-algorithm-design.md#deviations)). On real AI images it recovers a grid in most cases where 0.14.12 reported a weak grid or none, and the size it recovers agrees with human raters more often. The committed and showcase ratchets hold. On held-out synthetic seeds, however, some cases get worse under the per-case loss rule: 4 of 902 on seed 1 and 12 of 902 on seed 2, against 10 and 14 that get better. [AGENTS.md](../../AGENTS.md) accepts an engine change only when no case gets worse, so merging needs an owner decision. See [Faithful](../algorithm-reference.md#3-faithful).

## What changed

**CODE-DERIVED.** AI pixel art usually draws blocks whose size is nearly constant but whose position slips across the image. The whole-image spectrum then smears, and the spectral detector reports weak or none. The fallback measures the block size from the autocorrelation of each row's and column's edges, which keeps every line's own phase. It places cuts on that lattice, adds band cuts that follow the slip, and accepts the result as a grid only under contrast, purity, step, cell-count and edge-density gates. It stays off for smooth (bilinear or bicubic) upscales, judged by the pipeline's existing ramp evidence. It never overrides the 1:1 verdict, and when it agrees with a weak spectral lattice within one cell it only promotes that lattice. Details are in [the detector design](../planning/prototype-algorithm-design.md#approximate-grid-detector), step 13.

## Method

**CODE-DERIVED.** [ai-grid-eval](../../prototype/scripts/ai-grid-eval.mjs) runs this engine and an unpacked copy of 0.14.12 (commit 9a5cfc1) on every image in a folder. For each image it records the grid class and recovered size, then scores block fidelity. Each output at its recovered size is expanded back through its own cuts, including band cuts, and compared with the source. The score is the mean over pixels that are opaque in either image of min(ΔE OKLab, 0.25), and an alpha mismatch costs 0.25. Lower is better. Fidelity falls as the cell count rises, so it compares methods fairly only at equal counts. Smooth is scored at the same size as the new Faithful. When 0.14.12 found no grid, its Faithful style was the raster output, so "before" is that output at the new size. The clean-room [Pixel Snapper reference](../../prototype/test/reference-tools.js) chooses its own size and is listed for context. Contact sheets show the source, 0.14.12 Faithful, the new Faithful, Smooth and Pixel Snapper for the whole image, the busiest detail at the recovered size, and the size the image was requested at.

**Ground truth.** Two independent visual raters measured approximate cell sizes on every image, with low to high confidence. "Rater cell ±5 %" means the recovered cell (image size divided by count) is within 5 % of either rater on both axes. Only two images have exact consensus counts, one per batch, with both raters at high confidence.

**OBSERVED, local-only, not rights-cleared.** The images are AI generations from a pixel-art prompt list, kept outside the repository. Development used a tuning batch of 24 images (T01 to T24) and a second batch of two (C01, C02). A held-out batch of 40 images (H01 to H40) was generated and rated after the first version (commit a051b2a) was fixed, and first evaluated with it. Three later fixes came from synthetic seeds and the tuning images, not from the held-out images: the smooth-upscale gate, the spectral-period preference, and the weak-lattice and 1:1 rules. The held-out batch was then run again, and the tables report that final run. Labels are local to this review.

## Summary

**OBSERVED, local-only, not rights-cleared.** 0.14.12 versus 0.15.0 at commit 70f6de6.

| Batch | Images | Grid before | Grid after | Rater cell ±5 % before | After | New Faithful better than Smooth at equal size |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Tuning | 24 | 9 | 23 | 12 | 19 | 22 of 23 |
| Held out | 40 | 14 | 30 | 18 | 23 | 34 of 34 |
| Second batch | 2 | 0 | 2 | – | – | 2 of 2 |

The exact consensus image in each batch keeps its count: T09 stays 156 × 156 and H06 stays 64 × 64. No image that 0.14.12 classified as a grid changed. On the held-out batch, 0.15.0 newly recovers a grid at the raters' size on H07, H22, H29, H37 and H39, which 0.14.12 left without a grid. It corrects the size on H27 and promotes weak grids on H11, H18, H25 and H40, keeping agreement. H05, H17 and H32 go from none to a size the raters do not support: cells 6 % finer than the nearer rater, twice the true size, and 26 % coarser. H15 moves from a weak grid at the raters' size to cells 8 % too coarse, and H23 trades its agreeing axis for the other. Detection still reports none on H09, H10, H16, H30, H35 and H38, where the raters disagree with each other or measure cells of 2.5 to 5.5 px.

## Visual review

**OBSERVED, local-only, not rights-cleared.** Sheets were inspected at full size, judged as a pixel artist would.

- **Clear gains.** On T05, T14, T21, H07, H22 and H39, 0.14.12 had no grid. The new Faithful has continuous one-cell outlines, intact one-cell eye highlights and clean color runs, while Smooth at the same size scatters pale specks along edges. On H27, the weak 0.14.12 lattice broke a short word into fragments, and the new lattice renders every letter.
- **Mixed-resolution sources.** H29 matches the raters' cell, but the source draws a letter with strokes thinner than a cell. The block output loses the letter, while Pixel Snapper's finer lattice keeps it, and Smooth garbles it.
- **Doubled cells.** On H17, a font sheet, and C02, a character, the lattice is twice the true cell. Strokes break and small features such as irises disappear, and Pixel Snapper's finer lattice is clearly better. Neither the autocorrelation half-period score nor within-cell uniformity separates these from correct images (see rejected experiments).
- **Soft sources.** H15 has semi-transparent soft details and no hard grid. Every method is approximate there.
- **Requested size.** Reductions from the recovered size to the much smaller size in the prompt (for example 36 to 16 cells) are rough for every method, and the new Faithful does not fix that.
- **T04.** The cell is slightly tall (41 × 44 for a nearly square subject), and a 32 × 32 export pads the sides.

## Per-image results

**OBSERVED, local-only, not rights-cleared.** Fidelity is the block-fidelity error above. "Before" is 0.14.12 Faithful, or its raster output at the new size when it had no grid. Pixel Snapper's size is its own.

### Tuning batch

| Image | Before | After | Rater cell ±5 % (before → after) | Fidelity before | After | Smooth | Pixel Snapper |
| --- | --- | --- | --- | ---: | ---: | ---: | --- |
| T01 | grid 35×35 | grid 35×35 | yes → yes | 0.031 | 0.031 | 0.046 | 36×36, 0.032 |
| T02 | grid 43×43 | grid 43×43 | yes → yes | 0.006 | 0.006 | 0.014 | 43×43, 0.006 |
| T03 | weak 35×35 | grid (drift) 35×35 | yes → yes | 0.056 | 0.056 | 0.098 | 38×39, 0.053 |
| T04 | weak 50×51 | grid (drift) 41×44 | no → yes | 0.017 | 0.015 | 0.063 | 49×50, 0.014 |
| T05 | none | grid (drift) 82×83 | – → yes | 0.112 | 0.063 | 0.112 | 146×158, 0.049 |
| T06 | grid 68×97 | grid 68×97 | yes → yes | 0.010 | 0.010 | 0.032 | 67×100, 0.011 |
| T07 | weak 52×55 | grid (drift) 52×50 | one axis → yes | 0.037 | 0.035 | 0.061 | 59×58, 0.034 |
| T08 | grid 119×122 | grid 119×122 | yes → yes | 0.021 | 0.021 | 0.065 | 120×123, 0.020 |
| T09 | grid 156×156 | grid 156×156 | yes → yes | 0.021 | 0.021 | 0.020 | 157×157, 0.021 |
| T10 | none | grid (drift) 58×30 | – → yes | 0.045 | 0.010 | 0.045 | 23×13, 0.055 |
| T11 | grid 212×215 | grid 212×215 | no → no | 0.039 | 0.039 | 0.071 | 216×220, 0.050 |
| T12 | grid 64×64 | grid 64×64 | yes → yes | 0.009 | 0.009 | 0.011 | 71×72, 0.009 |
| T13 | grid 134×73 | grid 134×73 | yes → yes | 0.026 | 0.026 | 0.064 | 139×71, 0.027 |
| T14 | none | grid (drift) 124×123 | – → yes | 0.044 | 0.030 | 0.044 | 157×156, 0.036 |
| T15 | weak 148×49 | grid (drift) 127×42 | no → yes | 0.042 | 0.046 | 0.081 | 208×68, 0.037 |
| T16 | none | grid (drift) 176×174 | – → yes | 0.052 | 0.027 | 0.052 | 184×193, 0.031 |
| T17 | weak 142×75 | grid (drift) 142×75 | yes → yes | 0.040 | 0.040 | 0.102 | 144×75, 0.046 |
| T18 | none | none | – → – | – | – | – | – |
| T19 | weak 72×106 | grid (drift) 63×99 | no → one axis | 0.031 | 0.032 | 0.087 | 83×123, 0.029 |
| T20 | grid 120×119 | grid 120×119 | yes → yes | 0.023 | 0.023 | 0.041 | 126×126, 0.021 |
| T21 | none | grid (drift) 174×108 | – → one axis | 0.123 | 0.036 | 0.123 | 228×162, 0.036 |
| T22 | weak 114×79 | grid (drift) 114×79 | yes → yes | 0.017 | 0.017 | 0.053 | 116×79, 0.021 |
| T23 | weak 254×167 | grid (drift) 251×167 | yes → yes | 0.049 | 0.042 | 0.071 | 256×169, 0.057 |
| T24 | weak 58×55 | grid (drift) 58×55 | one axis → one axis | 0.044 | 0.044 | 0.091 | 58×53, 0.047 |

### Held-out batch

| Image | Before | After | Rater cell ±5 % (before → after) | Fidelity before | After | Smooth | Pixel Snapper |
| --- | --- | --- | --- | ---: | ---: | ---: | --- |
| H01 | grid 40×35 | grid 40×35 | yes → yes | 0.019 | 0.019 | 0.116 | 38×37, 0.055 |
| H02 | grid 24×26 | grid 24×26 | yes → yes | 0.006 | 0.006 | 0.043 | 26×27, 0.005 |
| H03 | grid 64×42 | grid 64×42 | yes → yes | 0.026 | 0.026 | 0.089 | 65×43, 0.025 |
| H04 | grid 81×79 | grid 81×79 | yes → yes | 0.023 | 0.023 | 0.045 | 82×83, 0.027 |
| H05 | none | grid (drift) 108×106 | – → no | 0.082 | 0.042 | 0.082 | 125×127, 0.050 |
| H06 | grid 64×64 | grid 64×64 | yes → yes | 0.015 | 0.015 | 0.016 | 64×64, 0.017 |
| H07 | none | grid (drift) 123×119 | – → yes | 0.066 | 0.038 | 0.066 | 140×145, 0.047 |
| H08 | grid 103×106 | grid 103×106 | yes → yes | 0.026 | 0.026 | 0.070 | 102×105, 0.030 |
| H09 | none | none | – → – | – | – | – | – |
| H10 | none | none | – → – | – | – | – | – |
| H11 | weak 147×145 | grid (drift) 147×147 | yes → yes | 0.013 | 0.010 | 0.017 | 141×146, 0.012 |
| H12 | grid 208×202 | grid 208×202 | yes → yes | 0.041 | 0.041 | 0.089 | 209×207, 0.055 |
| H13 | grid 104×103 | grid 104×103 | no → no | 0.040 | 0.040 | 0.068 | 104×104, 0.047 |
| H14 | grid 106×107 | grid 106×107 | no → no | 0.070 | 0.070 | 0.098 | 229×224, 0.056 |
| H15 | weak 152×50 | grid (drift) 139×46 | yes → no | 0.049 | 0.049 | 0.095 | 395×133, 0.047 |
| H16 | none | none | – → – | – | – | – | – |
| H17 | none | grid (drift) 76×25 | – → no | 0.068 | 0.034 | 0.068 | 152×50, 0.026 |
| H18 | weak 281×158 | grid (drift) 281×158 | yes → yes | 0.033 | 0.033 | 0.035 | 286×163, 0.039 |
| H19 | grid 94×145 | grid 94×145 | yes → yes | 0.041 | 0.041 | 0.089 | 94×142, 0.032 |
| H20 | grid 45×47 | grid 45×47 | yes → yes | 0.011 | 0.011 | 0.039 | 49×51, 0.010 |
| H21 | weak 81×84 | weak 81×84 | yes → yes | 0.054 | 0.054 | 0.105 | 84×84, 0.048 |
| H22 | none | grid (drift) 79×79 | – → yes | 0.017 | 0.010 | 0.017 | 168×165, 0.009 |
| H23 | weak 129×66 | grid (drift) 130×63 | one axis → one axis | 0.032 | 0.022 | 0.079 | 127×62, 0.043 |
| H24 | weak 170×261 | weak 170×261 | yes → yes | 0.027 | 0.027 | 0.051 | 174×262, 0.029 |
| H25 | weak 192×128 | grid (drift) 192×124 | yes → yes | 0.052 | 0.043 | 0.119 | 197×132, 0.056 |
| H26 | weak 225×128 | weak 225×128 | no → no | 0.059 | 0.059 | 0.092 | 227×141, 0.062 |
| H27 | weak 92×61 | grid (drift) 85×54 | no → yes | 0.010 | 0.008 | 0.035 | 87×56, 0.011 |
| H28 | grid 159×99 | grid 159×99 | no → no | 0.074 | 0.074 | 0.102 | 160×100, 0.038 |
| H29 | none | grid (drift) 96×63 | – → yes | 0.075 | 0.048 | 0.075 | 180×127, 0.038 |
| H30 | none | none | – → – | – | – | – | – |
| H31 | weak 203×270 | weak 203×270 | no → no | 0.070 | 0.070 | 0.092 | 230×277, 0.078 |
| H32 | none | grid (drift) 96×63 | – → no | 0.091 | 0.055 | 0.091 | 247×161, 0.044 |
| H33 | weak 87×58 | grid (drift) 86×60 | no → no | 0.021 | 0.020 | 0.040 | 93×61, 0.020 |
| H34 | grid 120×110 | grid 120×110 | yes → yes | 0.021 | 0.021 | 0.045 | 118×109, 0.018 |
| H35 | none | none | – → – | – | – | – | – |
| H36 | grid 128×88 | grid 128×88 | yes → yes | 0.022 | 0.022 | 0.062 | 131×89, 0.026 |
| H37 | none | grid (drift) 170×108 | – → yes | 0.026 | 0.013 | 0.026 | 183×115, 0.013 |
| H38 | none | none | – → – | – | – | – | – |
| H39 | none | grid (drift) 124×139 | – → yes | 0.150 | 0.047 | 0.150 | 133×145, 0.054 |
| H40 | weak 117×130 | grid (drift) 120×128 | yes → yes | 0.041 | 0.039 | 0.104 | 121×131, 0.045 |

### Second batch (no ratings)

| Image | Before | After | Rater cell ±5 % (before → after) | Fidelity before | After | Smooth | Pixel Snapper |
| --- | --- | --- | --- | ---: | ---: | ---: | --- |
| C01 | weak 47×47 | grid (drift) 47×47 | – → – | 0.049 | 0.049 | 0.076 | 62×60, 0.046 |
| C02 | none | grid (drift) 48×50 | – → – | 0.112 | 0.070 | 0.112 | 93×92, 0.057 |

## Synthetic regression

**VERIFIED.** `npm test` passes, including the committed and showcase ratchets in [the regression gates](../../prototype/test/regression.test.js), with no baseline rewritten. A load-dependent timing assertion in the resample tests failed once while benchmarks ran concurrently and passed when the machine was idle. `npm run check` passes in prototype and app, and the app tests pass. [Drift tests](../../prototype/test/drift.test.js) cover a sheared lattice whose cuts slip up to 0.8 cells. Band cuts sample it at ≥ 99 % within 0.08 OKLab of the truth, above flat cuts, and Trim crops the band cuts with the lattice.

**OBSERVED, procedural plus local-only fixtures, not rights-cleared.** Per-case loss rule as applied here: a case is worse when snapped exact match drops by more than 0.03, G8 feature recall drops by more than 0.03, or mean ΔE rises by more than 0.01, against 0.14.12 on the same input.

| Matrix | Cases | Outputs changed | Better | Worse |
| --- | ---: | ---: | ---: | ---: |
| Seed 0 (bench, development) | 906 | 45 before the fixes, at most 45 after | 7 | 1 |
| Seed 1 (held out) | 902 | 19 | 10 | 4 |
| Seed 2 (held out) | 902 | 29 | 14 | 12 |

The first version of the fallback made 14 seed-0 cases worse. Gating off smooth upscales and preferring a corroborating spectral period cut that to 3. Corroborating weak lattices and respecting the 1:1 heuristic cut it to 1, the procedural UI gemini-like preset, where the raster route beats any grid on heavy blur. The held-out seeds then still showed losses in two groups:

- **Soft alpha.** Eroded, premultiplied, matte and soft-reference alpha presets, often with Trim, where the drift lattice differs from the weak spectral lattice by more than one cell. For example, on seed 1 an eroded soft-alpha sparks case fell from 1.00 to 0.52 exact match. The same preset families also hold most of the gains, such as the matte and eroded trim cases on both seeds.
- **Trim subject.** Three procedural and platformer subjects on a wide margin went from none to grid and lost about 0.1 exact match. The seed-1 version of the platformer case improved.

No rule tried here separates these losses from the gains (see rejected experiments). The bench headline on seed 0 moved slightly up before the fixes (snapped exact match on recoverable cells 0.9874 to 0.9880, recommended 0.9763 to 0.9791). The false-grid rate on true no-grid scenes stayed 0.

Comparison with the reference tools (`node scripts/compare.mjs --seeds 1`, run at 0.14.12 and at 0.15.0 with the case cache cleared between engines; OBSERVED, procedural cases plus local-only fixtures, not rights-cleared). Pixilate's mean in-subject exact match rose from 0.9883 to 0.9889, and to 0.9918 (from 0.9889) at the known target; at 16 colours it stayed 0.9285. Nine cases changed. Six improved (four procedural UI cases reach 1.000 in-subject exact match, and one UI bar and one platformer case improve). Three got worse: a 1-bit case with heavy JPEG (0.927 to 0.849), a UI case with Gemini-like artifacts (0.954 to 0.876) and a sparks case with fake alpha (0.330 to 0.290). In those three, the drift fallback chose a lattice the procedural truth does not have.

## Timing

**OBSERVED, local-only, not rights-cleared, Windows desktop, Node 24.22.1, other benchmark processes running.** Medians of three runs.

| 2048 px source | Engine | Analyze | Convert at the detected size | Browser, file to first preview |
| --- | --- | ---: | ---: | ---: |
| Synthetic sheared lattice with jittered edges, 2048 × 2048, 181 × 181 cells | 0.14.12 | 442 ms | 651 ms (raster, 64 × 64) | 1,506 ms to the size prompt, no preview |
| | 0.15.0 | 736 ms | 1,486 ms (grid, 181 × 181) | 3,056 ms |
| Tuning image cropped to 2048 × 724 | 0.14.12 | 190 ms | 464 ms | 976 ms to the size prompt, no preview |
| | 0.15.0 | 321 ms | 650 ms | 1,483 ms |

The browser column is the production build in Playwright's Chromium, measured from file selection until the converted preview, or for 0.14.12 the "Pick the size you want" prompt that replaces it when no grid is found. The added analysis time is the autocorrelation (two FFTs per pair of lines on at most 512 lines per axis) and the band cuts. Most of the extra conversion time on the synthetic image is the grid route at 181 × 181 cells instead of a 64 × 64 raster.

## Rejected experiments

**OBSERVED, on the tuning batch and the procedural presets unless stated.** No code from these was kept.

- **Normalized comb.** Normalizing each peak's contrast before summing recovered the cell within 2 % on 17 of 23 tuning images and 20 of 55 synthetic axes, against 21 of 23 and 44 of 55 for the raw comb with centroid refinement.
- **Free-count elastic cuts.** Dynamic programming without a fixed count added cells (75 instead of 73 on the procedural trim subject) and broke the trim IoU ratchet (0.904 against 0.9227).
- **Square cells.** One refined period for both axes made T04 42 × 43 instead of 41 × 44, but 45 of 175 synthetic cases have non-square cells, and the trim IoU ratchet failed.
- **Band cuts on spectral grids.** Applying band cuts to grids the spectral detector accepts improved fidelity by 0.001 to 0.003 on 7 of 9 tuning grids, but failed the committed mixel-detail G8 ratchet (0.985 against 0.9852) and the showcase mixel-detail ratchets.
- **Half-period separation.** Neither the autocorrelation score at half the period (0.04 to 0.86 on correct images, 0.62 on a doubled one) nor within-cell uniformity at half the period separated doubled cells from correct ones.
- **Band displacement.** The mean displacement of band cuts from the global cuts is 0.03 to 0.16 cells on tuning images and 0.04 to 0.18 cells on stationary synthetic lattices, so it cannot tell a drifting lattice from a stationary one.

## Remaining failure types

1. **Doubled cells** on art dominated by two-cell features (H17, C02).
2. **Mixed resolution**: details thinner than the dominant cell are averaged away (H29).
3. **Soft alpha and wide margins** on synthetic presets (held-out seed losses above).
4. **Slight anisotropy** on near-square cells (T04 41 × 44).
5. **Unchanged spectral grids** keep their own errors: T11, H13, H14 and H28 are grids at sizes the raters do not support, and drift recovery does not run on grids.
6. **Small cells and disputed images** of 2.5 to 5.5 px stay without a grid.
7. **Reduction to the requested size** after recovery is still rough for every method.

## Reproduce

From prototype, with an unpacked 0.14.12 source tree (for example `git archive 9a5cfc1 prototype/src`):

```
node scripts/ai-grid-eval.mjs --in <images>/ --truth <ratings>/ --out <out>/ --base <0.14.12>/prototype/src
```

Ratings are optional: `<ratings>/<rater>/ratings.json` entries `{ id, cellX, cellY }` and an optional `consensus.json`. Inputs, ratings, sheets and results stay in the gitignored `.local/`.

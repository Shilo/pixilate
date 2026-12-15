# AI grid recovery, December 14, 2026 (rounds 3 and 4)

**Status: merged as D98 (engine 0.15.0). Lead decision 2026-12-14: the one fresh style-judge loss below is accepted as a documented limitation; it is not a D40 loss, and fresh bench and compare data show no D40 loss.** Branch `t3/recover-drifting-ai-grids` adds a drift fallback to grid detection on top of main at engine 0.14.21 ([decision D98](../planning/prototype-algorithm-design.md#deviations)). On real AI images it recovers a grid in most cases where main reports none. Where main reports a weak grid, it often places better cuts at the size the raters measured. The committed and showcase ratchets hold. Round 3 removed every loss found in round 2 with four general rules (below). It then ran once on data never used before: bench seeds 6, 7 and 8, the comparison at seedBase 2000, and the style judge at seeds 5001–5012 and 9501–9508. That fresh data has no per-case loss under the D40 rule, in either the default output or the recommended style. The comparison's recommended outputs are unchanged. The style judge has three cases that score lower than main:

- **Two are exact-colour artifacts.** The branch's output is correct within the snapped palette; main's is not.
- **One is a real loss.** A UI box with mixel regions gets a drift lattice whose phase is a third of a cell off on one side, which doubles its border. It is analysed [below](#fresh-style-judge-losses).

[AGENTS.md](../../AGENTS.md) accepts an engine change only when no case gets worse under the per-case rule (D40). No fresh case does; the judge loss is recorded as a limitation. See [Faithful](../algorithm-reference.md#3-faithful).

**Round 4 (D101, engine 0.15.3):** an unseen validation batch found one 3× lattice. The anti-octave check now also tests thirds, and a new inner-edge gate declines that lattice. Nothing else changes on the real batches or the bench; see [Round 4](#round-4-d101-octaves-of-three).

## Design

**CODE-DERIVED.** Details are in [the detector design](../planning/prototype-algorithm-design.md#approximate-grid-detector), step 13.

Round 3 added four rules:

- **Drift keeps main's verdict unless it finds a new lattice.**
  - **Drift agrees with the spectral reading.** Both drift periods equal the spectral ones, or the lattice is weak and within one cell of the drift counts on both axes. The spectral reading then stands whole: its cuts, its class and its recommendation.
  - **Drift replaces the cuts of a weak lattice.** The class stays `weak`, so the app still recommends Smooth and prompts for the size, and offers the drift count. Only the cuts change.
  - **Drift finds a lattice where main found none.** Only then does the class become `grid`. This is the one case where the recommendation changes, from Smooth to Faithful or Clean.
  - In round 2, a drift that merely agreed promoted a weak lattice to `grid`, and that changed a recommendation for the worse in the comparison.
- **Flat cells.** A drift lattice is rejected with more than two edge terms per line per cell on either axis.
  - Flat cells change colour only at their cuts, so each cut carries at most a boundary blurred over two pixels.
  - Accepted real lattices measure at most 1.36. A 256 × 256 effect sheet of 32-pixel frames measured 3.44: its frame tiling had been read as a 16-pixel lattice.
- **Trim keeps the background decision.** A drift lattice kept at its own count under Trim reuses the cropped native cells, which carry the full canvas's background removal. Re-sampling the crop re-ran removal on a border that is mostly subject, and the 60 % border-coverage gate then refused it.
- **D90 precedence.** Requested-grid phase alignment declines any lattice with band cuts as well as `grid` classes.

From rounds 1 and 2:

- **The request decides.** With a requested size, the drift lattice is used only when the request equals its count on both axes. Otherwise detection keeps the spectral reading, as main does. Under Trim the pipeline converts again from the spectral reading (`grid.base`) when the fitted trimmed size is not the trimmed drift count.
- **Band cuts.** The lattice is split into bands about five cells deep, which follow a slow slip. A band leaves the global cuts only when its edge capture beats them by 5 %.
- **Soft mattes and faint contrast.** A step inside a run of two or more mid-alpha pixels is not counted. A strength gate rejects faint periodicity.
- **Anti-octave check.** A midpoint excess of at least 0.15 halves the cell. Round 4 (D101) also tests thirds and adds an inner-edge gate; see [Round 4](#round-4-d101-octaves-of-three).

## Method

**CODE-DERIVED.** [ai-grid-eval](../../prototype/scripts/ai-grid-eval.mjs) runs this engine and an unpacked copy of main (commit 349c287, engine 0.14.21) on every image in a folder. For each image it records:

- the grid class and recovered size;
- whether drift replaced a weak lattice's cuts;
- the recommended style.

It then scores block fidelity. Each output at its recovered size is expanded back through its own cuts, including band cuts, and compared with the source. The score is the mean of min(ΔE OKLab, 0.25) over pixels that are opaque in either image, and an alpha mismatch costs 0.25. Lower is better. Fidelity falls as the cell count rises, so it compares methods fairly only at equal counts.

Smooth is scored at the same size as the new Faithful. When main found no grid, its Faithful style was the raster output, so "before" is that output at the new size. The clean-room [Pixel Snapper reference](../../prototype/test/reference-tools.js) chooses its own size and is listed for context.

**Ground truth.** Two independent visual raters measured approximate cell sizes on every image. "Rater cell ±5 %" means the recovered cell (image size divided by count) is within 5 % of either rater on both axes. Only two images have exact consensus counts.

**Data use.** **OBSERVED, local-only, not rights-cleared.** The images are AI generations from a pixel-art prompt list, kept outside the repository.

- Rounds 1–3 tuned on the tuning batch (T01 to T24), the second batch, bench seeds 0 to 5, the comparison at seedBase 1000 and the style judge's default seeds (101–112 and 9001–9008). All of these are development data.
- The held-out batch (H01 to H40) was seen in round 1 and is no longer blind.
- The fresh data was run once, on the committed round-3 engine merged with main 349c287:
  - bench seeds 6, 7 and 8;
  - the comparison at seedBase 2000;
  - the style judge at seeds 5001–5012 (tuning corpus) and 9501–9508 (holdout corpus).

  One candidate fix was tried after that run and rejected (see [Rejected experiments](#rejected-experiments)), so no engine change followed it.

## Summary

**OBSERVED, local-only, not rights-cleared.** Main (349c287) versus this branch. "New lattice" counts images where main found no grid and the drift fallback did, so they are now class `grid`. "Weak, drift cuts" counts weak lattices that keep their class but take the drift cuts.

| Batch | Images | Grid before | Grid after | Weak, drift cuts | Rater cell ±5 % before | After | New Faithful better than Smooth at equal size | Recommendation changed |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Tuning | 24 | 9 | 14 | 4 | 12 | 18 | 22 of 23 | 5 |
| Held out | 40 | 14 | 21 | 5 | 18 | 23 | 33 of 33 | 7 |
| Second batch | 13 | 0 | 2 | 1 | – | – | 4 of 4 changed | 2 |

Every recommendation change is from Smooth to Faithful or Clean on an image where main found no grid and the branch recovers one: T05, T10, T14, T16, T21, H05, H07, H17, H22, H32, H37, H39, C02 and C03. Weak lattices keep main's Smooth recommendation. The exact consensus image in each batch keeps its count: T09 stays 156 × 156 and H06 stays 64 × 64. No image that main classified as a grid changed.

Compared with round 2, every Faithful output on these images is identical except H29. Round 2 read it as a drift grid at 96 × 64 because the drift period equalled the spectral one. Its fidelity there was 0.070, equal to Smooth. Under the agreement rule it now keeps main's reading (`none`). As a result, rater agreement on the held-out batch is 23 rather than round 2's 24. The other changes from round 2 are only in class and recommendation:

- **Drift cuts on a weak lattice:** T04, T07, T15, T19, H15, H23, H27, H33, H40 and C04 were `grid` in round 2 and are now weak.
- **Agreement:** T03, T17, T22, T23, T24, H11, H18, H25 and C01 are weak with main's cuts and Smooth recommended, as on main. On these images the drift cuts and the spectral cuts give the same Faithful output.

The second batch holds 13 images. Nine are crops, enlargements or reference-tool outputs that both engines read as exact (7) or none (2), unchanged. C03 and C04 are sprite sheets.

## Per-image results

**OBSERVED, local-only, not rights-cleared.** Fidelity is the block-fidelity error above. "Before" is main's Faithful, or its raster output at the new size when it had no grid. "(drift)" marks a lattice main did not find. "(drift cuts)" marks a weak lattice whose cuts drift replaced. Pixel Snapper's size is its own.

### Tuning batch

| Image | Before (main) | After | Recommended (main → branch) | Rater cell ±5 % (before → after) | Fidelity before | After | Smooth | Pixel Snapper |
| --- | --- | --- | --- | --- | ---: | ---: | ---: | --- |
| T01 | grid 35×35 | grid 35×35 | Clean → Clean | yes → yes | 0.031 | 0.031 | 0.046 | 36×36, 0.032 |
| T02 | grid 43×43 | grid 43×43 | Clean → Clean | yes → yes | 0.006 | 0.006 | 0.014 | 43×43, 0.006 |
| T03 | weak 35×35 | weak 35×35 | Smooth → Smooth | yes → yes | 0.056 | 0.056 | 0.098 | 38×39, 0.053 |
| T04 | weak 50×51 | weak (drift cuts) 41×44 | Smooth → Smooth | no → yes | 0.017 | 0.016 | 0.063 | 49×50, 0.014 |
| T05 | none | grid (drift) 82×83 | Smooth → Clean | – → yes | 0.113 | 0.063 | 0.112 | 146×158, 0.049 |
| T06 | grid 68×97 | grid 68×97 | Clean → Clean | yes → yes | 0.010 | 0.010 | 0.032 | 67×100, 0.011 |
| T07 | weak 52×55 | weak (drift cuts) 52×50 | Smooth → Smooth | one axis → yes | 0.037 | 0.035 | 0.061 | 59×58, 0.034 |
| T08 | grid 119×122 | grid 119×122 | Clean → Clean | yes → yes | 0.021 | 0.021 | 0.065 | 120×123, 0.020 |
| T09 | grid 156×156 | grid 156×156 | Faithful → Faithful | yes → yes | 0.021 | 0.021 | 0.020 | 157×157, 0.021 |
| T10 | none | grid (drift) 58×30 | Smooth → Faithful | – → yes | 0.045 | 0.011 | 0.045 | 23×13, 0.055 |
| T11 | grid 212×215 | grid 212×215 | Faithful → Faithful | no → no | 0.039 | 0.039 | 0.071 | 216×220, 0.050 |
| T12 | grid 64×64 | grid 64×64 | Clean → Clean | yes → yes | 0.009 | 0.009 | 0.011 | 71×72, 0.009 |
| T13 | grid 134×73 | grid 134×73 | Clean → Clean | yes → yes | 0.026 | 0.026 | 0.064 | 139×71, 0.027 |
| T14 | none | grid (drift) 124×123 | Smooth → Clean | – → yes | 0.044 | 0.031 | 0.044 | 157×156, 0.036 |
| T15 | weak 148×49 | weak (drift cuts) 127×45 | Smooth → Smooth | no → one axis | 0.042 | 0.043 | 0.112 | 208×68, 0.037 |
| T16 | none | grid (drift) 176×174 | Smooth → Clean | – → yes | 0.053 | 0.028 | 0.052 | 184×193, 0.031 |
| T17 | weak 142×75 | weak 142×75 | Smooth → Smooth | yes → yes | 0.040 | 0.040 | 0.102 | 144×75, 0.046 |
| T18 | none | none | – → – | – → – | – | – | – | – |
| T19 | weak 72×106 | weak (drift cuts) 63×97 | Smooth → Smooth | no → one axis | 0.031 | 0.032 | 0.076 | 83×123, 0.029 |
| T20 | grid 120×119 | grid 120×119 | Clean → Clean | yes → yes | 0.023 | 0.023 | 0.041 | 126×126, 0.021 |
| T21 | none | grid (drift) 171×106 | Smooth → Faithful | – → one axis | 0.123 | 0.037 | 0.123 | 228×162, 0.036 |
| T22 | weak 114×79 | weak 114×79 | Smooth → Smooth | yes → yes | 0.017 | 0.017 | 0.053 | 116×79, 0.021 |
| T23 | weak 254×167 | weak 254×167 | Smooth → Smooth | yes → yes | 0.049 | 0.049 | 0.090 | 256×169, 0.057 |
| T24 | weak 58×55 | weak 58×55 | Smooth → Smooth | one axis → one axis | 0.044 | 0.044 | 0.091 | 58×53, 0.047 |

### Held-out batch

| Image | Before (main) | After | Recommended (main → branch) | Rater cell ±5 % (before → after) | Fidelity before | After | Smooth | Pixel Snapper |
| --- | --- | --- | --- | --- | ---: | ---: | ---: | --- |
| H01 | grid 40×35 | grid 40×35 | Faithful → Faithful | yes → yes | 0.019 | 0.019 | 0.116 | 38×37, 0.055 |
| H02 | grid 24×26 | grid 24×26 | Faithful → Faithful | yes → yes | 0.006 | 0.006 | 0.043 | 26×27, 0.005 |
| H03 | grid 64×42 | grid 64×42 | Clean → Clean | yes → yes | 0.026 | 0.026 | 0.089 | 65×43, 0.025 |
| H04 | grid 81×79 | grid 81×79 | Clean → Clean | yes → yes | 0.023 | 0.023 | 0.045 | 82×83, 0.027 |
| H05 | none | grid (drift) 112×106 | Smooth → Clean | – → no | 0.099 | 0.044 | 0.099 | 125×127, 0.050 |
| H06 | grid 64×64 | grid 64×64 | Clean → Clean | yes → yes | 0.015 | 0.015 | 0.016 | 64×64, 0.017 |
| H07 | none | grid (drift) 122×119 | Smooth → Faithful | – → yes | 0.068 | 0.040 | 0.068 | 140×145, 0.047 |
| H08 | grid 103×106 | grid 103×106 | Faithful → Faithful | yes → yes | 0.026 | 0.026 | 0.070 | 102×105, 0.030 |
| H09 | none | none | – → – | – → – | – | – | – | – |
| H10 | none | none | – → – | – → – | – | – | – | – |
| H11 | weak 147×145 | weak 147×145 | Smooth → Smooth | yes → yes | 0.013 | 0.013 | 0.023 | 141×146, 0.012 |
| H12 | grid 208×202 | grid 208×202 | Clean → Clean | yes → yes | 0.041 | 0.041 | 0.089 | 209×207, 0.055 |
| H13 | grid 104×103 | grid 104×103 | Clean → Clean | no → no | 0.040 | 0.040 | 0.068 | 104×104, 0.047 |
| H14 | grid 106×107 | grid 106×107 | Faithful → Faithful | no → no | 0.070 | 0.070 | 0.098 | 229×224, 0.056 |
| H15 | weak 152×50 | weak (drift cuts) 143×50 | Smooth → Smooth | yes → yes | 0.049 | 0.048 | 0.076 | 395×133, 0.047 |
| H16 | none | none | – → – | – → – | – | – | – | – |
| H17 | none | grid (drift) 151×49 | Smooth → Faithful | – → one axis | 0.069 | 0.026 | 0.060 | 152×50, 0.026 |
| H18 | weak 281×158 | weak 281×158 | Smooth → Smooth | yes → yes | 0.033 | 0.033 | 0.035 | 286×163, 0.039 |
| H19 | grid 94×145 | grid 94×145 | Clean → Clean | yes → yes | 0.041 | 0.041 | 0.089 | 94×142, 0.032 |
| H20 | grid 45×47 | grid 45×47 | Clean → Clean | yes → yes | 0.011 | 0.011 | 0.039 | 49×51, 0.010 |
| H21 | weak 81×84 | weak 81×84 | Smooth → Smooth | yes → yes | 0.054 | 0.054 | 0.105 | 84×84, 0.048 |
| H22 | none | grid (drift) 79×79 | Smooth → Clean | – → yes | 0.023 | 0.011 | 0.017 | 168×165, 0.009 |
| H23 | weak 129×66 | weak (drift cuts) 130×63 | Smooth → Smooth | one axis → one axis | 0.032 | 0.025 | 0.079 | 127×62, 0.043 |
| H24 | weak 170×261 | weak 170×261 | Smooth → Smooth | yes → yes | 0.027 | 0.027 | 0.051 | 174×262, 0.029 |
| H25 | weak 192×128 | weak 192×128 | Smooth → Smooth | yes → yes | 0.052 | 0.052 | 0.057 | 197×132, 0.056 |
| H26 | weak 225×128 | weak 225×128 | Smooth → Smooth | no → no | 0.059 | 0.059 | 0.092 | 227×141, 0.062 |
| H27 | weak 92×61 | weak (drift cuts) 85×54 | Smooth → Smooth | no → yes | 0.010 | 0.008 | 0.035 | 87×56, 0.011 |
| H28 | grid 159×99 | grid 159×99 | Faithful → Faithful | no → no | 0.074 | 0.074 | 0.102 | 160×100, 0.038 |
| H29 | none | none | – → – | – → – | – | – | – | – |
| H30 | none | none | – → – | – → – | – | – | – | – |
| H31 | weak 203×270 | weak 203×270 | Smooth → Smooth | no → no | 0.070 | 0.070 | 0.092 | 230×277, 0.078 |
| H32 | none | grid (drift) 96×63 | Smooth → Faithful | – → no | 0.091 | 0.057 | 0.091 | 247×161, 0.044 |
| H33 | weak 87×58 | weak (drift cuts) 86×60 | Smooth → Smooth | no → no | 0.021 | 0.020 | 0.040 | 93×61, 0.020 |
| H34 | grid 120×110 | grid 120×110 | Clean → Clean | yes → yes | 0.021 | 0.021 | 0.045 | 118×109, 0.018 |
| H35 | none | none | – → – | – → – | – | – | – | – |
| H36 | grid 128×88 | grid 128×88 | Faithful → Faithful | yes → yes | 0.022 | 0.022 | 0.062 | 131×89, 0.026 |
| H37 | none | grid (drift) 169×108 | Smooth → Clean | – → yes | 0.021 | 0.013 | 0.020 | 183×115, 0.013 |
| H38 | none | none | – → – | – → – | – | – | – | – |
| H39 | none | grid (drift) 124×140 | Smooth → Faithful | – → yes | 0.154 | 0.047 | 0.154 | 133×145, 0.054 |
| H40 | weak 117×130 | weak (drift cuts) 118×128 | Smooth → Smooth | yes → yes | 0.041 | 0.040 | 0.095 | 121×131, 0.045 |

### Second batch (no ratings)

| Image | Before (main) | After | Recommended (main → branch) | Rater cell ±5 % (before → after) | Fidelity before | After | Smooth | Pixel Snapper |
| --- | --- | --- | --- | --- | ---: | ---: | ---: | --- |
| C01 | weak 47×47 | weak 47×47 | Smooth → Smooth | – → – | 0.049 | 0.049 | 0.076 | 62×60, 0.046 |
| C02 | none | grid (drift) 58×58 | Smooth → Clean | – → – | 0.089 | 0.060 | 0.088 | 93×92, 0.057 |
| C03 | none | grid (drift) 587×64 | Smooth → Faithful | – → – | 0.017 | 0.006 | 0.017 | 222×25, 0.035 |
| C04 | weak 854×93 | weak (drift cuts) 571×62 | Smooth → Smooth | – → – | 0.014 | 0.016 | 0.040 | 556×63, 0.024 |

## Synthetic regression

**VERIFIED.** `npm test` passes, including the committed and showcase ratchets in [the regression gates](../../prototype/test/regression.test.js), with no baseline rewritten. `npm run check` passes in prototype and app, and the app tests pass. [Drift tests](../../prototype/test/drift.test.js) cover:

- a sheared lattice: band cuts sample it at 0.958 to 1.000 within 0.08 OKLab of the truth, above flat cuts;
- a request that is not the drift count;
- Trim with a strong shear;
- the anti-octave check;
- the three round-3 rules: a weak lattice drift only agrees with keeps its class, cuts and Smooth recommendation; cells textured along every line are no drift lattice; Trim keeps the full canvas's background decision.

**OBSERVED, procedural plus local-only fixtures, not rights-cleared.** The per-case rule is D40: a case is worse when snapped exact match drops by more than 0.03 and either mean ΔE or G8 recall gets worse. A stricter rule (exact match −0.03, G8 −0.03 or ΔE +0.01) is shown too. Both the default output and the recommended style are scored, so recommendation changes are visible. The runs compare against main at 349c287, with 902 cases per seed (`matrixCases` with the extra presets; seed 0 is the bench seed).

| Seed | Use | Default output changed | Better | Worse (D40) | Worse (stricter rule) | Recommended style changed | Better | Worse (D40) | Worse (stricter rule) |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 0 | development | 2 | 2 | 0 | 0 | 1 | 1 | 0 | 0 |
| 1 | development | 3 | 2 | 0 | 0 | 1 | 1 | 0 | 0 |
| 2 | development | 8 | 6 | 0 | 0 | 4 | 1 | 0 | 0 |
| 3 | development | 6 | 5 | 0 | 1 | 1 | 0 | 0 | 0 |
| 4 | development | 5 | 4 | 0 | 0 | 2 | 2 | 0 | 0 |
| 5 | development | 6 | 2 | 0 | 0 | 3 | 1 | 0 | 0 |
| 6 | fresh | 11 | 4 | 0 | 5 | 1 | 1 | 0 | 0 |
| 7 | fresh | 7 | 2 | 0 | 1 | 1 | 1 | 0 | 0 |
| 8 | fresh | 3 | 2 | 0 | 1 | 2 | 1 | 0 | 0 |

Round 2's D40 loss on seed 4 (a Trim UI subject, exact match 0.887 → 0.852) is now a gain (0.887 → 1.000), from the Trim background rule. The recommended-style gains are UI subjects under Trim and JPEG or GPT-like UI sprites where main found no grid (for example 0.640 → 1.000 and 0.974 → 1.000). The default-output gains also include weak lattices with drift cuts (drift-heavy, mixel-detail and soft-ref UI sprites, 0.89–0.92 → 0.998–1.000).

The stricter-rule cases are all G8 or ΔE shifts with exact match within 0.03, or with exact match rising:

- **UI bar under Trim** (cell basis, soft-alpha presets; five cases on seed 6 and one on seed 7). Both engines lock the same 496 × 70 count. The drift cuts slip by about one cell at the far end of a 198-cell bar, which shifts the end cap and a highlight row. Exact match changes by −0.029 to +0.014, G8 by −0.017 to −0.080.
- **Seed 8, drift-heavy UI box.** Exact match rises from 0.957 to 0.964 and G8 from 0.981 to 1.000, but ΔE rises from 0.029 to 0.039. The left border is doubled, the same phase error as the [fresh style-judge loss](#fresh-style-judge-losses).
- **Seed 3, eroded soft-alpha platformer under Trim** (development). Exact match rises from 0.286 to 0.726, while G8 falls from 0.866 to 0.824. The y period refines to 9.56 against the truth's 9.43 under 6 % local scale variation.

**Comparison with reference tools** (`node scripts/compare.mjs --seeds 1 --seed-base N`, run in 6 shards and merged; 390 in-subject cases; OBSERVED, procedural plus local-only fixtures, not rights-cleared). Scores are for Pixilate's recommended output against main:

- **seedBase 1000 (development).** The recommended output's scores are identical to main's in all 390 cases; two report a different native size behind the same Smooth output. Round 2's loss is gone: a 1-bit sprite under heavy JPEG is again recommended Smooth (0.927), because agreement no longer promotes its weak lattice. Mean in-subject exact match stays 0.8521; the oracle best-of-candidates gains on one case (gpt-image-like 0.980 → 1.000). No errors, and no false lattices on the no-grid scenes.
- **seedBase 2000 (fresh, run once).** The recommended output's scores are identical to main's in all 390 cases. Six cases report a different native size behind the same recommended output. Mean in-subject exact match stays 0.8530. The oracle best-of-candidates rises from 0.8616 to 0.8618, with gains on three UI sprites (gpt-image-like 0.974 → 0.996, drift-heavy 0.972 → 1.000, fake-alpha 0.983 → 1.000). No case loses, there are no errors, and no-grid scenes where Pixilate asserts a lattice stay at 0. The four no-grid scenes use seed 1 at every seedBase, so they are not fresh.

**Bench** (`npm run bench -- --seeds 1`, seed 0; round 2, OBSERVED, procedural plus local-only fixtures, not rights-cleared), main 284d3df → branch: snapped exact match on recoverable cells 0.9874 → 0.9880, and the false-grid rate on true no-grid scenes stays 0. Seed 0 is in the table above against 349c287.

## Style judge

**OBSERVED, procedural plus local-only, not rights-cleared.** The command is `node scripts/style-judge.mjs --engine current=. --engine old=git:main`, with 6 workers so the total stayed at 8 processes. Wins, ties and losses are counted against main by exact match, then IoU, then ΔE, with ties within 0.002. Raster showcase cases are identical to main in every run (0 / 109 / 0, ΔE 0.1374).

| Corpus | Use | Grid W/T/L | Clean W/T/L | Losses |
| --- | --- | --- | --- | --- |
| Tuning seeds 101–112, 3,361 cases | development | 10 / 3,351 / 0 | 10 / 3,351 / 0 | none |
| Holdout seeds 9001–9008, 2,244 cases | development | 10 / 2,233 / 1 | 10 / 2,233 / 1 | UI drift s9007 (colour artifact) |
| Tuning seeds 5001–5012, 3,375 cases | fresh | 4 / 3,369 / 2 | 4 / 3,369 / 2 | UI drift s5006 (colour artifact), blob mixel-detail s5008 (−0.009) |
| Holdout seeds 9501–9508, 2,248 cases | fresh | 2 / 2,245 / 1 | 2 / 2,245 / 1 | UI mixel-detail s9501 (IoU −0.031) |

Round 2 had 26 / 3,334 / 1 and 15 / 2,226 / 3 on the development corpora, and a raster loss. Three of its four grid losses and the raster loss are gone. The fourth grid loss is the s9007 colour artifact [below](#development-loss-s9007-is-a-scoring-artifact).

- **Three non-integer cases at 3.5 px cells** (lines on tuning s101, shapes on holdout s9003 and s9007). Drift agreed with main's undetected lattice at the same period and promoted it, but chose the opposite phase. The canvas cuts both edge cells near half: for example, the truth origin is 1.68 px against a detected phase of 2.0, which is 0.48 against 0.52 of a cell. The sprite's edge pixels are all transparent (lines) or all opaque (shapes), so nothing in the image says which way to round, and the output landed one cell off (0.991–1.000 at a one-cell shift). It was not a D90 interaction: D90 runs only without Trim, background or mask, and the judge's editor options enable background removal. The agreement rule now keeps main's reading. That gives up 16 tuning and 5 holdout wins that came from such promotions.
- **The raster effect at 16 × 16** (ΔE 0.83 → 0.95) is fixed by the flat-cells rule.

### Development loss: s9007 is a scoring artifact

The holdout loss on proc-ui/drift/s9007 (exact match −0.701) is not a one-cell offset, as round 2 reported. The judge's exact match counts identical RGB values. On 354 cells the branch's dominant colour is 136, 78, 57 against the truth's 137, 78, 58 (ΔE 0.003). Main happened to hit the exact value in 70 % of its cells. The branch has palette-snapped match 1.000, IoU 1 and G8 1, and its best shift is 0.

### Fresh style-judge losses

**OBSERVED, local-only, not rights-cleared.**

- **proc-ui/drift/s5006** (exact match −0.173) is the same kind of colour artifact. Counting a cell wrong only when it is more than 24 RGB levels from the truth or its alpha differs, the branch has 1 wrong cell of 1,053 and main has 23. Main reads a 6.5 px period, 36 cells, and resamples to 39 with a doubled left border. The branch finds the true 6 px period and samples 39 cells directly.
- **proc-blob/mixel-detail/s5008** (exact match −0.009). Neither engine removes the white canvas background, and that counts against both (978 and 931 wrong cells of 1,152). Inside the subject, the branch's drift cuts follow the outline, while main's spectral cuts double the right edge.
- **proc-ui/mixel-detail/s9501** (IoU −0.031) is a real loss.
  - Main reads no x lattice (period 48) and falls back to the raster route: 11 wrong cells.
  - Drift finds the true period (5.97 against 6.00) and 39 × 27 cells, but its x phase is 2.28 px, about a third of a cell. The truth's is about 0.3. The box border, whose edges sit at 36 and 42 px, then straddles two cells on each side. The output doubles the left and right border: 55 wrong cells.
  - **Cause:** the phase is chosen on the edge signal clipped at its 90th percentile. Inside the box, cell texture and mixel regions saturate that signal, so every phase scores between 0.475 and 0.505, a near-flat profile. The four border edges that carry the registration count no more than texture.
  - A phase chosen on unclipped edge mass fixes this case and s5006 (0 wrong cells), but it is not a principled improvement (see [Rejected experiments](#rejected-experiments)): one global phase cannot fit both borders of a box when the local scale varies by 6 %.

## Timing

Timing was measured in round 2: analyze plus editor candidates on a 2048 × 2048 image, mean of 6 repetitions on a quiet machine (OBSERVED, local-only, not rights-cleared). Round 3 adds only comparisons and reuses cells under Trim (CODE-DERIVED), so it was not measured again.

| Image | main | branch | Ratio as used | Same target (branch's size) |
|---|---|---|---|---|
| Synthetic drifting grid | none → 64 × 64: 417 + 668 ms | grid 181 × 181: 592 + 1,247 ms | 1.69 | main convert 1,491 ms, ratio incl. analyze 0.98 |
| Real AI image | weak → 64 × 64: 204 + 351 ms | drift lattice 120 × 47: 302 + 441 ms | 1.34 | main convert 533 ms, ratio incl. analyze 0.95 |

Detection costs about 100–190 ms more per analysis on 2048². The rest of the increase as used comes from the different route: main falls back to a 64 × 64 raster reduction, while the branch samples a grid at the recovered size. At the same target the branch is as fast as main or faster.

## Round 4 (D101): octaves of three

**Status: branch `t3/drift-octave3` from main 4449b09 (engine 0.15.0), numbered engine 0.15.1 there; merged as engine 0.15.3, constants 75 ([decision D101](../planning/prototype-algorithm-design.md#deviations)).**

**The failure.** **OBSERVED, local-only, not rights-cleared.** An unseen validation batch of 32 new AI images (V01–V32, rated by the same two blind raters) ran on the merged D98 engine. One image failed clearly: V20, a 1254² UI card with the text "DAY 7" over a sunset.

- Drift accepted a 21 × 21 lattice, with cells of about 60 px.
- Both raters see cells of 16–19.6 px.
- The output turned the "7" into a "T". Pixel Snapper reads 25 × 24 and keeps the text legible.

The card's font and large shapes are drawn in blocks of three cells. Only the corner steps, the sun's rays and the stair steps of the clouds and hills show the real cell. The autocorrelation has no sub-period peak: on x, a(19.8) = 0.005, a(39.6) = 0.007 and a(59.4) = 0.085. D98's anti-octave check tested only half the cell.

**What changed.** **CODE-DERIVED.**

1. **The anti-octave check tests thirds as well as halves.** For k = 2 and 3, it measures edge mass at the cuts of k equal sub-cells against the floor at the sub-cells' centres. The k with the larger excess divides the cell when that excess is at least 0.15. k = 3 is tested only when a third of the cell is at least the 3 px minimum cell: on smaller cells the ±1 px peak windows fall inside the cuts' blur. The divided lattice is tested again, up to three rounds. k = 2 is bit-identical to D98's midpoint excess. Larger k is not tested: soft-alpha UI sprites on bench seeds 0–1 reach an excess of 0.21–0.36 at quarter points from soft matte ramps.
2. **An inner-edge gate declines the lattice.** On the final lattice, a cell is active when its strongest edge peak reaches a tenth of the image's strongest. For each active cell, the inner-edge share is the strongest peak at a sub-cut (above the floor) divided by that cell's strongest peak; this is averaged over cells and axes. The maximum over the tested k must stay below 0.2 (`DRIFT_INNER`).
   - The mass excess is dominated by the highest-contrast edges.
   - The inner-edge share counts every cell equally, whatever its contrast.

   On V20, the coarse white font carries the edge mass: the joint mass excess at 1/3 is 0.09, below T07's correct 0.11. The low-contrast stair steps sit inside the 60-px cells: the inner-edge share is 0.16 at 1/2 and 0.24 at 1/3.

**Why decline instead of dividing.** The mass excess on V20 is below that of correct lattices, so no mass threshold divides V20 without dividing them. The inner-edge share separates V20 from every accepted real lattice, but it is not evidence for any one sub-period. Declining keeps main's earlier reading (`none`, the raster route at the requested size). A cell three times too coarse destroys the text.

**Real images.** **OBSERVED, local-only, not rights-cleared.** Inner-edge share on the final lattice of every image where drift ran:

| Group | Inner-edge share |
| --- | --- |
| Accepted drift lattices (grid, drift cuts or agreement) on T, H, C and V, except V20 | 0.01–0.16; the highest are T07 0.16, V11 0.15, T05 0.14 and C04 0.14 |
| Drift lattices the D98 gates already reject | up to 0.28 (H16) |
| V20 | 0.24 |

`ai-grid-eval` against main 4449b09:

- **Tuning, held out and second batch:** identical in class, size and fidelity on every image (grid 14 / 14, 21 / 21 and 9 / 9; worse than main 0).
- **Validation batch:** one change, V20: grid 21 × 21 → none. Both are scored at 21 × 21, the count of main's lattice, where the raster output scores 0.027 against main's 0.022. At its own count, cuts fitted to the three-cell blocks reconstruct them better than a raster reduction does; the error is the count itself, against the raters' roughly 64–76 cells. This is the batch's one "worse than main" entry.
- **No other V image changes:** V05 (none → grid) and V03 (weak cuts) stay as D98 left them. V15 stays at y 58.

**Synthetic.** **CODE-DERIVED, procedural.** A 63 × 39 drifting lattice drawn in 3 × 3 blocks with single-cell details is divided by 3 and recovered at 63 × 39 (new test). The standard drift fixtures report an inner-edge share below 0.1.

**Regression.** **OBSERVED, procedural plus local-only fixtures**, D40 per-case rule against main 4449b09, default output and recommended style:

- **Bench seeds 0–8** (902 cases each): the default output and the recommended style are identical to main in every case. 0 changed, 0 D40 losses, 0 under the stricter rule.
  - The first full run found one D40 loss on seed 7. proc-ui/trim-subject has an 8 px cell, so a third of a cell is 2.7 px, below the 3 px minimum. Its ±1 px windows then sit inside the cuts' blur, and they read an excess of 0.44 at 1/3. That cell had no room, so there was no lattice: exact match fell from 0.960 to 0.714 and G8 from 1.000 to 0.529.
  - k = 3 is now tested only where its sub-cell is at least the minimum cell. Seed 7 was rerun on the final engine and is identical to main.
  - The other seeds ran before that restriction. The restriction only removes k = 3 tests, so an output that matched main still matches main (CODE-DERIVED).
- **Comparison at seedBase 2000:** all 390 cases match main in every metric and every tool (only timings differ). Mean exact match is 0.8530 and the oracle best 0.8618 on both engines. The final engine ran it, resumed once from the per-case cache.
- **Style judge** against main, all styles, tuning seeds 101–112 (3,470 cases) and holdout seeds 9001–9008 (2,353 cases): W/T/L 0 / all / 0. No output differs by a single byte.
- **VERIFIED:** the committed and showcase ratchets hold (`npm test`: 455 passed, 2 expected fail, 22 skipped). The engine and app checks pass, and the app tests pass (169).

**Rejected (no code kept).** **OBSERVED, development data.**

- **k = 3 on any cell.** On cells under 9 px, the 1/3 windows overlap the cuts' blur. This caused the seed-7 loss above.
- **Dividing by the largest k that passes.** This divided C04 by 4 (571 × 62 → 1140 × 124). A two-cell lattice lifts the 1/4 sub-cuts too (excess 0.36 at 1/2, 0.16 at 1/4). The maximum-excess k with iteration replaced it.
- **k up to the cell over the minimum cell size.** Soft matte ramps put mass at quarter points.
- **A global edge-support gate (mean ≥ 0.15).** V20 measures 0.02 / 0.08, but correct drift lattices measure 0.10–0.21 on the global cuts. The gate caused D40 losses on seeds 0–6 (proc-ui and ui-bar trim-subject, platformer trim-subject, proc-ui drift-heavy: grid → none, exact match 1.000 → 0.745).
- **Edge support on the band cuts.** Correct lattices measure 0.02–0.11 and V20 0.15 / 0.26.
- **Per-axis excess.** V20's x excess at 1/3 is 0.17, but T07's y excess at 1/2 is 0.23 on a correct lattice. Bench soft-alpha UI sprites reach 0.15–0.51 at 1/3–1/4.
- **Count of autocorrelation multiples per axis.** V20 has 3 of 6 on each axis, while accepted real lattices have as few as 2.

## Rejected experiments

**OBSERVED, on development data unless stated.** No code from these was kept.

- **Drift phase from unclipped edge mass** (round 3, after the fresh run). It fixed the fresh losses s9501 and s5006, the stricter-rule seed-8 case and judge holdout s9501 (5 / 2,243 / 0). It added a D40 loss on seed 0 (proc-ui/mixel-detail, exact match 0.954 → 0.923, G8 0.990 → 0.827): the outer edge of the left border captured the phase, and the inner edge landed in the next cell. It also added stricter-rule cases on seeds 2, 4 and 7, and lowered an oracle comparison case from 0.996 to 0.974.
- **Persistence and neighbour-count capture** (round 3) as discriminators for the seed-4 Trim loss: neither separated it from gains. The real cause was the crop's background gate, now fixed.
- **D90 alignment for an agreeing `none` lattice** (round 3): D90 does not run with background removal on, as in the editor options, and these sprites carry no origin cue. Keeping main's reading is the only rule that removes the one-cell outcomes.
- **Edge-support margin, fine-band cut capture and band displacement** (round 2): these did not separate losses from gains.
- **A warped Trim box and per-band end cuts** (round 2): band cuts under-follow a 1.6-cell shear, and Trim gains turned into raster fallbacks.
- **Round 2 dead ends before the request rule:** full mid-alpha exclusion, a minimum period from the central peak, joint refinement within ±3 % anisotropy, 128 lines, and uncorrected midpoint, purity, step and band-capture gates.

## Remaining failure types

1. **Phase on low-texture subjects with local scale variation** (s9501 and the seed-8 stricter-rule case): one global phase cannot fit both borders of a box.
2. **Band slip at the far end of very long lattices** (the UI bar, 198 cells): exact match within 0.03, G8 lower.
3. **Doubled or tripled cells** the anti-octave check cannot see (C02, midpoint excess 0.03). Where the coarse lattice also leaves crisp steps inside many cells (V20), D101 declines it rather than divide it: no grid is found, so the size stays the user's.
4. **Mixed resolution:** details thinner than the dominant cell are averaged away.
5. **Soft sources** (T15, H15) lose evidence to the soft-ramp rule, or are approximate for every method.
6. **Unchanged spectral grids** keep their own errors (T11, H13, H14, H28). Small or disputed cells of 2.5 to 5.5 px stay without a grid.
7. **Requests that are not the drift count**, such as a smaller export size, get main's result rather than the drift lattice.

## Reproduce

From prototype, with an unpacked main source tree (for example `git archive main prototype/src`):

```
node scripts/ai-grid-eval.mjs --in <images>/ --truth <ratings>/ --out <out>/ --base <main>/prototype/src
node scripts/compare.mjs --seeds 1 --seed-base 2000 [--engine <main>/prototype/src]
node scripts/style-judge.mjs --engine current=. --engine old=git:main --seed-base 5001
node scripts/style-judge.mjs --engine current=. --engine old=git:main --holdout --seed-base 9501
```

Ratings are optional: `<ratings>/<rater>/ratings.json` entries `{ id, cellX, cellY }`, plus an optional `consensus.json`. Inputs, ratings, sheets and results stay in the gitignored `.local/`.

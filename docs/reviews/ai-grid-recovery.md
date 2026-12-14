# AI grid recovery, December 13, 2026 (round 2)

**Status: two per-case losses on data not used for tuning.** Branch `t3/recover-drifting-ai-grids` adds a drift fallback to grid detection on top of main at engine 0.14.19 ([decision D-drift](../planning/prototype-algorithm-design.md#deviations)). On real AI images it recovers a grid in most cases where main reports a weak grid or none, and the size it recovers agrees with human raters more often. The committed and showcase ratchets hold. Round 2 removed every per-case loss on the development seeds (0, 1 and 2) with three rules: the drift lattice serves only a request that takes its count cell for cell, a band moves off the global cuts only by a margin, and soft matte ramps are no lattice evidence. On the fresh seeds 3, 4 and 5, run once, seed 4 still has one loss under the D40 rule, and the [comparison](#synthetic-regression) seed has one recommendation flip that loses (below). The [style judge](style-judge.md) against main also shows a few losses (below). [AGENTS.md](../../AGENTS.md) accepts an engine change only when no case gets worse, so merging needs an owner decision. See [Faithful](../algorithm-reference.md#3-faithful).

## What changed in round 2

**CODE-DERIVED.** Details are in [the detector design](../planning/prototype-algorithm-design.md#approximate-grid-detector), step 13.

- **The request decides.** The drift reading is a count suggestion. With a requested size, the drift lattice is used only when the request equals its count on both axes; otherwise detection keeps the spectral reading, as main does. Under Trim the request sizes the trimmed basis, so the pipeline converts again from the spectral reading (`grid.base`) when the fitted trimmed size is not the trimmed drift count. A drift lattice is therefore never relocked to another count, and `lockGrid` lost its drift path.
- **Band margin.** A band keeps its own cuts only when their edge capture beats the global cuts' by 5 %. On lattices without drift, half-pixel band noise otherwise moved cells, for example a procedural UI bar on a painted checker where the border cells then kept the subject's colour and background removal refused.
- **Soft mattes and faint contrast.** In an image with soft alpha, a step inside a run of two or more mid-alpha pixels (32 to 223) is not counted, because a feathered matte sits where the matte is, not on the lattice. A strength gate (comb contrast over the zero-lag autocorrelation ≥ 0.008) rejects faint periodicity.
- **Anti-octave check.** When edges also sit halfway between the cuts (noise-corrected midpoint excess ≥ 0.15), the cell is halved. The excess is measured on the band profiles at the band cuts, against the mean at the quarter points.
- **Precedence with D90.** Requested-grid phase alignment declines `grid` classes, so an accepted or corroborated drift lattice takes precedence. When the fallback declines, or the request is not its count, D90 aligns the weak or undetected lattice at the requested period exactly as on main.
- Per-line autocorrelation now uses at most 256 lines per axis (128 lost accuracy on tuning images).

## Method

**CODE-DERIVED.** [ai-grid-eval](../../prototype/scripts/ai-grid-eval.mjs) runs this engine and an unpacked copy of main (commit 284d3df, engine 0.14.19) on every image in a folder. For each image it records the grid class and recovered size, then scores block fidelity. Each output at its recovered size is expanded back through its own cuts, including band cuts, and compared with the source. The score is the mean over pixels that are opaque in either image of min(ΔE OKLab, 0.25), and an alpha mismatch costs 0.25. Lower is better. Fidelity falls as the cell count rises, so it compares methods fairly only at equal counts. Smooth is scored at the same size as the new Faithful. When main found no grid, its Faithful style was the raster output, so "before" is that output at the new size. The clean-room [Pixel Snapper reference](../../prototype/test/reference-tools.js) chooses its own size and is listed for context.

**Ground truth.** Two independent visual raters measured approximate cell sizes on every image. "Rater cell ±5 %" means the recovered cell (image size divided by count) is within 5 % of either rater on both axes. Only two images have exact consensus counts.

**Data use.** **OBSERVED, local-only, not rights-cleared.** The images are AI generations from a pixel-art prompt list, kept outside the repository. Round 2 tuned on the tuning batch (T01 to T24), the second batch and synthetic seeds 0, 1 and 2, which round 1 had already shown. The held-out batch (H01 to H40) was seen in round 1, so it is no longer blind: H17 is reported as a held-out check only. Seeds 3, 4 and 5 had never been run; they were run once on the final rules and not tuned on. One change came after them: the anti-octave threshold rose from 0.09 to 0.15 because it halved the correct tuning image T07 (excess 0.11). All six seeds were run again on that code and every case came out the same.

## Summary

**OBSERVED, local-only, not rights-cleared.** Main (284d3df) versus this branch.

| Batch | Images | Grid before | Grid after | Rater cell ±5 % before | After | New Faithful better than Smooth at equal size |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Tuning | 24 | 9 | 23 | 12 | 18 | 22 of 23 |
| Held out | 40 | 14 | 30 | 18 | 24 | 33 of 34 (H29 ties) |
| Second batch | 4 | 0 | 4 | – | – | 4 of 4 |

The exact consensus image in each batch keeps its count: T09 stays 156 × 156 and H06 stays 64 × 64. No image that main classified as a grid changed. Gains reported in round 1 are kept: T05, T10, T14, T16 and T21 (none to a grid at the raters' size, or one axis for T21), H07, H22, H37 and H39 (none to the raters' size), and H27, where the weak main lattice breaks a short word and the new lattice renders every letter. Compared with round 1:

- **H15** is back at the raters' size (143 × 50; round 1 read 139 × 46).
- **H17** (a font sheet, held-out check, seen in round 1) is now halved by the anti-octave check: 151 × 49, against 76 × 25 in round 1. The y axis matches one rater and Pixel Snapper (152 × 50); x is 10 % finer than the nearer rater.
- **T15** keeps x but its y now reads 45 rows against the raters' 41 (round 1 read 42). Its share of mid-alpha pixels is 0.125, the highest of the tuning batch, so the soft-ramp rule removes much of its evidence.
- **H11, H25 and H29** are corroborated by period now (the drift period equals the spectral one after the 3 % swap), so they keep the spectral cuts without band cuts, at the same sizes. Their fidelity is worse than round 1's band cuts (H29 0.070 against 0.048, equal to Smooth; H25 0.052 against 0.043; H11 0.013 against 0.010), but not worse than main.
- **C02** is still not halved: 58 × 58 against Pixel Snapper's 93 × 92. Its midpoint excess is 0.03, where correct images reach 0.11, so the anti-octave check cannot separate it.

The second batch now holds 13 images. Nine are crops, enlargements or reference-tool outputs that both engines read as exact (7) or none (2), unchanged. C03 and C04 are sprite sheets added after round 1.

## Per-image results

**OBSERVED, local-only, not rights-cleared.** Fidelity is the block-fidelity error above. "Before" is main's Faithful, or its raster output at the new size when it had no grid. Pixel Snapper's size is its own.

### Tuning batch

| Image | Before (main) | After | Rater cell ±5 % (before → after) | Fidelity before | After | Smooth | Pixel Snapper |
| --- | --- | --- | --- | ---: | ---: | ---: | --- |
| T01 | grid 35×35 | grid 35×35 | yes → yes | 0.031 | 0.031 | 0.046 | 36×36, 0.032 |
| T02 | grid 43×43 | grid 43×43 | yes → yes | 0.006 | 0.006 | 0.014 | 43×43, 0.006 |
| T03 | weak 35×35 | grid (drift) 35×35 | yes → yes | 0.056 | 0.056 | 0.098 | 38×39, 0.053 |
| T04 | weak 50×51 | grid (drift) 41×44 | no → yes | 0.017 | 0.016 | 0.063 | 49×50, 0.014 |
| T05 | none | grid (drift) 82×83 | – → yes | 0.113 | 0.063 | 0.112 | 146×158, 0.049 |
| T06 | grid 68×97 | grid 68×97 | yes → yes | 0.010 | 0.010 | 0.032 | 67×100, 0.011 |
| T07 | weak 52×55 | grid (drift) 52×50 | one axis → yes | 0.037 | 0.035 | 0.061 | 59×58, 0.034 |
| T08 | grid 119×122 | grid 119×122 | yes → yes | 0.021 | 0.021 | 0.065 | 120×123, 0.020 |
| T09 | grid 156×156 | grid 156×156 | yes → yes | 0.021 | 0.021 | 0.020 | 157×157, 0.021 |
| T10 | none | grid (drift) 58×30 | – → yes | 0.045 | 0.011 | 0.045 | 23×13, 0.055 |
| T11 | grid 212×215 | grid 212×215 | no → no | 0.039 | 0.039 | 0.071 | 216×220, 0.050 |
| T12 | grid 64×64 | grid 64×64 | yes → yes | 0.009 | 0.009 | 0.011 | 71×72, 0.009 |
| T13 | grid 134×73 | grid 134×73 | yes → yes | 0.026 | 0.026 | 0.064 | 139×71, 0.027 |
| T14 | none | grid (drift) 124×123 | – → yes | 0.044 | 0.031 | 0.044 | 157×156, 0.036 |
| T15 | weak 148×49 | grid (drift) 127×45 | no → one axis | 0.042 | 0.043 | 0.112 | 208×68, 0.037 |
| T16 | none | grid (drift) 176×174 | – → yes | 0.053 | 0.028 | 0.052 | 184×193, 0.031 |
| T17 | weak 142×75 | grid (drift) 142×75 | yes → yes | 0.040 | 0.040 | 0.102 | 144×75, 0.046 |
| T18 | none | none | – → – | – | – | – | – |
| T19 | weak 72×106 | grid (drift) 63×97 | no → one axis | 0.031 | 0.032 | 0.076 | 83×123, 0.029 |
| T20 | grid 120×119 | grid 120×119 | yes → yes | 0.023 | 0.023 | 0.041 | 126×126, 0.021 |
| T21 | none | grid (drift) 171×106 | – → one axis | 0.123 | 0.037 | 0.123 | 228×162, 0.036 |
| T22 | weak 114×79 | grid (drift) 114×79 | yes → yes | 0.017 | 0.017 | 0.053 | 116×79, 0.021 |
| T23 | weak 254×167 | grid (drift) 254×167 | yes → yes | 0.049 | 0.049 | 0.090 | 256×169, 0.057 |
| T24 | weak 58×55 | grid (drift) 58×55 | one axis → one axis | 0.044 | 0.044 | 0.091 | 58×53, 0.047 |

### Held-out batch

| Image | Before (main) | After | Rater cell ±5 % (before → after) | Fidelity before | After | Smooth | Pixel Snapper |
| --- | --- | --- | --- | ---: | ---: | ---: | --- |
| H01 | grid 40×35 | grid 40×35 | yes → yes | 0.019 | 0.019 | 0.116 | 38×37, 0.055 |
| H02 | grid 24×26 | grid 24×26 | yes → yes | 0.006 | 0.006 | 0.043 | 26×27, 0.005 |
| H03 | grid 64×42 | grid 64×42 | yes → yes | 0.026 | 0.026 | 0.089 | 65×43, 0.025 |
| H04 | grid 81×79 | grid 81×79 | yes → yes | 0.023 | 0.023 | 0.045 | 82×83, 0.027 |
| H05 | none | grid (drift) 112×106 | – → no | 0.099 | 0.044 | 0.099 | 125×127, 0.050 |
| H06 | grid 64×64 | grid 64×64 | yes → yes | 0.015 | 0.015 | 0.016 | 64×64, 0.017 |
| H07 | none | grid (drift) 122×119 | – → yes | 0.068 | 0.040 | 0.068 | 140×145, 0.047 |
| H08 | grid 103×106 | grid 103×106 | yes → yes | 0.026 | 0.026 | 0.070 | 102×105, 0.030 |
| H09 | none | none | – → – | – | – | – | – |
| H10 | none | none | – → – | – | – | – | – |
| H11 | weak 147×145 | grid (drift) 147×145 | yes → yes | 0.013 | 0.013 | 0.023 | 141×146, 0.012 |
| H12 | grid 208×202 | grid 208×202 | yes → yes | 0.041 | 0.041 | 0.089 | 209×207, 0.055 |
| H13 | grid 104×103 | grid 104×103 | no → no | 0.040 | 0.040 | 0.068 | 104×104, 0.047 |
| H14 | grid 106×107 | grid 106×107 | no → no | 0.070 | 0.070 | 0.098 | 229×224, 0.056 |
| H15 | weak 152×50 | grid (drift) 143×50 | yes → yes | 0.049 | 0.048 | 0.076 | 395×133, 0.047 |
| H16 | none | none | – → – | – | – | – | – |
| H17 | none | grid (drift) 151×49 | – → one axis | 0.069 | 0.026 | 0.060 | 152×50, 0.026 |
| H18 | weak 281×158 | grid (drift) 281×158 | yes → yes | 0.033 | 0.033 | 0.035 | 286×163, 0.039 |
| H19 | grid 94×145 | grid 94×145 | yes → yes | 0.041 | 0.041 | 0.089 | 94×142, 0.032 |
| H20 | grid 45×47 | grid 45×47 | yes → yes | 0.011 | 0.011 | 0.039 | 49×51, 0.010 |
| H21 | weak 81×84 | weak 81×84 | yes → yes | 0.054 | 0.054 | 0.105 | 84×84, 0.048 |
| H22 | none | grid (drift) 79×79 | – → yes | 0.023 | 0.011 | 0.017 | 168×165, 0.009 |
| H23 | weak 129×66 | grid (drift) 130×63 | one axis → one axis | 0.032 | 0.025 | 0.079 | 127×62, 0.043 |
| H24 | weak 170×261 | weak 170×261 | yes → yes | 0.027 | 0.027 | 0.051 | 174×262, 0.029 |
| H25 | weak 192×128 | grid (drift) 192×128 | yes → yes | 0.052 | 0.052 | 0.057 | 197×132, 0.056 |
| H26 | weak 225×128 | weak 225×128 | no → no | 0.059 | 0.059 | 0.092 | 227×141, 0.062 |
| H27 | weak 92×61 | grid (drift) 85×54 | no → yes | 0.010 | 0.008 | 0.035 | 87×56, 0.011 |
| H28 | grid 159×99 | grid 159×99 | no → no | 0.074 | 0.074 | 0.102 | 160×100, 0.038 |
| H29 | none | grid (drift) 96×64 | – → yes | 0.070 | 0.070 | 0.070 | 180×127, 0.038 |
| H30 | none | none | – → – | – | – | – | – |
| H31 | weak 203×270 | weak 203×270 | no → no | 0.070 | 0.070 | 0.092 | 230×277, 0.078 |
| H32 | none | grid (drift) 96×63 | – → no | 0.091 | 0.057 | 0.091 | 247×161, 0.044 |
| H33 | weak 87×58 | grid (drift) 86×60 | no → no | 0.021 | 0.020 | 0.040 | 93×61, 0.020 |
| H34 | grid 120×110 | grid 120×110 | yes → yes | 0.021 | 0.021 | 0.045 | 118×109, 0.018 |
| H35 | none | none | – → – | – | – | – | – |
| H36 | grid 128×88 | grid 128×88 | yes → yes | 0.022 | 0.022 | 0.062 | 131×89, 0.026 |
| H37 | none | grid (drift) 169×108 | – → yes | 0.021 | 0.013 | 0.020 | 183×115, 0.013 |
| H38 | none | none | – → – | – | – | – | – |
| H39 | none | grid (drift) 124×140 | – → yes | 0.154 | 0.047 | 0.154 | 133×145, 0.054 |
| H40 | weak 117×130 | grid (drift) 118×128 | yes → yes | 0.041 | 0.040 | 0.095 | 121×131, 0.045 |

### Second batch (no ratings)

| Image | Before (main) | After | Rater cell ±5 % (before → after) | Fidelity before | After | Smooth | Pixel Snapper |
| --- | --- | --- | --- | ---: | ---: | ---: | --- |
| C01 | weak 47×47 | grid (drift) 47×47 | – → – | 0.049 | 0.049 | 0.076 | 62×60, 0.046 |
| C02 | none | grid (drift) 58×58 | – → – | 0.089 | 0.060 | 0.088 | 93×92, 0.057 |
| C03 | none | grid (drift) 587×64 | – → – | 0.017 | 0.006 | 0.017 | 222×25, 0.035 |
| C04 | weak 854×93 | grid (drift) 571×62 | – → – | 0.014 | 0.016 | 0.040 | 556×63, 0.024 |

## Synthetic regression

**VERIFIED.** `npm test` passes, including the committed and showcase ratchets in [the regression gates](../../prototype/test/regression.test.js), with no baseline rewritten. `npm run check` passes in prototype and app, and the app tests pass. [Drift tests](../../prototype/test/drift.test.js) cover a sheared lattice (band cuts sample it at 0.958 to 1.000 within 0.08 OKLab of the truth, above flat cuts), a request that is not the drift count, Trim with a strong shear (1.6 cells across: the request falls back to the spectral reading unless it is the trimmed drift basis), and the anti-octave check.

**OBSERVED, procedural plus local-only fixtures, not rights-cleared.** Per-case rule D40: a case is worse when snapped exact match drops by more than 0.03 and mean ΔE or G8 recall gets worse. The stricter rule (exact match −0.03, G8 −0.03 or ΔE +0.01) is shown too. Against main at 284d3df, 902 cases per seed (`matrixCases` with the extra presets; seed 0 is the bench seed).

| Seed | Use | Outputs changed | Better | Worse (D40) | Worse (stricter rule) |
| --- | --- | ---: | ---: | ---: | ---: |
| 0 | development | 4 | 3 | 0 | 0 |
| 1 | development | 6 | 5 | 0 | 0 |
| 2 | development | 12 | 10 | 0 | 0 |
| 3 | fresh | 6 | 5 | 0 | 1 |
| 4 | fresh | 6 | 4 | 1 | 1 |
| 5 | fresh | 9 | 4 | 0 | 0 |

- **Seed 4, D40 loss:** a procedural UI subject under Trim goes from the raster route to the drift grid at the requested trimmed size. Exact match falls from 0.887 to 0.852 and mean ΔE rises from 0.091 to 0.152, while G8 recall rises from 0.760 to 1.000.
- **Seed 3, stricter rule only:** an eroded soft-alpha platformer under Trim (cell basis) rises from 0.286 to 0.726 exact match, but G8 falls from 0.866 to 0.824.

Before round 2 the development seeds had 15 D40 losses against the previous main. Soft-ramp exclusion and the strength gate cut them to 9, a drift relock (since removed) to 8 and the anti-octave reject to 6. After the merge of main at 0.14.18 the full rerun had 8 (two families: a near-miss count where main's spectral relock to the request was better, and soft mattes under Trim with a pixel-basis box larger than the subject) all went once the request decided the lattice; one checker-background case needed the band margin. The gains on seeds 0 to 5 are UI and platformer subjects under Trim, Gemini- and GPT-like presets, JPEG and non-integer nearest presets, and the cell-basis Trim of soft-alpha UI bars (exact match 0.72 to 0.84).

**Bench** (`npm run bench -- --seeds 1`, seed 0, 420 synthetic cases in 24 families; OBSERVED, procedural plus local-only fixtures, not rights-cleared), main → branch: snapped exact match on recoverable cells 0.9874 → 0.9880, snapped exact match 0.9595 → 0.9603, recommended style 0.9765 → 0.9774, best style 0.9805 → 0.9818, recommended = best 0.743 → 0.750. The false-grid rate on true no-grid scenes stays 0 in both.

**Comparison with reference tools** (`node scripts/compare.mjs --seeds 1`, run in 8 shards and merged; 390 in-subject cases at seedBase 1000, a seed the D40 runs above did not use; OBSERVED, procedural plus local-only fixtures, not rights-cleared), main → branch for Pixilate's recommended output: in-subject exact match at the known target 0.9863 → 0.9872 (best style 0.9882 → 0.9885), with the true colour count 0.9887 → 0.9902, capped at 16 colours 0.9226 → 0.9226; exact match on all cells stays 1.000. No-grid scenes where Pixilate asserts a lattice stay 0, and there are 0 errors. Four cases change: three UI sprites gain (gpt-image-like 0.980 → 1.000, jpeg-heavy 0.996 → 1.000, fake-alpha 0.917 → 1.000), and one loses: a 1-bit sprite under heavy JPEG (111 × 111 to 24 × 24) drops 0.927 → 0.849. Its Grid pixels are identical on both engines. Drift corroborates main's weak 24 × 24 lattice and promotes it to class grid, so the recommendation changes from Smooth (0.927) to Grid (0.849). This is a per-case loss under the D40 rule (−0.078, ΔE 0.055 → 0.107), and the seed runs above cannot see it because they score the default output, not the recommended style. It is reported, not tuned on. A candidate fix, untested: let corroboration keep main's class (and so the recommendation) and change only the cuts.

**Style judge** (`node scripts/style-judge.mjs --engine current=. --engine old=git:main`, 6 workers so the total stayed at 8 processes; OBSERVED, procedural plus local-only, not rights-cleared). Wins, ties and losses against main by exact match, then IoU, then ΔE, ties within 0.002:

| Corpus | Grid style emSnap (main → branch) | Grid W/T/L | Clean W/T/L | Raster grid ΔE (main → branch) | Raster W/T/L |
| --- | --- | --- | --- | --- | --- |
| Tuning seeds 101–112, 3,470 cases | 0.850 → 0.851 | 26 / 3,334 / 1 | 23 / 3,337 / 1 | 0.1374 → 0.1385 | 0 / 108 / 1 |
| Holdout seeds 9001–9008, 2,353 cases | 0.843 → 0.845 | 15 / 2,226 / 3 | 14 / 2,227 / 3 | 0.1374 → 0.1385 | 0 / 108 / 1 |

The losses: a procedural UI drift case on holdout seed 9007 (exact match −0.70; colours, IoU and G8 are perfect, so the cells are offset by one), two non-integer shape cases (−0.055 and −0.035) on holdout and one non-integer line case (−0.081) on tuning, and one raster showcase effect at 16 × 16 (ΔE 0.83 to 0.95), where the drift lattice reads the requested count.

## Timing

Analyze plus editor candidates on a 2048 × 2048 image, mean of 6 repetitions on a quiet machine (`analyze` then `editorCandidates` at the size the engine suggests; OBSERVED, local-only, not rights-cleared):

| Image | main | branch | Ratio as used | Same target (branch's size) |
|---|---|---|---|---|
| Synthetic drifting grid | none → 64 × 64: 417 + 668 ms | grid 181 × 181: 592 + 1,247 ms | 1.69 | main convert 1,491 ms, ratio incl. analyze 0.98 |
| Real AI image | weak → 64 × 64: 204 + 351 ms | grid 120 × 47: 302 + 441 ms | 1.34 | main convert 533 ms, ratio incl. analyze 0.95 |

Detection costs about 100–190 ms more per analysis on 2048² (the per-line FFTs in `lineAcf`; a CPU profile shows about 190 ms on the synthetic image). The rest of the as-used increase comes from the different route: main falls back to a 64 × 64 raster reduction, while the branch samples a grid at the recovered size. At the same target the branch is as fast as main or faster, because band cuts replace main's lock search. **The 1.3× target is met only at the same target, not as used** (1.69 and 1.34). No speedup that leaves outputs unchanged was found, so performance is left as it is.

## Rejected experiments

**OBSERVED, on the development seeds and the tuning batch unless stated.** No code from these was kept.

- **Edge-support margin over the spectral reading.** The drift lattice's chance-corrected edge support beats the spectral lattice's on development losses (mixel-detail 0.23/0.27 against 0.06/0.16) as often as on gains, so it does not separate them.
- **Fine-band cut capture** of the drift relock against the spectral relock at the same count: ratios 0.34 to 2.9 on both losses and gains.
- **Band displacement** (RMS of the smoothed band-cut offsets): 0.05 to 0.09 cells on losses, 0.02 to 0.17 on real images.
- **A warped Trim box** (each line's outermost visible pixels mapped through its own band cuts) and per-band end cuts in the crop: the band cuts under-follow a 1.6-cell shear, and on development seeds Trim gains turned into raster fallbacks.
- **Keeping near-empty bands on their neighbour's cuts** in the band-margin test brought a development loss back.
- **Round 2 dead ends before the request rule:** full mid-alpha exclusion halved T10 and worsened T15 and T21; a minimum period from the autocorrelation's central peak blocked a true 6 px cell; joint refinement within ±3 % anisotropy left T10 without a grid; 128 lines doubled T07 and weakened T17; an uncorrected midpoint ratio, purity, step and band-capture gain did not separate doubled lattices.

## Remaining failure types

1. **Fresh-seed loss** on a Trim subject (seed 4) and the style-judge losses above.
2. **Doubled cells** the anti-octave check cannot see (C02, midpoint excess 0.03).
3. **Mixed resolution**: details thinner than the dominant cell are averaged away (H29).
4. **Corroborated lattices keep spectral cuts** (H11, H25, H29), so they do not benefit from band cuts.
5. **Soft sources** (T15, H15) lose evidence to the soft-ramp rule or are approximate for every method.
6. **Unchanged spectral grids** keep their own errors (T11, H13, H14, H28), and small or disputed cells of 2.5 to 5.5 px stay without a grid.
7. **Requests that are not the drift count** (a smaller export size) get main's result, not the drift lattice.

## Reproduce

From prototype, with an unpacked main source tree (for example `git archive main prototype/src`):

```
node scripts/ai-grid-eval.mjs --in <images>/ --truth <ratings>/ --out <out>/ --base <main>/prototype/src
```

Ratings are optional: `<ratings>/<rater>/ratings.json` entries `{ id, cellX, cellY }` and an optional `consensus.json`. Inputs, ratings, sheets and results stay in the gitignored `.local/`.

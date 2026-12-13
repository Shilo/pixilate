# Phase alignment on displaced pixel grids

December 13, 2026 · Node 24.22.1

**CODE-DERIVED.** Exact and confident detected grids already supply source cuts. The fallback runs on weak or undetected grids for a plain, roughly isotropic reduction where the requested dimensions imply 2.25 to 8 source pixels per output cell. It sums edge magnitudes over sampled lines in alpha and premultiplied OKLab, so a transparent edge and an opaque color boundary can both contribute. The circular projection tests the requested period independently on both axes. The phase search minimizes the squared distance of edges from their nearest proposed seam, weighted by edge magnitude. It tests eighth-cell steps, includes the existing detector's phase when its period is within 2%, and refines near the winner at 1/64-cell resolution.

**CODE-DERIVED.** Both axes need a normalized edge concentration of at least 0.52. A winner more than 0.39 cell from the origin phase is rejected, and zero wins unless shifting cuts lowers the residual by at least 15%. The interior cuts move by the signed fractional offset and output indices stay anchored to the original canvas. The outer cuts stay at the canvas edges. The same inset sampler reads colors and alpha for Faithful and Clean, with Clean's existing cleanup afterward.

**OBSERVED, synthetic.** The first variant used squared edge magnitudes and a coarse phase search. It recovered ten ordinary lettering cases but also raised errors in 14 ambiguous lettering cases. Gradient magnitudes preserve the contribution of both sides of a subpixel edge split between neighboring source pixels. The finer search and the half-cell guard reduced false phase acceptance.

**INFERRED.** Two phases a whole cell apart place the seams at the same positions. Without a registration mark or a known unclipped boundary, the source alone cannot recover the unshifted authoring coordinates. The fallback uses the nearest origin-relative phase. The probe still scores against the original authoring coordinates, including shifts above half a cell, so a misplaced result counts against it.

## Results

**OBSERVED, synthetic.** Columns show the pre-change engine and aligned engine. The historical engine matched the pre-change counts on these suites. Each row includes the ordinary, heavy-blur and large-shift controls. The sprite suites include zero phase, eighth-cell steps, shifts of 0.58 and 0.75 cell in either axis, 2.37×, 3.5× and 5× enlargement, and JPEG compression on selected opaque trials. The held-out split changes the sprite seed, phase pairings, blur settings and glyph orientation.

| Split | Suite | Style | Trials | Wrong pixels before → after | Exact trials before → after | Wins / losses |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| Development | Transparent sprites | Faithful | 156 | 8,878 → 8,862 | 39 → 39 | 1 / 0 |
| Development | Transparent sprites | Clean | 156 | 8,890 → 8,875 | 40 → 40 | 1 / 0 |
| Development | Opaque sprites | Faithful | 78 | 7,481 → 7,481 | 7 → 7 | 0 / 0 |
| Development | Opaque sprites | Clean | 78 | 7,232 → 7,232 | 9 → 9 | 0 / 0 |
| Development | Transparent lettering | Faithful | 270 | 2,383 → 2,367 | 84 → 90 | 6 / 0 |
| Development | Transparent lettering | Clean | 270 | 2,384 → 2,368 | 84 → 90 | 6 / 0 |
| Development | Opaque lettering | Faithful | 270 | 4,096 → 4,052 | 28 → 35 | 8 / 0 |
| Development | Opaque lettering | Clean | 270 | 4,047 → 4,002 | 23 → 30 | 8 / 0 |
| Held-out | Transparent sprites | Faithful | 156 | 9,001 → 9,000 | 23 → 23 | 1 / 0 |
| Held-out | Transparent sprites | Clean | 156 | 8,944 → 8,944 | 22 → 22 | 0 / 0 |
| Held-out | Opaque sprites | Faithful | 78 | 8,457 → 8,457 | 5 → 5 | 0 / 0 |
| Held-out | Opaque sprites | Clean | 78 | 8,181 → 8,181 | 4 → 4 | 0 / 0 |
| Held-out | Transparent lettering | Faithful | 300 | 2,951 → 2,700 | 84 → 113 | 31 / 0 |
| Held-out | Transparent lettering | Clean | 300 | 2,949 → 2,698 | 84 → 113 | 31 / 0 |
| Held-out | Opaque lettering | Faithful | 300 | 4,748 → 4,712 | 27 → 33 | 7 / 0 |
| Held-out | Opaque lettering | Clean | 300 | 4,737 → 4,698 | 28 → 34 | 8 / 0 |

**OBSERVED, synthetic.** Held-out ordinary transparent lettering accounted for 241 fewer wrong pixels per style and all 29 additional exact trials. Heavy-blur results were tied. The largest gains were on hard or lightly softened edges in lettering. Large-shift suites retained substantial error.

**OBSERVED, local-only, not rights-cleared.** Seven showcase crops produced 273 held-out shifted cases per style. Faithful had 102,034 wrong pixels and 16 exact trials across all three engines. Clean had 100,114 wrong pixels and 9 exact trials. Both had zero wins and zero losses.

**VERIFIED.** A focused test recovers a shifted S byte for byte in Faithful and Clean, in both transparent and opaque versions. A +0.58-cell control keeps the detector's original choice. The 101 committed ratchet cases and 86 showcase ratchet cases yielded identical output RGBA in the paired check. The showcase cases are **OBSERVED, local-only, not rights-cleared**.

**OBSERVED, mixed procedural and local-only, not rights-cleared.** The seed-1 benchmark completed 906 cases with zero conversion or candidate errors and zero false grids in four no-grid scenes. The synthetic headline was 0.9874 median snapped match and 0.9763 for recommended outputs. The reference comparison and report merge completed all 390 cases with zero Pixilate or reference-method errors.

## Reproduction

The probe compares the editor styles from the historical engine at `887e3e3`, the pre-change engine at `719a31f`, and the working engine. Wrong pixels disagree on binary alpha or exceed 0.06 raw OKLab distance. An exact trial has zero such errors. A case fails the stricter repository loss rule when snapped exact match drops by over 0.03 and mean ΔE, RGB agreement within 12 per channel or small-feature recall also worsens.

From `prototype/`, use Node 24.22.1 and npm 11.19.1. Run benchmark processes below normal priority. The showcase commands also use the optional gitignored fixtures and ratchet baseline.

```sh
node scripts/faithful-phase.mjs --changes
node scripts/faithful-phase.mjs --holdout --changes
node scripts/faithful-phase.mjs --holdout --showcase --changes
node scripts/faithful-phase.mjs --ratchets
npm test -- --maxWorkers 1 --testTimeout 30000
npm run check
npm run bench -- --seeds 1
node scripts/compare.mjs --seeds 1
node scripts/compare.mjs --seeds 1 --merge
```

## Challenge

December 13, 2026 · Node 24.22.1 · independent review on the merge with the color-limit engine (base `9a5cfc1`, engine 0.14.13; merged to main as D90, engine 0.14.18)

**VERIFIED.** The author's commands reproduce the Results table exactly on the merged engine, before the fix below. Examples: held-out transparent lettering 2,951 → 2,700 wrong pixels and 84 → 113 exact trials, and 102,034 and 100,114 wrong pixels on the showcase crops with zero wins and losses. In the paired check the 101 committed and 86 showcase ratchet cases kept identical RGBA. The showcase cases are **OBSERVED, local-only, not rights-cleared**.

**OBSERVED, synthetic.** [faithful-challenge.mjs](../../prototype/scripts/faithful-challenge.mjs) uses its own sprite generator, seeds and renderer, independent of the development probe. It covers 8 × 8 to 128 × 128 targets at 2.37×, 3.5×, 5.25× and 7×. Shifts include 0, ±0.45, ±0.5, ±0.55, x-only and y-only, and a band at 0.6–0.75 cell. The degradations are elastic drift, 1–3 % scale error, noise, JPEG, color-only opaque edges and content on the canvas border. It also runs checkerboards, ordered dither, stripes, bricks, repeated tiles, random cells, requested sizes unrelated to the art's grid, and four no-grid scene kinds. Truth is the unshifted bitmap. Each case scores wrong pixels and the repository loss rule. Offsets beyond half a cell are also scored against the truth moved by one cell.

**OBSERVED, synthetic.** The author's fallback fired in 114 of 1,116 trials per style, and 91 with the guard below. It never fired on drift with opaque art, on scale error, on noise or JPEG, on patterns, on mismatched sizes or on no-grid scenes. Smooth and Nearest never changed. Every loss had a true offset of 0.6 cell or more on one axis. Under seam alone such an offset equals its twin one cell closer, and the fallback took the nearer one. All 10 losing cases per style matched the one-cell-moved truth exactly. The base engine was wrong under both registrations. The author's suites mostly sampled the winning twin: 0.25–0.39 cell, and 0.58 cell, which falls outside the accepted range.

**CODE-DERIVED.** Fix: transparent art has a registration cue. If the nearest offset f is right, the art ends |f| cells before one canvas edge. That is before the first seam for f > 0 and after the last seam for f < 0. Pixel centres there stay below alpha 128. With ink there, at least max(2, cell size) pixels, the fallback now declines, and Faithful and Clean equal the base engine. Opaque art has no such cue and keeps the previous behavior. Moving the cuts to the twin was tried and rejected. It recovered lettering exactly at 0.62–0.65 cell, but elastic drift also pushes ink to the canvas edge. One drift case went from 1 to 124 wrong pixels.

| Suite (Faithful / Clean) | Trials | Wrong pixels before → after | Exact before → after | Wins / losses |
| --- | ---: | ---: | ---: | ---: |
| Challenge, author's engine | 1,116 | 47,308 → 46,753 / 47,260 → 46,786 | 446 → 459 / 372 → 384 | 16 / 10, 19 / 10 |
| Challenge, with the guard | 1,116 | 47,308 → 46,782 / 47,260 → 46,813 | 446 → 457 / 372 → 382 | 12 / 6, 14 / 6 |
| Held-out transparent lettering, with the guard | 300 | 2,951 → 2,742 / 2,949 → 2,740 | 84 → 112 / 84 → 112 | 28 / 0, 28 / 0 |
| Held-out opaque lettering, with the guard | 300 | 4,748 → 4,712 / 4,737 → 4,698 | 27 → 33 / 28 → 34 | 7 / 0, 8 / 0 |
| Development lettering, with the guard | 270 | 2,383 → 2,367 / 2,384 → 2,368 | 84 → 90 / 84 → 90 | 6 / 0, 6 / 0 |

**OBSERVED, synthetic.** With the guard the development and held-out probes still have zero losses under either criterion. The guard costs one transparent-sprite win per split and 3 of 31 held-out lettering wins. The challenge's 6 remaining losing cases per style are 0.62, −0.63, 0.66 and 0.75 cell offsets with no cue: their strip is under half a pixel wide, or empty, or the art is opaque. They are exact one-cell translations of the truth. Four cases per style also fail the repository rule: the 8 × 8 sprite at 0.62 cell at two scales, an 8 × 8 sprite at −0.63 cell, and a soft 16 × 16 sprite at 0.66 cell at 2.37×. With offsets of 0.55 cell or less, the range the repository's synthetic generator draws and scores, there are zero losses.

**INFERRED.** Without a cue, an offset of 0.62 and one of −0.38 cell yield identical seams. Any fixed choice wins on one and loses on the other against the authoring coordinates. Lowering the 0.39 bound would only move the losing band. Bringing all remaining losses to zero would need a bound below 0.25 cell, which removes most of the measured gain. Whether the nearest registration is acceptable beyond half a cell is a decision on the loss convention, not on this measurement.

**OBSERVED, local-only, not rights-cleared.** On 26 local AI images (two Codex sprites without a consistent grid and 24 generated live samples), the fallback fired in none of 294 conversions. That includes 64 wide, the suggested size, and sources reduced to 150–500 pixels so that the requested period falls inside the 2.25–8 range. Every style matched the base byte for byte, so no feature, outline or eye moved. Repeated runs gave identical bytes.

**OBSERVED.** A 4096 × 4096 transparent canvas at 512 × 512 spent 22 ms per call in the fallback. Editor conversions of 672 and 896 pixel sources to 128 took 0.6–0.8 s with both engines.

**VERIFIED** on the final branch with Node 24.22.1. `npm run check` passed in both packages. App `npm test` passed 166 of 166, including parity. Engine `npm test` passed 407 tests, including the new phase tests. One test failed: the timing check in `test/resample.test.js`, at 105 ms against a 100 ms limit. That test and its code are unchanged from `9a5cfc1`, and it also failed when run alone under the session's background load. **OBSERVED, mixed procedural and local-only, not rights-cleared.** `npm run bench -- --seeds 1` finished with zero errors and zero false grids. Its synthetic headline was unchanged: 0.9874 median snapped match, 0.9763 for recommended outputs. `node scripts/compare.mjs --seeds 1` and `--merge` covered 390 cases with zero Pixilate and zero reference-method errors. The fix also kept the committed and showcase ratchets unchanged (101 and 86 cases), and the showcase crops kept zero wins and zero losses.

```sh
node scripts/faithful-challenge.mjs --shard 0/6 --changes   # shards 0/6 to 5/6, at most 8 processes
node scripts/faithful-challenge.mjs --family band --sheets <dir>
```

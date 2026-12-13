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

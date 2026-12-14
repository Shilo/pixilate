# Recommendation from blind style picks, December 14, 2026 (D100)

**Status: branch `t3/recommend-from-picks`, engine 0.15.1, [decision D100](../planning/prototype-algorithm-design.md#deviations).** The recommendation rules change in two places. Candidate pixels do not change. The rules were tuned on the L picks of the [round-two style line-up](style-lineup.md#round-2--2026-12-14--engine-0150), validated on the M picks, and checked for safety against 4449b09 (engine 0.15.0) on the bench, the comparison with reference tools and the style judge. The bench and the comparison have no D40 loss. The style judge has five, all from `weak-grid`; they need a lead decision ([Safety](#safety)).

## Evidence class

| Item | Value |
|---|---|
| Picks | Two independent blind raters, one pick each per case, 133 real AI-image cases (L 47, M 73, X 4, G 9). OBSERVED, local-only, not rights-cleared (G: OBSERVED) |
| Tuning / validation | L only / M only. X and G are reported, not used |
| Cases | `prototype/scripts/style-lineup.mjs`: 64 px long side (preset) or the engine's suggested size, contain fit, automatic colours, no background removal, no Trim |
| Safety | Procedural plus local-only fixtures (20 showcase crops), not rights-cleared; reference 4449b09 |
| Toolchain | Node 25.0.0 for the measurements (repo target 24.22.1), at most 8 worker processes at below-normal priority |

Labels follow the [research index](../research-spikes/README.md#how-to-read-the-evidence). Images are named only by opaque case id.

## What both raters show

**OBSERVED, local-only, not rights-cleared.** The raters agree with each other on 60 of 133 cases (counting byte-identical outputs as one pick), so single cases are noisy. Three patterns hold for both raters on both splits:

- **A faint (`weak`) grid at its own size.** At the engine's suggested size the target equals the weak lattice. Main recommends Smooth there. Smooth matched a rater in 1 of the 21 L and M cases; Faithful matched in 14.
- **Well below the lattice.** At the 64 px preset most AI images have a lattice of 1.25 to 4.4 times as many cells. Main recommends Faithful (grid class) or Smooth (weak). Of these 33 cases (L, M and X), both raters picked Nearest in 12 and at least one in 25.
- **No grid.** On the 22 `none` cases no style wins for both raters (Nearest 7 and 10 picks, Clean 3 and 9, Smooth or the identical Faithful 12 and 2). The `none` rule stays Smooth.

## Rules (D100)

**CODE-DERIVED** (`recommend` in [pipeline.ts](../../prototype/src/lib/core/pipeline.ts)). The existing order is kept; two steps are added after the smooth-upscale off-target rule:

1. **Reduction → Nearest** (`reduction-nearest`). The grid candidate's lattice is at least 1.25× (`REC_REDUCE`, the existing reduction threshold) the fitted target on both axes, the lattice is `d1`, the user set no grid, and Nearest is a candidate (an unedited resize: no colour count, Trim, background removal or palette). Applies to classes `grid` and `weak`. App reason: "Your size is well below the picture's pixel grid, so Nearest keeps its crisp pixels."
2. **Weak grid at its own size → Faithful** (`weak-grid`). For class `weak`, Faithful is recommended only when the fitted target equals the lattice count on both axes, Trim is off, the cells are at least 5 px (`REC_WEAK_CELL`), and the lattice is corroborated on both axes: an accepted D98 drift reading (flat, evenly sized cells), or chance-corrected edge support of at least 0.2 on both axes (`REC_WEAK_EDGE`). Otherwise Smooth (`no-grid`, now with the reason in the evidence). App reason: "The pixel grid is faint, but your size matches it, so Faithful follows it." The `weak` Smooth reason now reads "The pixel grid is faint and doesn't match your size, so Smooth redraws the picture at your size."

Choices made on L:

- **Threshold.** Agreement on L was flat for reduction thresholds from 1.1 to 1.5, so the existing 1.25 is reused and no constant is added for it.
- **Faithful, not the grid/Clean chooser, for weak grids.** On the nine L weak cases at their own size, Faithful matched a rater in 5, Clean alone in 5 and the existing chooser (mostly Clean) in 3. Faithful was chosen over Clean on the tie because Clean had 19 visual losses against the reference in the round-two line-up and Faithful one.
- **Exactly its own size.** An earlier version trusted a weak lattice within 1.25× of the target. It had 7 D40 losses on bench seeds 1–3 where the target was one to three cells off the lattice and Faithful resampled a misaligned grid. Requiring the exact size removed six. It costs nothing on L (the two affected L cases were no rater match either way).
- **Guards from the safety runs, not from the picks.** Each removes D40 losses found on the bench:
  - The 5 px cell floor: a 1-bit sprite with 4.6 px cells under two rounds of heavy JPEG (exact match 0.927 → 0.849).
  - Trim: three seedBase 2000 cases where the trimmed target matched a wrong weak lattice.
  - Corroboration: three soft-alpha variants of one local showcase sprite whose x axis borrowed its period with edge support 0.11–0.14 and a phase about a quarter cell off, with no accepted drift reading (exact match 0.256–0.397 → 0.178–0.236). Every bench gain without an accepted drift reading had edge support of at least 0.29 on both axes, so 0.2 sits between them.
  - Cost on the picks: none on L. On M the corroboration guard returns three cases to Smooth (edge support 0.16, 0.04 and 0.01, all with a rejected or no drift reading): one where both raters picked Smooth, two where one rater picked Faithful. Net −1 "either" match on M.
  - Because the guards were fitted on seedBase 1000 and 2000, seedBase 3000 is the fresh check.

## Agreement with the raters

**OBSERVED, local-only, not rights-cleared** (G: OBSERVED). Cells are matches with rater 1 / rater 2 / either rater. A match also counts a byte-identical output under another label. No candidate pixels changed: all 665 style outputs are byte-identical to 4449b09.

| Split | Cases | 4449b09 | D100 |
|---|---:|---|---|
| **L (tuning)** | 47 | 17 / 11 / 22 | **24 / 18 / 31** |
| **M (validation)** | 73 | 26 / 17 / 30 | **38 / 30 / 46** |
| X | 4 | 3 / 0 / 3 | 3 / 2 / 4 |
| G | 9 | 4 / 3 / 6 | 4 / 3 / 6 |
| All | 133 | 50 / 31 / 61 | 69 / 53 / 87 |

By rule, on the cases each rule now covers (before → after):

| Split | Cases now under | n | 4449b09 | D100 |
|---|---|---:|---|---|
| L | `weak-grid` (was Smooth) | 9 | 0 / 0 / 0 | 4 / 4 / 5 |
| L | `reduction-nearest` (was Faithful or Smooth) | 11 | 3 / 2 / 4 | 6 / 5 / 8 |
| L | weak at another size (Smooth, unchanged) | 4 | 2 / 1 / 2 | 2 / 1 / 2 |
| L | other rules (unchanged) | 23 | 12 / 8 / 16 | 12 / 8 / 16 |
| M | `weak-grid` | 9 | 0 / 0 / 0 | 4 / 5 / 7 |
| M | `reduction-nearest` | 21 | 5 / 4 / 7 | 13 / 12 / 16 |
| M | weak, not corroborated (Smooth, unchanged) | 3 | 1 / 1 / 1 | 1 / 1 / 1 |
| M | other rules (unchanged) | 40 | 20 / 12 / 22 | 20 / 12 / 22 |

52 of 133 recommendations change: 19 Smooth → Faithful (`weak-grid`), 18 Smooth → Nearest and 15 Faithful → Nearest (`reduction-nearest`).

Remaining misses that both raters share: cut-out sprites well below their lattice (8 cases; Nearest picked 2 and 3 times, against 17 and 15 of 25 on opaque scenes), where the raters split between Faithful, Clean and Smooth; and the `none` class. Neither split supports a rule for them yet.

## Why raters pick Nearest

**OBSERVED, local-only, not rights-cleared.** Nearest was picked 62 times (both raters together) at the 64 px preset and 11 times at the suggested size. It was never byte-identical to Faithful (0 of 133). So the preference is about reductions below the lattice, not the suggested size.

- **Not blur.** At reductions Faithful's mean neighbour lightness step (OKLab ΔL over 4-neighbour opaque pairs) equals Nearest's (0.118 and 0.118; Clean 0.104, Smooth 0.150). Faithful does not lose edge contrast.
- **Faithful leaves transparent bars on opaque scenes.** Of 30 opaque grid-route outputs that resample the lattice (`grid-then-resample`, `grid-reduce-k`), 24 have empty rows or columns: 1.6–7.8 % of the frame (for example M12, M14, M28 and L06 at 64 px). The lattice count's aspect differs from the source's by a cell or two, and contain fit then cannot fill the target. Nearest and Smooth fit the source aspect and fill it. None of the 10 opaque grid-locked outputs at the suggested size has bars. On the 20 reductions with bars, the raters picked Nearest 14 and 13 times and Faithful or Clean 5 times in total.
- **Nearest keeps source detail at the cost of the palette.** At the 33 reductions Nearest has a median of 1,484 colours (minimum 252; Faithful 29) and 96 % of its opaque pixels differ from every 4-neighbour (Faithful 15 %). Many of those colours are near-duplicates from compression. They are invisible at 64 px but make the export a poor fit for palette-based workflows. This is the trade-off D100 accepts: it is the style both raters chose.

Recommendation: a follow-up on Faithful's reduction path (not changed here): fit the lattice reduction to the source aspect so the frame is filled, and compare a nearest-cell reduction of the recovered cells, which would keep Nearest's crispness with Faithful's palette. Re-rate the reductions after that change; `reduction-nearest` may then give way to Faithful.

## Safety

**OBSERVED, procedural plus local-only fixtures (20 showcase crops), not rights-cleared.** Reference 4449b09. A case is worse under the D40 rule when the recommended output's snapped exact match drops by more than 0.03 and its ΔE or G8 recall gets worse.

**Bench** (`matrixCases` with the extra matrix plus `noGridCases`, 2,718 cases per seed base, recommended output):

| Seed base | Recommendations changed | D40 worse / better | Median | Mean | falseGridRecRate |
|---|---:|---|---|---|---|
| 1000 | 30 (all Smooth → Faithful) | **0** / 18 | 0.97355 → 0.97649 | 0.81986 → 0.82062 | 0 → 0 |
| 2000 | 23 | **0** / 13 | 0.97285 → 0.97620 | 0.81765 → 0.81814 | 0 → 0 |
| 3000 (fresh) | 35 | **0** / 11 | 0.96913 → 0.97199 | 0.81572 → 0.81621 | 0 → 0 |

The guards were fitted on seed bases 1000 and 2000, so 3000 is the fresh check. No bench case changes to Nearest, because bench targets equal the lattice.

**Comparison with reference tools** (`compare.mjs --seeds 1 --seed-base 1000`, 390 cases with the showcase crops): 4 recommendations change (Smooth → Faithful), worse 0, better 1, mean exact match of the recommended output 0.8521 → 0.8524. The no-grid scenes keep no lattice.

**Style judge** (`style-judge.mjs --engine current=. --engine old=git:4449b09`): every style's score is identical, as expected with no pixel changes. Only the recommended style changes, always Smooth → Faithful through `weak-grid`; raster cases do not change.

| Corpus | Ground-truth cases | Changed | Exact match W/T/L | D40 worse / better | Mean snapped exact match | Mean ΔE |
|---|---:|---:|---|---|---|---|
| Tuning seeds 101–112 | 3,361 | 46 | 7 / 39 / 0 | **2** / 12 | 0.8587 → 0.9016 | 0.130 → 0.090 |
| Held-out seeds 9001–9008 | 2,244 | 38 | 10 / 25 / 3 | **3** / 15 | 0.8483 → 0.8834 | 0.140 → 0.111 |

**Open limitation: five style-judge D40 losses.** Each is a weak lattice at its own size where Faithful is worse than Smooth:

- Lettering 9 cells tall: `gen-letters/mixel-detail/s111` (snapped exact match 0.19 → 0.10), `gen-letters/mixel-detail/s9007` (0.62 → 0.09) and `gen-letters/jpeg-heavy/s9003` (0.20 → 0.09).
- A UI frame: `proc-ui/gpt-alpha/s106` (0.85 → 0.72) and `proc-ui/jpeg-heavy/s9003` (0.86 → 0.72). Faithful gives the same flawed sampling in both (exact match 0.72016, G8 0.365).

No input the rule sees separates them from the gains. They have accepted drift readings, edge support of 0.35–0.83 and cells of 6–8 px, like the largest gains: lettering with drift +0.60 and with soft alpha +0.27. They are Faithful sampling errors that exist in 4449b09 too and that D100 now exposes by recommending Faithful. Sampling is out of scope here. The bench seeds 1–3 and the comparison, the safety gates of this task, have no loss. **Lead decision needed:** accept this limitation (as D98 did for its style-judge case), or keep `reduction-nearest` and drop `weak-grid` until Faithful's weak-lattice sampling is fixed. Dropping it gives up the largest rater-backed gain: L 0 → 5 and M 0 → 7 "either" matches.

## Unseen batch (live3)

32 new ImageGen images, 59 cases (preset, plus the suggested size where the engine gives one). The grid ratings in `.local/live3-truth` were not opened. Blind pick sheets with shuffled styles are in `.local/recommend-live3/picks/` (15 pages, `picks-template.tsv`), with the column key, the recommendations and the 4449b09 comparison in `.local/recommend-live3/key/` for a later rater.

Rule output only (no picks yet), 4449b09 → D100. **OBSERVED, local-only, not rights-cleared.**

| Change | Cases |
|---|---:|
| Smooth → Faithful (`weak-grid`) | 7 |
| Smooth → Nearest (`reduction-nearest`, weak) | 6 |
| Faithful → Nearest (`reduction-nearest`, grid) | 4 |
| Unchanged (12 `none` Smooth, 1 weak Smooth, 8 Faithful, 21 Clean) | 42 |

D100 recommends, at the preset: Nearest 10, Smooth 13, Clean 6, Faithful 3 (32 cases); at the suggested size: Clean 15, Faithful 12 (27 cases).

## Reproduction

The measurement scripts were run from the scratch directory of this session and are not committed: they are thin loops around `editorCandidates` and `convertCandidates` for the two engines (4449b09 loaded with `scripts/historical-engine.mjs`), the bench's `matrixCases` and `noGridCases`, `scoreCase`, and the D40 rule. The committed commands that reproduce the safety numbers:

```sh
cd prototype
node scripts/compare.mjs --seeds 1 --seed-base 1000 [--engine <4449b09>/prototype/src]
node scripts/style-judge.mjs --engine current=. --engine old=git:4449b09 --jobs 8
npm run bench -- --seeds 3
node scripts/style-judge.mjs --engine current=. --engine old=git:4449b09 --jobs 8 --holdout
```

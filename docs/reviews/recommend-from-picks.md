# Blind style picks, Faithful's empty bars and the recommendation, December 14, 2026 (D100)

**Status: branch `t3/recommend-from-picks`, engine 0.15.1, [decision D100](../planning/prototype-algorithm-design.md#deviations).** The round-two blind picks of the [style line-up](style-lineup.md#round-2--2026-12-14--engine-0150) were analysed for recommendation rules. The lead's decision (2026-12-14):

- **Nearest at reductions: rejected.** Nearest's median of 1,484 colours breaks the clean-palette requirement. The raters' preference pointed at a Faithful defect instead.
- **That defect is fixed (D100).** Faithful and Clean reductions left empty rows or columns on opaque pictures. They now fill the frame.
- **Faithful for a faint grid at its own size: dropped.** It had five style-judge D40 losses. The diagnosis below finds no sampling bug and no principled gate.

The recommendation rules are unchanged from 4449b09 (engine 0.15.0). A fresh blind line-up is ready for the raters to pick again. Those picks and the rules they led to are in [round three](recommend-round3.md).

## Evidence class

| Item | Value |
|---|---|
| Picks | Two independent blind raters, one pick each per case, 133 real AI-image cases (L 47, M 73, X 4, G 9). OBSERVED, local-only, not rights-cleared (G: OBSERVED) |
| Tuning / validation | L only / M only for the rule analysis. X and G are reported, not used |
| Cases | `prototype/scripts/style-lineup.mjs`: 64 px long side (preset) or the engine's suggested size, contain fit, automatic colours, no background removal, no Trim |
| Safety | Procedural plus local-only fixtures (20 showcase crops), not rights-cleared; reference 4449b09 |
| Toolchain | Node 25.0.0 for the measurements (repo target 24.22.1), at most 8 worker processes at below-normal priority |

Labels follow the [research index](../research-spikes/README.md#how-to-read-the-evidence). Images are named only by opaque case id.

## What both raters show

**OBSERVED, local-only, not rights-cleared.** The raters agree with each other on 60 of 133 cases (counting byte-identical outputs as one pick), so single cases are noisy. Three patterns hold for both raters on both splits:

- **A faint (`weak`) grid at its own size.** At the engine's suggested size the target equals the weak lattice. Main recommends Smooth there. Smooth matched a rater in 1 of the 21 L and M cases; Faithful matched in 14.
- **Well below the lattice.** At the 64 px preset most AI images have a lattice of 1.25 to 4.4 times as many cells. Main recommends Faithful (grid class) or Smooth (weak). Of these 33 cases (L, M and X), both raters picked Nearest in 12 and at least one in 25.
- **No grid.** On the 22 `none` cases no style wins for both raters (Nearest 7 and 10 picks, Clean 3 and 9, Smooth or the identical Faithful 12 and 2).

## Why raters picked Nearest

**OBSERVED, local-only, not rights-cleared.** Nearest was picked 62 times (both raters together) at the 64 px preset and 11 times at the suggested size. It was never byte-identical to Faithful (0 of 133).

- **Not blur.** At reductions Faithful's mean neighbour lightness step (OKLab ΔL over 4-neighbour opaque pairs) equals Nearest's (0.118 and 0.118; Clean 0.104, Smooth 0.150).
- **Faithful left empty bars on opaque pictures.** The cell count of a detected lattice rarely has the picture's exact shape: edge cells are partial, and AI cells are often a few percent taller than wide. Contain fit the count, so the resampled output was narrower or shorter than the frame. Of 30 opaque grid-route outputs that resample the lattice, 24 had empty rows or columns, covering 1.6–7.8 % of the frame (for example M12, M14, M28 and L06 at 64 px). Nearest and Smooth fit the picture and fill it. On the 20 reductions with bars, the raters picked Nearest 14 and 13 times and Faithful or Clean 5 times in total.
- **Nearest pays with its palette.** At the 33 reductions Nearest has a median of 1,484 colours (minimum 252; Faithful 29), and 96 % of its opaque pixels differ from every 4-neighbour (Faithful 15 %).

## The fix (D100)

**CODE-DERIVED** (`run` in [pipeline.ts](../../prototype/src/lib/core/pipeline.ts), the grid route after `fitBox`). On a class other than `exact` and without Trim, when the cell count's contain fit leaves padding:

- **The lock window.** A target within the lock window of the count on both axes (`|N − T| ≤ max(1, 0.02 T)`) is used whole: the lattice is re-solved at the target, as `grid-locked` already does at its own size.
- **The picture's shape.** A path that resamples on both axes (`grid-reduce-k` or `grid-then-resample` for both fits) fits the lattice's pixel extent instead of its cell count. That is the picture's shape, which Smooth and Nearest already use. A resampled lattice keeps no cell 1:1, so nothing is lost.

A real difference between the target and the picture still pads, as on every route. Exact art keeps its cells 1:1. Under Trim the box is the subject's own frame, so its padding is legitimate. A first version also fitted trimmed boxes to the picture: on bench seed base 3000 (one seed) that gave 30 changes, 18 D40 gains and one D40 loss (a soft-alpha glow sprite), so Trim was excluded. Both adjustments add a `fit:` evidence line.

### Bars before and after

**OBSERVED, local-only, not rights-cleared** (G: OBSERVED). Line-up cases as above, 4449b09 → D100. An opaque source is one with under 1 % of pixels below alpha 128, and a bar is any fully transparent edge row or column. Cells give the cases with bars and the largest bar as a share of the frame.

| Cases (opaque sources) | Size | n | Faithful and Clean, 4449b09 | D100 | Smooth, Nearest and Original (unchanged) |
|---|---|---:|---|---|---|
| Rated (L, M, X, G) | 64 px preset | 43 | 25 (≤ 7.8 %) | **1** (1.6 %)¹ | 1 (1.6 %)¹ |
| Rated | suggested | 36 | 1 (1.3 %) | **0** | 28 (≤ 8.2 %) |
| live3 (unseen) | 64 px preset | 16 | 5 (≤ 48.4 %)² | **0** | 0 |
| live3 | suggested | 15 | 0 | 0 | 9 (≤ 48.9 %)² |

¹ M17, a picture with no grid. Every style takes the raster route and rounds its 64 × 21 target to 63 columns.
² N32: a 221 × 113 lattice on a square picture (likely a halved period on one axis). Faithful used to keep the lattice's 2:1 shape; it now keeps the picture's.

On transparent sources, Faithful and Clean pad at the preset in 2 of 28 rated cases (from 11) and 0 of 16 live3 cases (from 8). No case pads on a side where the subject reaches the picture's edge, before or after, so the padding never forms a visible stripe. Smooth, Nearest and Original show such a stripe on one rated and one live3 case; their raster fit is unchanged.

D100 changes Faithful's and Clean's fitted size on 35 of the 133 rated cases (34 presets and M28 at its suggested size, which now re-solves its 159 × 100 lattice at 159 × 99) and on 13 of the 59 live3 cases. It changes one recommendation: M04 at 64 px goes from Faithful to Clean through the existing noisy-grid chooser. live3 recommendations are unchanged. A visual check of M28 and L13 at 64 px shows the bars gone and no visible distortion.

**Still open:** Smooth, Nearest and Original pad at the suggested size, whose shape is the grid's, not the picture's (28 rated cases, ≤ 8.2 %). They fit the picture on the raster route. Filling the frame there would trust the lattice's shape on a route that does not use the lattice, so it is left for a separate decision.

### Nearest picks against the new Faithful

**OBSERVED, local-only, not rights-cleared.** The 53 rated cases where at least one rater picked Nearest (73 picks), 4449b09 → D100:

| Measure | 4449b09 | D100 |
|---|---|---|
| Faithful has bars where Nearest has none | 21 | **0** |
| Faithful byte-identical to Nearest | 0 | 0 |
| Pixels that differ visibly between Faithful and Nearest (composited OKLab > 0.05, the line-up's measure), median | 0.32 | 0.29 |
| Cases under 20 % visibly different / under 10 % | 13 / 1 | 20 / 2 |

The bars are gone from every Nearest-picked case. Faithful still differs from Nearest on most pixels, because Nearest keeps every source colour. Whether the raters still prefer Nearest needs the fresh picks.

## Rules measured and not shipped

**OBSERVED, local-only, not rights-cleared** (G: OBSERVED). These rules were measured against the picks and are recorded so a later round can compare. Cells are matches with rater 1 / rater 2 / either rater; a match also counts a byte-identical output under another label. The last column is derived from the per-rule counts (the two rules cover disjoint cases).

| Split | Cases | 4449b09 (unchanged) | Both rules | Faint-grid rule alone |
|---|---:|---|---|---|
| **L (tuning)** | 47 | 17 / 11 / 22 | 24 / 18 / 31 | 21 / 15 / 27 |
| **M (validation)** | 73 | 26 / 17 / 30 | 38 / 30 / 46 | 30 / 22 / 37 |

- **Nearest at reductions** (`reduction-nearest`: lattice ≥ 1.25× the target, `d1`, Nearest a candidate). Rejected for its palette. The bars it worked around are fixed, so the reductions must be rated again.
- **Faithful for a faint grid at its own size** (`weak-grid`: target equals the weak lattice, no Trim, cells ≥ 5 px, drift accepted or edge support ≥ 0.2 on both axes). Dropped. On the style judge against 4449b09 it changed the recommendation on 46 of 3,361 tuning and 38 of 2,244 held-out ground-truth cases: D40 better 12 and 15, **worse 2 and 3**. Its bench result was clean: seed bases 1000, 2000 and 3000, D40 worse 0, better 18, 13 and 11.

### Diagnosis of the five style-judge losses

**OBSERVED, procedural (style-judge corpus).** In all five, Faithful's content is crisp and correct, but the whole frame sits one cell off the truth on the y axis. Each image holds N − 1 full rows plus a partial row at each end, and with the count fixed to the target, one of the two partial rows becomes a row. In the lattices the engine found, the two border cells measure 0.5 and 1.5 of a cell: an exact tie, and the tie went the other way from the truth. Smooth is registered to the picture's pixels, so it scores higher despite mixels and notches (checked visually on the UI frame and the lettering).

- **Four** (`proc-ui/gpt-alpha/s106`, `gen-letters/mixel-detail/s111`, `proc-ui/jpeg-heavy/s9003`, `gen-letters/jpeg-heavy/s9003`) are cases the synthetic generator marks `phaseAmbiguous`: the true first cut lies within 0.05 of half a cell, so a one-cell shift is an equally valid answer. The bench's `scoreCase` then scores the better alignment, but `style-judge.mjs` calls `scoreCase` without `truth` and scores them as losses.
- **The fifth** (`gen-letters/mixel-detail/s9007`) is not flagged: the true top sliver is 0.39 of a cell. The integer lock (period = length / N) set a 6.0 px period on 6.1 px cells, which turned it into a tie. This is grid detection, not sampling.
- **No gate.** Tie borders (within 0.06 of a cell) also occur on about a dozen of the rule's gains, including three of the four largest. Which sliver wins is a coin toss, so a gate on it would remove as many gains as losses.

The rule can return once the integer lock handles partial border cells, and the style judge honours `phaseAmbiguous`.

## Safety

Reference 4449b09. A case is worse under the D40 rule when the snapped exact match drops by more than 0.03 and its ΔE or G8 recall gets worse.

| Check | Cases | Outputs changed | D40 worse / better | Other |
|---|---:|---|---|---|
| Bench seed base 1000 (3 seeds, default and recommended output) | 2,718 | 0 / 0 | 0 / 0 | recommended median 0.97355 = 0.97355; falseGridRecRate 0 |
| Bench seed base 2000 | 2,718 | 0 / 0 | 0 / 0 | median 0.97285 =; falseGridRecRate 0 |
| Bench seed base 3000 (fresh) | 2,718 | 0 / 0 | 0 / 0 | median 0.96913 =; falseGridRecRate 0 |
| Comparison with reference tools (seed base 1000, with the showcase crops) | 390 | 0 | 0 / 0 | mean exact match 0.8521 = |
| Style judge, tuning seeds 101–112 | 3,361 ground truth + 399 raster | 0 in every style and the recommendation | 0 / 0 | style means identical |
| Style judge, held-out seeds 9001–9008 | 2,244 + 399 | 0 | 0 / 0 | identical |

**OBSERVED, procedural plus local-only fixtures (20 showcase crops), not rights-cleared.** No synthetic case is touched: their targets equal the lattice, or the lattice has the picture's shape. D100 acts only where a real image's cell count has a different shape from the picture at a size that resamples. The evidence for it is the bar count on real images: tuned on the rated cases and confirmed on the unseen live3 batch, 5 → 0. **VERIFIED:** the committed and showcase ratchets hold, and `npm test` passes (the `reduceToTarget` 100 ms timing test fails only under parallel load, in code D100 does not touch).

## Fresh blind line-up

Rendered with the D100 engine and `--blind-seed pixilate-style-lineup-r3-d100 --blind-picks`: the same 173 rows (L 47, M 73, X 4, G 9, showcase S 40), sizes and decoding as round 2, with fresh shuffles. Rater pages: `.local/style-lineup-r3/picks/` (35 pages, rows in `pick-rows.json`). Key: `.local/style-lineup-r3/key/results.json` (column order, recommendation, grid class), kept apart from the pages. Agreement with the new picks will be reported once they exist.

## Unseen batch (live3)

The blind pick sheets from the first round of this task are in `.local/recommend-live3/` (15 pages; key in `key/`). The grid ratings in `.local/live3-truth` were not opened. They were re-rendered with the D100 engine and a fresh shuffle (seed `pixilate-recommend-live3-d100-fill`; the earlier pre-D100 set is kept in `.local/recommend-live3-r1/`, never rated). The rules are those of 4449b09, so live3 recommends, at the preset, Smooth 19, Faithful 7 and Clean 6, and at the suggested size Clean 15, Smooth 7 and Faithful 5.

## Reproduction

The measurement scripts were run from the scratch directory of this session and are not committed: they are thin loops around `editorCandidates`, `convert` and `convertCandidates` for the two engines (4449b09 loaded with `scripts/historical-engine.mjs`), the bench's `matrixCases` and `noGridCases`, `scoreCase`, and the D40 rule. The committed commands:

```sh
cd prototype
node scripts/compare.mjs --seeds 1 --seed-base 1000 [--engine <4449b09>/prototype/src]
node scripts/style-judge.mjs --engine current=. --engine old=git:4449b09 --jobs 8 [--holdout]
cd .. && node prototype/scripts/style-lineup.mjs --engine current=. --blind-seed pixilate-style-lineup-r3-d100 --blind-picks --out .local/style-lineup-r3
```

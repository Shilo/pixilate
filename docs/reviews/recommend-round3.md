# Recommendation from blind style picks, round three, December 14, 2026 (D104, D107, D108)

Status: three recommendation rules, engine 0.15.6, measured against main at engine 0.15.5. No converted pixel changes; only which style is recommended. This continues [round two](recommend-from-picks.md).

## Evidence class

- **OBSERVED, local-only, not rights-cleared:** blind picks by two raters (GPT 6.2 Sol and Claude Fable 5.2) on real AI images, referred to by opaque index. The raters are models, not people.
- **OBSERVED, procedural plus local-only fixtures:** bench, comparison and style judge.
- **CODE-DERIVED:** rule descriptions, from `recommend()` in `prototype/src/lib/core/pipeline.ts`.

Development data: 133 cases. The round-three picks apply, except that the 22 cases D105 changed use the later blind vote between new Clean, old Clean, Nearest and Smooth. A pick of old Clean matches nothing the engine now makes. Validation data: the live3 batch, 58 cases from 32 images. No rule or threshold was tuned on it. Every match below was recomputed on the merged engine, but the raters saw earlier renders (engine 0.15.1 for development, 0.15.3 for live3). D103 has since changed Smooth, Nearest and Original at the suggested size, and those pixels were not rated again.

A pick counts as a match when its image is identical to the recommended one.

## The rules

| Row | Situation | Before | Now | Reason shown (English) |
|---|---|---|---|---|
| D107 | Weak grid at exactly its own size, Trim off, cells ≥ 5 px, both axes confirmed (accepted drift reading, or edge support ≥ 0.2), no border tie | Smooth | Faithful | The pixel grid is faint, but your size matches it, so Faithful follows it. |
| D108 | Confident (not exact, not second-difference) grid at its own size, Trim off, Clean declined by the older rules, but outline kept, agreement ≥ 90 % and ≥ 12 noise-orphan pixels | Faithful | Clean | Your size matches the picture's pixel grid, so Clean tidies its stray pixels. |
| D104 | The D105 path: opaque picture, more than 16× smaller on both axes, no grid or a weak grid that also shrinks; no Trim, background removal or manual grid | Smooth | Clean | You're making it much smaller, so Clean keeps the picture's own colors and crisp details. |

D108 adds no new threshold: 90 % and 12 pixels are the older noisy-grid limits. D107 has a tie guard: when exactly half a cell (within 1 % of the cell) is left over at both borders of an axis, the grid's position there is undecided and Smooth stays. D104 reads the same function that switches Clean to source colours, so the two cannot drift apart, but adds a class check: D106 also sends clear grids through that path, and the raters agreed on no style there. The reasons are translated in all ten locales.

## Agreement with the raters

Matches before (main, 0.15.5) → after:

| Data | Cases | Sol | Fable | Either |
|---|---:|---|---|---|
| Development, all | 133 | 40 → 58 | 42 → 63 | 57 → 81 |
| – L | 47 | 9 → 15 | 13 → 20 | 16 → 23 |
| – M | 73 | 24 → 34 | 23 → 36 | 33 → 48 |
| – other sets | 13 | 7 → 9 | 6 → 7 | 8 → 10 |
| – at the 64 px preset | 71 | 23 → 25 | 25 → 31 | 37 → 43 |
| – at the suggested size | 62 | 17 → 33 | 17 → 32 | 20 → 38 |
| Validation (live3), all | 58 | 17 → 25 | 17 → 22 | 23 → 31 |
| – at the 64 px preset | 32 | 7 → 12 | 5 → 7 | 8 → 13 |
| – at the suggested size | 26 | 10 → 13 | 12 → 15 | 15 → 18 |

Per rule, on the cases it changes:

| Rule | Data | Cases | Sol | Fable | Either |
|---|---|---:|---|---|---|
| D107 | L | 8 | 1 → 5 | 1 → 6 | 2 → 7 |
| D107 | M | 9 | 0 → 6 | 0 → 5 | 0 → 7 |
| D107 | X | 1 | 0 → 1 | 0 → 1 | 0 → 1 |
| D107 | live3 | 7 | 0 → 2 | 2 → 4 | 2 → 4 |
| D108 | L | 3 | 0 → 1 | 0 → 1 | 0 → 1 |
| D108 | M | 5 | 0 → 4 | 0 → 3 | 0 → 4 |
| D108 | live3 | 1 | 0 → 1 | 0 → 1 | 0 → 1 |
| D104 | L | 5 | 1 → 2 | 1 → 2 | 1 → 2 |
| D104 | M | 16 | 5 → 5 | 2 → 7 | 5 → 9 |
| D104 | G | 1 | 0 → 1 | 0 → 0 | 0 → 1 |
| D104 | live3 | 10 | 1 → 6 | 1 → 3 | 1 → 6 |

What the tables do not show:

- **D104 has real losers.** On development, three cases where both raters chose Smooth now get Clean (L22, M16 and M33 presets), and Sol's total on M does not move.
- **One live3 case has no grid and both raters picked Faithful** (V20 preset). With no grid, Faithful is the same image as Smooth, so this was a match before D104 and is not now. Counted that way, the 20 votes on the ten live3 cases are Clean 9, Nearest 8, Smooth 2 and Original 1. Clean leads, but Nearest, which no rule picks here, is close behind.
- **D107 gains nothing on live3 cutouts.** On the four transparent ones Clean has 4 of 8 votes, Smooth 2 and Faithful 2. Its gain there comes from the three opaque ones. Clean at a weak grid's own size is a question for new data, because live3 is validation only.
- **D108 rests on few changed cases:** nine in all, three of them without a rater match either way.

## Consistency with the older Clean rules

- **`light-touch-clean`** (≥ 97 % agreement) is unchanged. At the suggested size, raters split almost evenly between Faithful and Clean in round three, which is expected for images that differ in under 3 % of pixels. D108 extends the same direction down to 90 %.
- **`noisy-grid-clean`** fires once in the round-three development picks, and neither rater chose Faithful or Clean. That is no evidence for a change.
- **D108 keeps both noise gates.** Without the 12-pixel floor, Clean was recommended on the D63 sparks sprite, where it deletes a spark; the test caught it.

## Tried and not shipped

- **The weak rule inside the lock window.** Allowing a target one or two cells off the weak count gave 2 D40 losses at bench seed base 1000 (`terrain/bicubic-x8`, `proc-ui/gpt-image-like`), both off-by-one counts. The rule needs the exact count.
- **The half-cell border tie** (`gen-letters/mixel-detail/s9007`). Its y axis is 54 px for 9 cells. `lockGrid` uses exactly 6 px cells, the phase lands on half a cell, and the merge order decides which border sliver disappears. The earlier report blamed the integer lock's period; the tie is the cause. Two fixes in `lockGrid` resolved it: solving both assignments with the count-constrained cuts, and keeping the sliver at the stronger edge. Both broke the committed drift-heavy ratchet (median snapped exact match 0.971 → 0.917), for example `proc-blob/drift-heavy` 0.976 → 0.675. Under drift the truth can keep a partial row at both borders, and the edges do not say which one to drop. The tie stays open in detection; the recommendation avoids it.
- **A wider tie guard.** Within 5 % of half a cell it also cleared the loss, but returned two real images to Smooth (L24 and M11 at the suggested size) where both raters had picked Faithful. The exact tie changes none of the 29 weak real images at their suggested size.

## Safety

**OBSERVED, procedural plus local-only fixtures, not rights-cleared.** Main at d84e09d (engine 0.15.5) against this branch, all on the merged code. A case is worse under the per-case rule (D40) only when snapped exact match drops by more than 0.03 and color error or thin-feature recall is also worse.

| Check | Cases | Style or default outputs changed | Recommendations changed | D40 worse / better (recommended) |
|---|---:|---:|---:|---|
| Bench seed base 1000 (3 seeds) | 2,718 | 0 | 37 | 0 / 18 |
| Bench seed base 2000 | 2,718 | 0 | 34 | 0 / 13 |
| Bench seed base 3000 | 2,718 | 0 | 47 | 0 / 11 |
| Comparison with reference tools, seed base 1000 | 390 | not compared | 7 | see below |
| Style judge, tuning seeds | 3,361 + 399 raster | 0 | 44 + 0 | 0 / 14 |
| Style judge, held-out seeds | 2,244 + 399 raster | 0 | 32 + 0 | 0 / 13 |
| Style judge, seeds 9101–9108 (first use) | 2,235 | 0 | 43 | **1 / 11** |
| Style judge, seeds 9201–9208 (first use) | 2,244 | 0 | 34 | **1 / 17** |

The bench runs predate the tie guard. The guard fires on one bench case (seed base 1000, a lost gain), so that row is the measured 38 and 19 less one (CODE-DERIVED). The judge runs include the guard.

falseGridRecRate is 0 at every seed base. The recommended median rises from 0.9736 to 0.9765, 0.9732 to 0.9762 and 0.9691 to 0.9720. The committed and showcase ratchets hold, and the baseline is unchanged.

- **The tie guard costs more gains than the loss it prevents.** Without it, the held-out seeds had 37 changes, 1 worse and 17 better. The loss was `gen-letters/mixel-detail/s9007` (snapped exact match 0.62 → 0.09, the tie described above). The guard removes it together with 4 gains. In 3,600 further procedural cases the tie came up 9 times, and Faithful was the better style every time. The guard is kept because the acceptance rule allows no worse case, and Smooth there is what main already recommends.
- **Two losses remain on seeds used for the first time**, against 28 gains in 4,479 cases: `proc-ui/blur-light/s9108` (0.97 → 0.90) and `proc-ui/drift/s9207` (0.99 → 0.94). In the first, the drift reading spaces the rows at 8.17 px where the truth is 7.96, the middle of the picture is flat, and the bottom outline lands one row off. In the second, under heavy drift, the column spacing comes out at 5.93 px where the truth is 6, and the left edge is drawn two cells wide. In the first case no logged grid measure separates it from neighbouring gains, so no guard was fitted to it.
- **The comparison reports raw exact match only.** Its mean goes from 0.8521 to 0.8523. One case is worse without being a D40 loss: `mz-front/bicubic-x8/s0` under D108, raw 0.207 → 0.161, snapped (from the bench) 0.048 → 0.037. Color error is about 0.80 for both styles there, so neither is a good result.
- **D104 is not tested by these suites.** No bench or judge case reaches it. Its evidence is the blind picks only.
- The runs used Node 25.0.0, the installed version, not the project's 24.22.1. Both engines ran on the same version.

The app's Mountain lake sample (1586×992 to 64×40, no grid) now opens on Clean. The browser smoke test that expected Smooth there was updated.

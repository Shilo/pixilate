# Clean on the grid route: visual and ground-truth audit

December 13, 2026 · Node 24.22.1 · engines 0.14.6 (`887e3e3`), 0.14.10 (`719a31f`) and 0.14.11 (this change)

**Result.** On gridded input, Clean 0.14.10 was almost the same as Clean 0.14.6, and it was closer to Faithful than its name suggests. Where it did differ from Faithful on real pixel art, about two of every three changed cells moved away from the reference. Engine 0.14.11 narrows the isolated-cell rule on grid cells ([D76](../planning/prototype-algorithm-design.md#deviations)). That halves the damage and keeps the useful repairs, on the tuning seed and on two held-out seeds. It also makes Clean differ from Faithful less often (0.45 % → 0.25 % of pixels), and Clean still has slightly more wrong cells than Faithful on degraded real art. Clean still cannot remove a wrong pixel that the generator drew as a full, crisp cell. That limit is a consequence of protecting eyes, highlights and texture, and it is the main open question for the owner.

Evidence labels follow the project rules. Numbers that use the showcase crops are **OBSERVED, local-only, not rights-cleared**. The procedural rows can be reproduced from the repository alone.

## Method

[clean-sheets.mjs](../../prototype/scripts/clean-sheets.mjs) converts each input three ways on the grid route (Faithful, Clean from a reference revision loaded from Git, current Clean), writes contact sheets and records numbers per case. Background removal is `auto`, fit is stretch, colours are automatic.

| Kind | Input | Target | Truth | Cases |
| --- | --- | --- | --- | ---: |
| native | A true sprite degraded by one of six AI-like presets (`gpt-image-like`, `gemini-like`, `mixel-detail`, `drift-heavy`, `jpeg-heavy`, `fake-alpha`) | The sprite's own size | The sprite | 192 |
| defects | The same, over a sprite with injected wrong cells, under `nonint-nn`, `gpt-image-like` and `gemini-like` | The sprite's own size | The sprite without the injected cells | 96 |
| reduce | An exact ×8 enlargement reduced to 1/2 and 2/3, and a `gpt-image-like` input reduced to 1/2 | Smaller than native | None | 101 |
| app-native | The bundled samples and the example image | Detected grid size | None | 5 |

Sprites: the six procedural fixtures at seeds 1 and 2 (12) and the 20 local showcase crops, which are real pixel art at native resolution. No real AI photographs of pixel art were available on this machine (`.local/samples` is empty), so "real images" here means real pixel art under synthetic AI degradation.

Measures:

- **Differs from Faithful**: share of output pixels more than 0.05 apart in OKLab (an alpha mismatch counts).
- **Moved towards / away**: of the cells Clean changed from Faithful, how many ended closer to the truth and how many farther.
- **Wrong cells**: cells more than 0.05 from the truth.
- **Per-case rule**: the D40 criterion. A case is worse only if `emSnap` falls by more than 0.03 and the mean colour error also rises.
- **Injected defects** (this audit's own model, **INFERRED** to resemble cell-level AI errors): near-shade and random-colour stray cells inside the art, opaque islands beside it, pinholes, filled staircase corners (jaggies) and one-cell outline gaps. Density is about 1.2 % of opaque cells for strays and 0.2–0.4 % for the others. Precision figures below depend on that density.

Seed 1 was used for every decision. Seeds 2 and 3 were run once, after the rule was fixed.

## Findings

### 1. The 0.14.7–0.14.10 Clean changes rarely fire on gridded art

**OBSERVED.** Clean at `887e3e3` and at `719a31f` gave different pixels in 7 of 394 cases, one pixel each (5 native, 1 bundled sample at two sizes). All seven are the letter-corner rule (D74) keeping a corner. Against the truth the total moved by one cell (85,469 → 85,468 wrong). Stroke restoration (D71, D72) restored no cell in the 64 exact reductions, and the opening rule (D73) never applied. Those rules need exact-grid reductions with thin isolated strokes or enclosed openings, which the showcase art does not contain at these sizes. Their own fixtures remain the evidence for them.

| Old Clean better | Current (0.14.10) better | Same pixels |
| ---: | ---: | ---: |
| 0 | 1 case by one cell (6 more differ with no truth or no change in wrong cells) | 387 of 394 |

### 2. Clean was close to Faithful, and its differences were mostly losses

**OBSERVED**, seed 1, engine 0.14.10.

| Kind | Differs from Faithful (mean) | Identical to Faithful | Identical with noise orphans left | Moved towards / away | Cases better / worse than Faithful |
| --- | ---: | ---: | ---: | ---: | ---: |
| native (192) | 0.45 % | 60 | 3 | 836 / 1,867 | 39 / 69 |
| defects (96) | 0.41 % | 42 | 30 | 662 / 489 | 30 / 16 |
| app-native (5) | 1.44 % | 0 | 0 | n/a | n/a |
| reduce (101) | 2.91 % | 26 | 7 | n/a | n/a |

Split by source, the procedural sprites barely register (15 towards, 6 away over 72 native cases). The losses come from the showcase art (821 towards, 1,861 away over 120 cases), which has far more deliberate one-pixel detail: about 33 true isolated cells per output.

### 3. Which rule does the damage

**OBSERVED**, seed 1, native cases on the grid-locked path, from switching one rule off at a time and from a log of every isolated-cell decision (9,000 decisions; the logging run was stopped before the last sprites).

| Rule (0.14.10) | Towards | Away | Reading |
| --- | ---: | ---: | --- |
| Isolated cell, near colour (ΔE < 0.08), full cell, outside a flat field | 102 | 380 | Flattens texture |
| Isolated cell, near colour, all 8 neighbours one colour | 102 | 96 | Even |
| Isolated cell, mixed (dominance < 0.6), ≥ 5 neighbours agree | 505 | 42 | The real sampling noise |
| Isolated cell, mixed, ≤ 4 neighbours agree, ΔE ≥ 0.15 | 186 | 590 | Detail sampled off-centre |
| Isolated cell, mixed, ≤ 4 neighbours agree, ΔE < 0.15 | 214 | 185 | Even |
| Accent keep (D58), cells it protects | 11 would improve | 550 would be lost | Protection is right on real art |
| Staircase corner (`pixelPerfect`) | 15 | 232 | See remaining failures |

The first three isolated-cell rows count decisions in both truth kinds; the accent and corner rows count native cases only.

### 4. Injected defects: what Clean restores

**OBSERVED**, seed 1, 96 cases. "Restored" means the output shows the cell as the truth has it.

| Defect | Injected | Faithful | Clean 0.14.6 and 0.14.10 | Clean 0.14.11 |
| --- | ---: | ---: | ---: | ---: |
| Stray cell, near shade | 1,257 | 617 | 697 | 662 |
| Stray cell, random colour | 621 | 75 | 85 | 82 |
| Island beside the subject | 258 | 44 | 48 | 48 |
| Pinhole | 192 | 5 | 6 | 6 |
| Outline gap | 110 | 4 | 4 | 4 |
| Jaggy (filled staircase corner) | 218 | 24 | 91 | 88 |

Faithful already restores half of the near-shade strays because the palette merges them. Clean adds little: a crisp wrong cell has full dominance, and most random-colour strays contrast with every neighbour, so the accent rule keeps them as possible eyes or glints. Features that would separate them were tested and rejected:

- "All 8 neighbours one colour and no cell of this colour within 3 cells" selects 534 strays and pinholes but also both 1-px eyes of `proc-blob`, a unique glint in an inventory icon and two sparks in a skill icon. It would break the D58 protection.
- Closing a one-cell break between two outline cells matches 5 places in the true outlined sprites for about 20 injected gaps, and many more on lineless art.

### 5. Failure classes

Counts are seed 1; "old" is 0.14.6, which equals 0.14.10 here to within one cell.

| Class | Measure | Old Clean | Clean 0.14.11 | Verdict |
| --- | --- | ---: | ---: | --- |
| Texture and one-pixel detail flattened | Cells moved away from the truth, native | 1,867 | 1,097 | New better; still present |
| Mixed cells and sampling noise left in | Cells moved towards the truth, native | 836 | 556 | Old better on this count; net is new better (−1,031 → −541) |
| Stray pixels left in | Injected strays not restored, of 1,878 | 1,096 | 1,134 | Both bad |
| Islands and pinholes left in | Not restored, of 450 | 396 | 396 | Both bad |
| Jaggies left in | Not restored, of 218 | 127 | 130 | Both bad |
| Deliberate corners removed | Corner edits away from the truth, native | 232 | unchanged rule | Both bad |
| Outline gaps left open | Not restored, of 110 | 106 | 106 | Both bad |
| Outline repainted on a failed grid | `onebit-ss/jpeg-heavy`: 514 silhouette cells recoloured | 482 away | 482 away | Both bad (grid detection reads 2276 × 2276 cells) |
| Eyes or highlights removed | Accent cells changed | 0 | 0 | Both fine |

## The change in 0.14.11 (D76)

On native grid-route cells, an isolated cell is replaced by the most common neighbouring colour only when:

1. its dominance is below 0.6 and either five or more opaque neighbours hold that colour or the cell is within ΔE 0.15 of it, or
2. all eight neighbours hold that colour and the cell is within ΔE 0.08.

The accent keep, the dither and pure-cell protections and every other pass are unchanged. The raster route and the cleanup that follows a grid reduction keep the earlier rule, because the evidence above is for native grid cells only.

**OBSERVED.** Current Clean against Clean at `719a31f`, both against the truth. Showcase rows are local-only, not rights-cleared.

| Seed | Kind | Sprites | Cases | Moved towards / away, before | After | Wrong cells before → after | Cases better / worse / same (wrong cells) | Largest per-case loss |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 (tuning) | native | procedural | 72 | 15 / 6 | 13 / 6 | 3,025 → 3,027 | 0 / 2 / 70 | 0.09 % of cells |
| 1 (tuning) | native | showcase | 120 | 821 / 1,861 | 543 / 1,091 | 82,443 → 82,219 | 53 / 29 / 38 | 0.49 % |
| 1 (tuning) | defects | procedural | 36 | 19 / 11 | 17 / 11 | 795 → 797 | 0 / 2 / 34 | 0.09 % |
| 1 (tuning) | defects | showcase | 60 | 643 / 478 | 503 / 205 | 23,561 → 23,522 | 18 / 11 / 31 | 0.39 % |
| 2 (held out) | native | procedural | 72 | 30 / 22 | 27 / 20 | 1,270 → 1,272 | 1 / 3 / 68 | 0.09 % |
| 2 (held out) | native | showcase | 120 | 825 / 1,394 | 536 / 587 | 74,380 → 74,149 | 55 / 21 / 44 | 0.51 % |
| 2 (held out) | defects | procedural | 36 | 22 / 10 | 19 / 10 | 359 → 362 | 0 / 3 / 33 | 0.09 % |
| 2 (held out) | defects | showcase | 60 | 746 / 600 | 625 / 311 | 29,591 → 29,545 | 13 / 13 / 34 | 0.29 % |
| 3 (held out) | native | procedural | 72 | 22 / 23 | 17 / 20 | 2,854 → 2,859 | 0 / 5 / 67 | 0.25 % |
| 3 (held out) | native | showcase | 120 | 890 / 1,288 | 605 / 548 | 88,292 → 88,079 | 51 / 20 / 49 | 0.78 % |
| 3 (held out) | defects | procedural | 36 | 20 / 9 | 18 / 6 | 312 → 313 | 1 / 1 / 34 | 0.17 % |
| 3 (held out) | defects | showcase | 60 | 745 / 459 | 623 / 201 | 29,147 → 29,118 | 13 / 12 / 35 | 0.42 % |

Reading the table:

- The gain is on the showcase art and holds on both held-out seeds. Cells moved away from the truth fall by 41 %, 58 % and 57 % on native cases.
- On the procedural sprites the change is neutral within a few cells. The committed gates therefore cannot see the gain; they only show that nothing regressed.
- Counting wrong cells, some cases lose a few cells (largest 0.78 % of the image) because the old rule's hits and misses happened to net positive there. Under the D40 per-case rule no case is worse and none is better, in any kind on any seed (0 of 288 per seed): the changes are too small to move `emSnap` by 0.03.
- The wrong-cell totals are dominated by a few inputs where the grid itself was misread; they are the same in every column and do not affect the differences.

Distinctness. The change makes Clean **less** different from Faithful, because most of the old difference was damage. **OBSERVED**, seeds 1 / 2 / 3:

| Measure | 0.14.10 | 0.14.11 |
| --- | ---: | ---: |
| native: pixels differing from Faithful (mean) | 0.45 / 0.47 / 0.46 % | 0.25 / 0.26 / 0.23 % |
| native: identical to Faithful, of 192 | 60 (seed 1) | 71 / 71 / 73 |
| native: identical with noise orphans left | 3 (seed 1) | 9 / 8 / 13 |
| defects: pixels differing from Faithful (mean) | 0.41 / 0.43 / 0.37 % | 0.27 / 0.29 / 0.25 % |
| defects: identical to Faithful, of 96 | 42 (seed 1) | 45 / 43 / 46 |
| defects: identical with noise orphans left | 30 (seed 1) | 31 / 32 / 34 |

On the five bundled-sample cases the mean difference from Faithful falls from 1.44 % to 0.74 %, and on the 101 reductions from 2.91 % to 2.83 % (16 outputs change). Neither set has a truth, so this audit cannot say whether those changes are gains.

Clean is still not better than Faithful on the native cases overall. Seed 1 wrong cells: Faithful 84,690, Clean 0.14.10 85,468, Clean 0.14.11 85,246; Clean beats Faithful in 39 cases and loses in 63 (39 and 69 before). On the defect cases Clean is ahead: 24,409 against 24,319, 31 cases better and 12 worse (30 and 16 before). The owner's goal of a Clean that is visibly different and better is therefore not met by this change. It removes about half of the harm; the visible difference has to come from the open items below.

Recommendation. **OBSERVED** on 840 procedural trials (six sprites, seven presets, seeds 1–20, canvas options): 801 keep their rule. 26 move from "light-touch Clean" to Faithful because Clean is now identical to it, 7 leave "noisy-grid Clean" (3 to Faithful, 4 to light touch), 6 move to Clean (5 light touch, 1 noisy grid).

Gates. **OBSERVED**, Node 24.22.1, before (719a31f) and after on the same machine. `npm run bench -- --seeds 1` (906 cases): `emSnapRec` 0.9874 and `emSnap` 0.9595 unchanged, no per-case metric of the reference output moved, 0 errors, false-grid rate 0. The recommended candidate changed in 76 cases (56 to Clean, 20 to Faithful); the mean score of the recommended output rose from 0.9763 to 0.9774 and it equals the best candidate in 74.8 % of cases, up from 72.9 %. Its per-case score rose in 141 cases and fell in 82; the largest fall is 0.022. `node scripts/compare.mjs --seeds 1` (390 cases, showcase rows local-only): the engine's score rose in 49 cases and fell in 19, sum +0.19; the largest fall is 0.016 (`mc-tile16/bicubic-x8`), so no case is worse under the D40 rule. The median fell from 0.9883 to 0.9874. Wins and losses against the reference tools moved by at most one case per tool. No baseline was rewritten. `npm test`: 16 files, 384 passed, 2 expected failures, 22 skipped, with the committed and the local showcase ratchets passing. `npm run check`: 0 errors.

## Remaining failures

1. **Crisp stray pixels, islands and pinholes stay.** No tested cell-level feature separates them from eyes, glints and texture dots at useful precision. Removing them needs either an owner decision to give up lone accents without a twin, or evidence from outside the cell grid.
2. **Staircase corners.** `pixelPerfect` moves 15 cells towards the truth and 232 away on the native cases, and it restores 67 of the 194 injected jaggies that Faithful leaves. No tested feature (arm length, transparency, colour share, contrast, which side is paper) separates a drawn corner from an added one. The rule is unchanged here. It is a style normalisation and should be an owner decision: keep, or limit to strokes with paper on both sides.
3. **Broken outlines at native size.** Nothing repairs a one-cell outline gap unless the image is an exact-grid reduction.
4. **Outline rebuild after a failed grid.** When grid detection reads every pixel as a cell (seen on `onebit-ss/jpeg-heavy`), the reduction's outline rebuild recolours a white outline. The cause is upstream in grid detection.
5. **Reductions.** They have no truth here. Clean differs most from Faithful on them (about 3 %), through the reducer's own orphan and outline passes, which this audit did not score.
6. **Mixed cells in busy areas.** 0.14.11 gives up about a third of the old rule's correct repairs (836 → 556 on seed 1) to avoid twice as many wrong ones.

## Reproduce

```
cd prototype
node scripts/clean-sheets.mjs                                   # sheets and numbers vs 887e3e3
PIXILATE_REFERENCE=719a31f node scripts/clean-sheets.mjs --no-sheets --kind native,defects --seed 1
PIXILATE_REFERENCE=719a31f node scripts/clean-sheets.mjs --no-sheets --kind native,defects --seed 2
PIXILATE_REFERENCE=719a31f node scripts/clean-sheets.mjs --no-sheets --kind native,defects --seed 3
node scripts/clean-sheets.mjs --filter terrain/jpeg --tile 500 --rows 1 --cols truth,clean,overlay   # close-up
npm test && npm run check
```

Sheets, `index.txt` and `stats.json` go to the gitignored `.local/clean-sheets/`. Without the local showcase crops the script runs the procedural sprites and the bundled samples only.

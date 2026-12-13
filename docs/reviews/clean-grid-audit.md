# Clean on the grid route: visual and ground-truth audit

December 13, 2026 · Node 24.22.1 · engines 0.14.6 (`887e3e3`), 0.14.10 (`719a31f`), 0.14.14 (round 1) and 0.14.15 (round 2)

**Result.** On gridded input, Clean 0.14.10 was almost the same as Clean 0.14.6, and it was closer to Faithful than its name suggests. Where it did differ from Faithful on real pixel art, about two of every three changed cells moved away from the reference. Engine 0.14.14 narrows the isolated-cell rule on grid cells ([D79](../planning/prototype-algorithm-design.md#deviations)). That halves the damage and keeps the useful repairs, on the tuning seed and on two held-out seeds. It also makes Clean differ from Faithful less often (0.45 % → 0.25 % of pixels), and Clean still has slightly more wrong cells than Faithful on degraded real art. Clean still cannot remove a wrong pixel that the generator drew as a full, crisp cell. That limit is a consequence of protecting eyes, highlights and texture. The owner has since decided to keep it: Clean does not remove a lone accent without a twin.

**Round 2.** Two questions from round 1 were tested. Restricting the staircase pass does not pay: every restriction tried gives up 10–90 % of the repaired jaggies for a net gain under 0.1 % of wrong cells, so the pass is unchanged. Engine 0.14.15 then gives Clean its own purpose on a grid, a tidier palette ([D80](../planning/prototype-algorithm-design.md#deviations)): a near-duplicate shade that is sprinkled through the picture folds into the larger colour it resembles. On real generated pixel art, Clean now uses about three colours fewer than Faithful and differs from it on about 2 % of the pixels, up to 19 % on a noisy scene, with no lost subject, shading or eye in the sheets viewed. On true pixel art under synthetic degradation every recovered shade is a real one, so the same rule costs fidelity there: about 0.6 % more wrong cells than round 1, and 18 of 864 case runs worse under the per-case rule. Because of that cost, a Clean that folded a shade is not recommended automatically; the recommendation stays with Faithful and the user chooses the tidier palette.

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

| Defect | Injected | Faithful | Clean 0.14.6 and 0.14.10 | Clean 0.14.14 |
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

| Class | Measure | Old Clean | Clean 0.14.14 | Verdict |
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

## The change in 0.14.14 (D79)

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

| Measure | 0.14.10 | 0.14.14 |
| --- | ---: | ---: |
| native: pixels differing from Faithful (mean) | 0.45 / 0.47 / 0.46 % | 0.25 / 0.26 / 0.23 % |
| native: identical to Faithful, of 192 | 60 (seed 1) | 71 / 71 / 73 |
| native: identical with noise orphans left | 3 (seed 1) | 9 / 8 / 13 |
| defects: pixels differing from Faithful (mean) | 0.41 / 0.43 / 0.37 % | 0.27 / 0.29 / 0.25 % |
| defects: identical to Faithful, of 96 | 42 (seed 1) | 45 / 43 / 46 |
| defects: identical with noise orphans left | 30 (seed 1) | 31 / 32 / 34 |

On the five bundled-sample cases the mean difference from Faithful falls from 1.44 % to 0.74 %, and on the 101 reductions from 2.91 % to 2.83 % (16 outputs change). Neither set has a truth, so this audit cannot say whether those changes are gains.

Clean is still not better than Faithful on the native cases overall. Seed 1 wrong cells: Faithful 84,690, Clean 0.14.10 85,468, Clean 0.14.14 85,246; Clean beats Faithful in 39 cases and loses in 63 (39 and 69 before). On the defect cases Clean is ahead: 24,409 against 24,319, 31 cases better and 12 worse (30 and 16 before). The owner's goal of a Clean that is visibly different and better is therefore not met by this change. It removes about half of the harm; the visible difference has to come from the open items below.

Recommendation. **OBSERVED** on 840 procedural trials (six sprites, seven presets, seeds 1–20, canvas options): 801 keep their rule. 26 move from "light-touch Clean" to Faithful because Clean is now identical to it, 7 leave "noisy-grid Clean" (3 to Faithful, 4 to light touch), 6 move to Clean (5 light touch, 1 noisy grid).

Gates. **OBSERVED**, Node 24.22.1, before (719a31f) and after on the same machine. `npm run bench -- --seeds 1` (906 cases): `emSnapRec` 0.9874 and `emSnap` 0.9595 unchanged, no per-case metric of the reference output moved, 0 errors, false-grid rate 0. The recommended candidate changed in 76 cases (56 to Clean, 20 to Faithful); the mean score of the recommended output rose from 0.9763 to 0.9774 and it equals the best candidate in 74.8 % of cases, up from 72.9 %. Its per-case score rose in 141 cases and fell in 82; the largest fall is 0.022. `node scripts/compare.mjs --seeds 1` (390 cases, showcase rows local-only): the engine's score rose in 49 cases and fell in 19, sum +0.19; the largest fall is 0.016 (`mc-tile16/bicubic-x8`), so no case is worse under the D40 rule. The median fell from 0.9883 to 0.9874. Wins and losses against the reference tools moved by at most one case per tool. No baseline was rewritten. `npm test`: 16 files, 384 passed, 2 expected failures, 22 skipped, with the committed and the local showcase ratchets passing. `npm run check`: 0 errors.

## Round 2: restricting the staircase pass (no change)

Round 1 left one question open: should `pixelPerfect` act only on strokes with the same paper on both sides? **OBSERVED**, round 1 engine, native and defect cases as above, one restriction at a time. A corner that fails the restriction keeps its place in the candidate order, as the letter-corner rule does. "Jaggies fixed" counts injected staircase corners the output shows as the truth has them, minus those Faithful already shows (24 of 218, 25 of 211 and 27 of 222 on seeds 1, 2 and 3).

| Restriction | Seed | Native: moved towards / away | Defects: towards / away | Jaggies fixed | Native wrong cells |
| --- | --- | ---: | ---: | ---: | ---: |
| None (current rule) | 1 | 556 / 1,097 | 520 / 216 | 64 | 85,246 |
| Same colour inside the bend and outside both arms (the proposal) | 1 | 543 / 928 | 450 / 138 | 8 | 85,115 |
| The same, and the outer diagonal | 1 | 543 / 926 | 449 / 137 | 8 | 85,115 |
| The corner cell is a mixture (dominance < 0.8) | 1 | 549 / 918 | 447 / 122 | 5 | 85,095 |
| The stroke is darker than every side by 0.1 | 1 | 541 / 958 | 479 / 155 | 33 | 85,134 |
| One arm runs straight for two more cells | 1 | 547 / 1,004 | 473 / 171 | 24 | 85,175 |
| Outside both arms is one colour | 1 | 551 / 1,025 | 498 / 187 | 47 | 85,185 |
| Outside both arms is one colour | 2 (held out) | 559 / 536 (none: 563 / 607) | 628 / 291 (644 / 321) | 69 (77) | 75,360 (75,421) |
| Outside both arms is one colour | 3 (held out) | 618 / 494 (622 / 568) | 619 / 186 (641 / 207) | 50 (67) | 90,875 (90,938) |
| The paper differs on at least one side | 1 | 552 / 1,047 | 509 / 189 | 56 | 85,211 |
| The paper differs on at least one side | 2 (held out) | 563 / 561 | 630 / 303 | 63 (77) | 75,386 |
| The paper differs on at least one side | 3 (held out) | 617 / 521 | 627 / 188 | 54 (67) | 90,906 |

Reading the table:

- The proposal removes 169 of the 1,097 cells moved away, and 56 of the 64 repaired jaggies. Most injected jaggies sit on outlines, where the paper differs on the two sides, so the restriction switches the pass off exactly where it works.
- The two milder restrictions hold on the held-out seeds, but each gives up 10–27 % of the repairs to remove 46–74 cells moved away. The native wrong-cell total improves by 32–63 cells of 75,000–91,000 (under 0.1 %) and the defect total does not improve.
- No case is worse or better under the per-case rule for any row: the pass changes too few cells.

Verdict: no restriction is kept. None separates a drawn corner from an added one; each trades repairs for damage at about the same rate. The pass stays a style normalisation.

## Round 2: the Clean palette (0.14.15, D80)

**Why.** Faithful and Clean differed on 0.25 % of native pixels after round 1. The owner requires each style to have a purpose of its own. On the raster route Clean is the flatter, tidier palette; this change gives it the same purpose on a grid. Faithful keeps the exact recovered colours.

**What the palettes look like.** **OBSERVED.** On the 288 truth cases Faithful's palette is already smaller than the truth's (mean 10.8 colours against 15.8 on native cases): the showcase art uses many close shades and the palette builder merges those within 0.045. A new colour that the truth does not have is rare there. On real generated pixel art the picture is different: one material is often shaded with four to seven shades 0.05–0.07 apart, sprinkled among each other. So the truth cases can only measure what a fold costs; whether it helps has to be judged on real images.

**The rule** ([tidyPalette](../../prototype/src/lib/core/cleanup.ts), before the other Clean rules, native grid-route cells only). Colour *i* folds into a colour *j* that covers more cells when all of these hold:

1. *i* is sprinkled: its cells have fewer than 2 same-colour 8-neighbours on average, and it lies in at least 10 separate pieces.
2. *i*, and every colour already folded into it, is within 0.08 of *j*. The distance is toe-corrected OKLab with the a and b differences doubled.
3. Fewer than half of *i*'s cells are exact (pure) cells.
4. The sampled cell colours of *i* and *j* form a continuum: along the line from *j* to *i*, the cells in the middle third number at least a quarter of the cells around *i*. Cells that straddle an edge (dominance below 0.6) are not counted.

*j* keeps its own colour, so no entry is averaged and no cell moves further than 0.08. The closest pair folds first. The raster route, exact grids, an imported palette and the cleanup after a reduction do not use the rule.

**How each condition was chosen.** **OBSERVED**, seed 1, 192 native cases: wrong cells, and cases worse than Clean at `719a31f` under the per-case rule (the round 1 Clean has none). For the real images (the 19 of the first set that have a grid; local-only, not rights-cleared): mean share of pixels where Clean differs from Faithful. Every variant requires fewer than 2 same-colour neighbours and doubles the a and b differences; the purity condition was added after the first row.

| Variant | Native wrong cells | Cases worse | Real images: differs from Faithful |
| --- | ---: | ---: | ---: |
| Round 1 Clean (no fold) | 85,246 | 0 | not run |
| Within 0.08, at least 3 pieces | 86,389 | 14 | 1.84 % |
| Within 0.08, any number of pieces | 86,461 | 15 | not run |
| Within 0.08, at least 10 pieces | 85,965 | 8 | 1.77 % |
| Within 0.10, at least 10 pieces | 86,908 | 12 | not run |
| Within 0.08, at least 10 pieces, continuum ≥ 0.25 (**chosen**) | 85,704 | 6 | 1.80 % |
| Within 0.08, at least 6 pieces, continuum ≥ 0.5 | 85,561 | 3 | 1.26 % (run with 3 pieces) |

Doubling the a and b differences was chosen from a per-colour count on seed 1 (each Faithful colour folded into its nearest larger colour, 1,325 candidates): with a plain distance a fold added 0.43 wrong cells per recoloured cell, with the doubled one 0.24, because a ramp of one material is mostly a lightness ramp. The piece count protects small details: without it the two golds of a 10-cell belt buckle on a real sprite merged. The continuum test keeps two colours that the picture really separates. At 0.25 it costs nothing on the real images and removes a third of the remaining loss on the truth; at 0.5 (the value for an evenly spread colour) it also stops the folds that make the real images tidier.

**Against the truth.** **OBSERVED**, current Clean against the round 1 Clean. Seed 1 was used for tuning; seeds 2 and 3 were run once with the final rule. Showcase rows are local-only, not rights-cleared.

| Seed | Kind | Sprites | Cases | Cases with a fold | Colours: truth / Faithful / before / after | Wrong cells before → after | Differs from Faithful before → after | Cases worse (per-case rule) | Largest `emSnap` fall |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 (tuning) | native | procedural | 72 | 0 | 4.2 / 4.6 / 4.5 / 4.5 | 3,027 → 3,027 | 0.06 → 0.06 % | 0 | 0 |
| 1 (tuning) | native | showcase | 120 | 30 | 22.9 / 14.6 / 13.8 / 13.4 | 82,219 → 82,677 | 0.36 → 0.68 % | 8 | 0.113 |
| 1 (tuning) | defects | procedural | 36 | 0 | 4.2 / 4.3 / 4.3 / 4.3 | 797 → 797 | 0.16 → 0.16 % | 0 | 0 |
| 1 (tuning) | defects | showcase | 60 | 10 | 22.9 / 17.4 / 17.0 / 16.8 | 23,522 → 23,714 | 0.33 → 0.48 % | 1 | 0.036 |
| 2 (held out) | native | procedural | 72 | 1 | 4.2 / 4.6 / 4.4 / 4.4 | 1,272 → 1,268 | 0.17 → 0.17 % | 0 | 0 |
| 2 (held out) | native | showcase | 120 | 32 | 22.9 / 14.6 / 13.7 / 13.3 | 74,149 → 74,697 | 0.32 → 0.69 % | 5 | 0.098 |
| 2 (held out) | defects | procedural | 36 | 0 | 4.2 / 4.3 / 4.3 / 4.3 | 362 → 362 | 0.15 → 0.15 % | 0 | 0 |
| 2 (held out) | defects | showcase | 60 | 9 | 22.9 / 17.7 / 17.2 / 17.0 | 29,545 → 29,639 | 0.37 → 0.67 % | 2 | 0.051 |
| 3 (held out) | native | procedural | 72 | 1 | 4.2 / 4.7 / 4.6 / 4.6 | 2,859 → 2,859 | 0.08 → 0.08 % | 0 | 0 |
| 3 (held out) | native | showcase | 120 | 33 | 22.9 / 14.5 / 13.7 / 13.2 | 88,079 → 88,588 | 0.31 → 0.74 % | 0 | 0.025 |
| 3 (held out) | defects | procedural | 36 | 0 | 4.2 / 4.3 / 4.3 / 4.3 | 313 → 313 | 0.13 → 0.13 % | 0 | 0 |
| 3 (held out) | defects | showcase | 60 | 8 | 22.9 / 17.4 / 17.1 / 16.9 | 29,118 → 29,292 | 0.32 → 0.44 % | 2 | 0.043 |

Reading the table:

- Stated tolerance: Clean has at most 1 % more wrong cells than the round 1 Clean on the native and defect totals. Measured: +0.54 %, +0.72 % and +0.56 % on native cases (seeds 1, 2, 3) and +0.79 %, +0.31 % and +0.59 % on defect cases. Against Faithful, Clean now has 1.2 %, 0.8 % and 0.5 % more wrong cells on native cases.
- The rule is silent on the procedural sprites (2 folds in 324 case runs) and fires on about a quarter of the showcase cases. It never moved towards the truth on balance: the folded shades were real ones.
- **Per-case losses.** 9, 7 and 2 case runs (seeds 1, 2, 3; 18 of 864) are worse than the round 1 Clean under the per-case rule; the list follows. The largest falls are a 16 × 16 texture tile (`emSnap` −0.113 and −0.098), whose texture is a sprinkle of close shades by design, and three character sprites with dense palettes (−0.03 to −0.06). In several of them the wrong-cell count is unchanged or lower: the folded shades were within 0.05 of their target, which `emSnap` counts and the wrong-cell measure does not.
- The injected-defect repairs are unchanged (jaggies shown correctly: 87, 101 and 95, against 88, 102 and 94).

Cases worse under the per-case rule (`emSnap` change):

- Seed 1: `mc-tile16/gpt-image-like` −0.113, `mc-tile16/mixel-detail` −0.070, `mz-front/gpt-image-like` −0.052, `mz-front/drift-heavy` −0.052, `vxace-side/drift-heavy` −0.049, `potion/fake-alpha` −0.042, `pip/jpeg-heavy` −0.040, `fire/gpt-image-like` −0.033, `pip/defects+gpt-image-like` −0.036.
- Seed 2: `mc-tile16/gpt-image-like` −0.098, `mz-front/gpt-image-like` −0.055, `pip/gemini-like` −0.040, `pip/mixel-detail` −0.037, `mz-front/fake-alpha` −0.036, `mz-front/defects+gpt-image-like` −0.051, `pip/defects+gemini-like` −0.035.
- Seed 3: `mz-front/defects+gpt-image-like` −0.043, `pip/defects+gpt-image-like` −0.032.

These losses are the price of the purpose, not a defect that tuning removed: a texture made of close, sprinkled shades is what the rule tidies, on a true sprite and on a generated one alike. The project's acceptance rule (no case worse) is therefore **not met for the Clean style measured against the truth**. It is met for the recommended output, because of the recommendation change below. Keeping the rule is an owner decision.

**On real generated images.** **OBSERVED, local-only, not rights-cleared**, with [clean-real.mjs](../../prototype/scripts/clean-real.mjs): every image converted on the grid route at its suggested size, old Clean at `719a31f`. The first set (26 images) was used while choosing the rule. The second set (40 images) was run once with the final rule.

| Set | Images | With a grid | Colours: Faithful / old Clean / Clean (mean) | Images with a fold | Cells recoloured by folds (mean, largest) | Differs from Faithful: old Clean → Clean (mean) | Differs on ≥ 1 % of pixels |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Tuning | 26 | 19 | 23.2 / 22.7 / 21.0 | 9 | 2.6 %, 18.9 % | 1.22 → 1.80 % | 5 |
| Held out | 40 | 26 | 30.0 / 29.9 / 26.4 | 17 | 2.6 %, 12.8 % | 2.16 → 2.05 % | 14 |

- The effect is concentrated in larger pictures with shaded surfaces (scenes, tiles, detailed objects of about 80 cells a side and up). There Clean drops up to 12 colours and differs from Faithful on 2–10 % of the pixels. A mossy stone tile lost its two speckle greys and went from six moss greens to three; flat stone faces are visibly flatter.
- Small sprites (about 50 cells a side and below) have too few cells of any shade to count as a sprinkle. Clean stays within 0.5 % of Faithful on them, as after round 1.
- On the held-out set the old Clean differed from Faithful slightly more than the new one does. Most of the old difference was the isolated-cell rule that round 1 narrowed; the new difference is the palette.
- **Visual check** (10 of the 45 sheets viewed at full size, including the largest changes of both sets and two characters with eyes): no subject lost, no shading collapsed (silver stays silver, ramps keep dark, middle and light), eyes and glints present, dithered skies unchanged. The difference is clear in the close-ups and subtle at thumbnail size.
- The 21 images without a detected grid are not affected: their Clean is the raster route.

**Style judge.** **OBSERVED**, [style-judge.mjs](../../prototype/scripts/style-judge.mjs), 3,760 cases (3,361 with ground truth, 399 raster), tuning seeds 101–112, showcase and study images local-only.

| Compared with | Style | Ground truth W / T / L | Outputs changed | Raster W / T / L | Blank (current, reference) | Clean differs from Faithful (current, reference) |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| `719a31f` (before both rounds) | Clean | 167 / 3,145 / 49 | 546 | 8 / 386 / 5 | 1.2 %, 1.2 % | 2.30 %, 2.54 % |
| `719a31f` | Faithful | 0 / 3,361 / 0 | 0 | 0 / 399 / 0 | 1.0 %, 1.0 % | |
| Round 1 (`6378ef2`) | Clean | 8 / 3,329 / 24 | 67 | 0 / 399 / 0 | 1.2 %, 1.2 % | 2.30 %, 2.23 % |
| Round 1 (`6378ef2`) | Faithful | 0 / 3,361 / 0 | 0 | 0 / 399 / 0 | 1.0 %, 1.0 % | |

The judge's corpus is small sprites, where the palette rule rarely fires (67 of 3,361 outputs). Where it fires it loses to the truth three times as often as it wins, as in the audit above; the largest loss is `potion/bilinear8` (`emSnap` −0.063), the others are below 0.01. Both rounds together win 167 and lose 49. The blank counts did not move.

**Recommendation.** A Clean that folded a shade is a style choice, not a light touch, so the recommendation now stays with Faithful whenever `report.cleanup.changed.tidy` is above zero (rule `grid`, evidence "Clean tidied the palette"). Without this, the recommended output's score fell in 75 of 906 benchmark cases, by up to 0.070, because folds within 0.05 still count as agreement.

**Gates.** **OBSERVED** against the round-1 engine (6378ef2). `bench --seeds 1` (906 cases): the headline is identical (`emSnapRec` 0.9874, `emSnap` 0.9595, recommended 0.9774, errors 0, false-grid rate 0) and the share of cases whose recommendation is the best candidate rises from 0.7476 to 0.7667. Per case the recommended score rises in 31, falls in 48, by at most 0.0097, and none is worse under the D40 rule; the recommendation moves from Clean to Faithful in 121 cases. `compare.mjs --seeds 1` (390 cases): 5 up, 4 down, largest fall 0.0097, none worse under D40, target-size interior match 0.9874 unchanged. Engine tests: 18 files, 420 passed, 2 expected failures, 22 skipped. App tests: 169 passed, including parity. Both type checks pass. No baseline was rewritten.

## Remaining failures

1. **Crisp stray pixels, islands and pinholes stay.** No tested cell-level feature separates them from eyes, glints and texture dots at useful precision. Removing them needs either an owner decision to give up lone accents without a twin, or evidence from outside the cell grid.
2. **Staircase corners.** `pixelPerfect` moves 15 cells towards the truth and 232 away on the native cases, and it restores 67 of the 194 injected jaggies that Faithful leaves. No tested feature (arm length, transparency, colour share, contrast, which side is paper, a mixed corner cell) separates a drawn corner from an added one. Round 2 measured the restrictions and kept none.
3. **Broken outlines at native size.** Nothing repairs a one-cell outline gap unless the image is an exact-grid reduction.
4. **Outline rebuild after a failed grid.** When grid detection reads every pixel as a cell (seen on `onebit-ss/jpeg-heavy`), the reduction's outline rebuild recolours a white outline. The cause is upstream in grid detection.
5. **Reductions.** They have no truth here. Clean differs most from Faithful on them (about 3 %), through the reducer's own orphan and outline passes, which this audit did not score.
7. **Clean's palette costs fidelity on true pixel art.** The fold cannot tell a noisy generated ramp from a deliberate texture of close shades. See the per-case losses above.
8. **Small sprites are still close to Faithful.** The palette rule needs a sprinkle of at least ten pieces, so Clean differs from Faithful by well under 1 % on sprites of about 50 cells a side and below.
6. **Mixed cells in busy areas.** 0.14.14 gives up about a third of the old rule's correct repairs (836 → 556 on seed 1) to avoid twice as many wrong ones.

## Reproduce

```
cd prototype
node scripts/clean-sheets.mjs                                   # sheets and numbers vs 887e3e3
PIXILATE_REFERENCE=719a31f node scripts/clean-sheets.mjs --no-sheets --kind native,defects --seed 1
PIXILATE_REFERENCE=719a31f node scripts/clean-sheets.mjs --no-sheets --kind native,defects --seed 2
PIXILATE_REFERENCE=719a31f node scripts/clean-sheets.mjs --no-sheets --kind native,defects --seed 3
node scripts/clean-sheets.mjs --filter terrain/jpeg --tile 500 --rows 1 --cols truth,clean,overlay   # close-up
PIXILATE_REFERENCE=6378ef2 node scripts/clean-sheets.mjs --no-sheets --kind native,defects --seed 1   # round 2 against round 1
PIXILATE_REFERENCE=719a31f node scripts/clean-real.mjs --in <folder of real images>            # source | Faithful | old Clean | Clean
node scripts/style-judge.mjs --engine current=. --engine old=git:719a31f --jobs 8
npm test && npm run check
```

Sheets, `index.txt` and `stats.json` go to the gitignored `.local/clean-sheets/` (`clean-real.mjs`: `.local/clean-sheets-2/`). The staircase restrictions and the rule variants were temporary switches in the working tree and are not in the code. Without the local showcase crops the script runs the procedural sprites and the bundled samples only.

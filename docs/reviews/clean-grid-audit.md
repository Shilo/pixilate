# Clean on the grid route: visual and ground-truth audit

December 13, 2026 · Node 24.22.1 · engines 0.14.6 (`887e3e3`), 0.14.10 (`719a31f`), 0.14.14 (round 1); the palette rule of rounds 2 and 3 carries no version yet (D92)

**Result.** On gridded input, Clean 0.14.10 was almost the same as Clean 0.14.6, and it was closer to Faithful than its name suggests. Where it did differ from Faithful on real pixel art, about two of every three changed cells moved away from the reference. Engine 0.14.14 narrows the isolated-cell rule on grid cells ([D91](../planning/prototype-algorithm-design.md#deviations)). That halves the damage and keeps the useful repairs, on the tuning seed and on two held-out seeds. It also makes Clean differ from Faithful less often (0.45 % → 0.25 % of pixels), and Clean still has slightly more wrong cells than Faithful on degraded real art. Clean still cannot remove a wrong pixel that the generator drew as a full, crisp cell. That limit is a consequence of protecting eyes, highlights and texture. The owner has since decided to keep it: Clean does not remove a lone accent without a twin.

**Rounds 2 and 3.** Restricting the staircase pass does not pay: every restriction tried gives up 10–90 % of the repaired jaggies for a net gain under 0.1 % of wrong cells, so the pass is unchanged. Round 2 gave Clean its own purpose on a grid, a tidier palette ([D92](../planning/prototype-algorithm-design.md#deviations)): a near-duplicate shade that is sprinkled through the picture folds into the larger colour it resembles. As first built it made 18 of 864 truth case runs worse under the per-case rule, all of them small sprites, so it could not be accepted. Round 3 adds one gate: nothing folds unless the drawing holds at least 100 opaque cells per palette colour. With the gate no truth case is worse (0 of 864 case runs, seeds 1–3; largest `emSnap` fall 0.018), and the rule still fires on 15 of 26 held-out real generated images, where Clean uses 3.4 colours fewer than Faithful on average and differs from it on about 2 % of the pixels. The recommendation logic is unchanged.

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

## The change in 0.14.14 (D91, merged as engine 0.14.19)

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

### Silhouette cells (after the merge onto main)

**What went wrong.** **OBSERVED.** After the merge onto main (`aab9f37`), the style judge gave Clean 169 wins, 3,149 ties and 43 losses on its truth cases, with 5 trials worse under the per-case rule (`emSnap` down more than 0.03 with mean ΔE or G8 worse): two dot sprites and three icon sprites, each with about 30 to 50 opaque cells, so one cell is 2–3 % of the score. Switching the rules off one at a time on the 559 trials that differ from main attributes every one of them, and all 16 changed raster-suite trials, to the narrowed isolated-cell rule above. The palette fold changes 2 trials and loses none.

The cells behind the 5 losses are all on the outline of the sprite. Six are mixed cells (dominance 0.25–0.56) far from their neighbours (ΔE 0.18–0.48) with 1 to 5 opaque neighbours, of which 1 of 1, 2 of 3, 2 of 4 or 4 of 5 hold the most common colour: next to transparency a cell cannot have five agreeing neighbours, so condition 1 could never hold. One is a full cell within ΔE 0.057 of its neighbours, 2 of 6 agreeing: condition 2 needs all eight.

**The fix.** A cell with fewer than eight opaque neighbours is a silhouette cell. It is replaced when:

1. its dominance is below 0.6 and either half of its opaque neighbours hold the most common colour or it is within ΔE 0.15 of it, or
2. it is within ΔE 0.08 of that colour (the rule from before 0.14.14).

Interior cells keep the two conditions above. The reason for the split: the narrowing protects one-pixel texture, and texture is inside the subject; the outline is where blur, soft alpha and off-centre sampling leave mixed and off-shade cells. No constant is added.

**Variants tried.** **OBSERVED**, the 559 changed judge trials (tuning seeds) and the seed 1 truth audit, against main.

| Silhouette rule | Judge W / T / L (543 truth trials) | Worse under the per-case rule | Seed 1 native: cells towards / away from the truth |
| --- | ---: | ---: | ---: |
| Main (rule before 0.14.14 everywhere) | reference | reference | 814 / 1,834 |
| None (same as interior) | 169 / 331 / 43 | 5 | 729 / 1,285 |
| Mixed cell: 5 of 8 scaled to the neighbours present | 153 / 359 / 31 | 2 | 732 / 1,293 |
| Mixed cell: more than half | 148 / 366 / 29 | 2 | 735 / 1,304 |
| Mixed cell: half or more | 132 / 385 / 26 | 1 | 737 / 1,311 |
| Rule before 0.14.14 on every silhouette cell | 97 / 432 / 14 | 0 | 800 / 1,400 |
| Mixed cell: half or more; near shade as before 0.14.14 (**chosen**) | 132 / 394 / 17 | 0 | 769 / 1,363 |

**Result.** **OBSERVED** against main (`aab9f37`), both Clean changes together.

| Check | Clean | Worse under the per-case rule | Faithful |
| --- | ---: | ---: | ---: |
| Judge, tuning seeds 101–112, truth W / T / L | 132 / 3,212 / 17 (400 changed) | 0 | 0 / 3,361 / 0 |
| Judge, held-out seeds 9001–9008, truth W / T / L | 88 / 2,150 / 6 (255 changed) | 0 | 0 / 2,244 / 0 |
| Judge, raster suite W / T / L (both seed sets) | 8 / 387 / 4 (15 changed) | not defined | 0 / 399 / 0 |
| Truth audit seed 1: native wrong cells main → now | 85,468 → 85,578 | 0 | |
| Truth audit seed 2 (held out) | 75,653 → 75,791 | 0 | |
| Truth audit seed 3 (held out) | 91,146 → 91,393 | 0 | |

- The real-art benefit of the narrowing is kept: on seed 1 native cases Clean moves 1,363 cells away from the truth against 1,834 on main (1,285 without the silhouette clause), and 769 towards it against 814.
- The palette rule is untouched: on the held-out real images it still folds in 15 of 26, with 26.5 colours against Faithful's 30.0 (local-only, not rights-cleared).
- The native wrong-cell totals are slightly above main's. That is the cost of the palette fold on the larger truth pictures (see Round 3).
- **The raster-suite losses are proxy noise, and they are not the raster route.** The suite's name means "no ground truth". The three bundled samples are gridded pixel art, so their Clean runs on the grid route (native cells, then a reduction) and the narrowed rule applies to the native cells. In the 15 changed trials the proxy score moves by −0.010 to +0.014, from a change of at most 0.004 in mean ΔE against an area-downscaled reference; feature survival is equal in 14 and higher in one. The 4 counted losses (one lighthouse size, three potion sizes) are score changes of 0.003–0.010 and the 8 wins are of the same size. No continuous-tone image changed.

**Gates.** **OBSERVED** against main (`aab9f37`), both runs made for this check. `bench --seeds 1` (906 cases): `emSnapRec` 0.9874, `emSnap` 0.9595, best 0.9805, errors 0 and false-grid rate 0 are identical; the recommended score moves from 0.9763 to 0.9765 and the share of cases whose recommendation is the best candidate from 0.7333 to 0.7429. Per case the recommended score rises in 121, falls in 77, by at most 0.026, and none is worse under the per-case rule. `compare.mjs --seeds 1` (390 cases): 15 up, 6 down, largest fall 0.026, none worse under the per-case rule; target-size interior match 0.9872 → 0.9863. Engine tests: 20 files, 442 passed, 2 expected failures, 22 skipped, with both ratchets against the unchanged baseline. Two pinned recommendation texts in `pipeline.test.js` follow the rule (light-touch agreement 100 → 99.4 %; the textured-art case still declines Clean, agreement 92.9 → 89.3 %). App tests: 169 passed after regenerating the potion thumbnail (the cat thumbnail is main's again). Both type checks pass. No baseline was rewritten.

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

## Rounds 2 and 3: the Clean palette (D92)

**Why.** Faithful and Clean differed on 0.25 % of native pixels after round 1. The owner requires each style to have a purpose of its own. On the raster route Clean is the flatter, tidier palette; this change gives it the same purpose on a grid. Faithful keeps the exact recovered colours.

**What the palettes look like.** **OBSERVED.** On the 288 truth cases Faithful's palette is already smaller than the truth's (mean 10.8 colours against 15.8 on native cases): the showcase art uses many close shades and the palette builder merges those within 0.045. A new colour that the truth does not have is rare there. On real generated pixel art the picture is different: one material is often shaded with four to seven shades 0.05–0.07 apart, sprinkled among each other. So the truth cases can only measure what a fold costs; whether it helps has to be judged on real images.

**The rule** ([tidyPalette](../../prototype/src/lib/core/cleanup.ts), before the other Clean rules, native grid-route cells only). Colour *i* folds into a colour *j* that covers more cells when all of these hold:

0. The size gate (round 3): the drawing holds at least 100 opaque cells per palette colour in use. Otherwise nothing folds.
1. *i* is sprinkled: its cells have fewer than 2 same-colour 8-neighbours on average, and it lies in at least 10 separate pieces.
2. *i*, and every colour already folded into it, is within 0.08 of *j*. The distance is toe-corrected OKLab with the a and b differences doubled.
3. Fewer than half of *i*'s cells are exact (pure) cells.
4. The sampled cell colours of *i* and *j* form a continuum: along the line from *j* to *i*, the cells in the middle third number at least a quarter of the cells around *i*. Cells that straddle an edge (dominance below 0.6) are not counted.

*j* keeps its own colour, so no entry is averaged and no cell moves further than 0.08. The closest pair folds first. The raster route, exact grids, an imported palette and the cleanup after a reduction do not use the rule.

**How each condition was chosen (round 2, before the gate).** **OBSERVED**, seed 1, 192 native cases: wrong cells, and cases worse than Clean at `719a31f` under the per-case rule (the round 1 Clean has none). For the real images (the 19 of the first set that have a grid; local-only, not rights-cleared): mean share of pixels where Clean differs from Faithful. Every variant requires fewer than 2 same-colour neighbours and doubles the a and b differences; the purity condition was added after the first row.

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

**Against the truth, round 2 (no gate; superseded by round 3 below).** **OBSERVED**, the round 2 Clean against the round 1 Clean. Seed 1 was used for tuning; seeds 2 and 3 were run once with the final rule. Showcase rows are local-only, not rights-cleared.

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

These losses are why round 2 was not accepted. Round 3 removes them.

**On real generated images, round 2 (no gate).** **OBSERVED, local-only, not rights-cleared**, with [clean-real.mjs](../../prototype/scripts/clean-real.mjs): every image converted on the grid route at its suggested size, old Clean at `719a31f`. The first set (26 images) was used while choosing the rule. The second set (40 images) was run once with the final rule.

| Set | Images | With a grid | Colours: Faithful / old Clean / Clean (mean) | Images with a fold | Cells recoloured by folds (mean, largest) | Differs from Faithful: old Clean → Clean (mean) | Differs on ≥ 1 % of pixels |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Tuning | 26 | 19 | 23.2 / 22.7 / 21.0 | 9 | 2.6 %, 18.9 % | 1.22 → 1.80 % | 5 |
| Held out | 40 | 26 | 30.0 / 29.9 / 26.4 | 17 | 2.6 %, 12.8 % | 2.16 → 2.05 % | 14 |

- The effect is concentrated in larger pictures with shaded surfaces (scenes, tiles, detailed objects of about 80 cells a side and up). There Clean drops up to 12 colours and differs from Faithful on 2–10 % of the pixels. A mossy stone tile lost its two speckle greys and went from six moss greens to three; flat stone faces are visibly flatter.
- Small sprites (about 50 cells a side and below) have too few cells of any shade to count as a sprinkle. Clean stays within 0.5 % of Faithful on them, as after round 1.
- On the held-out set the old Clean differed from Faithful slightly more than the new one does. Most of the old difference was the isolated-cell rule that round 1 narrowed; the new difference is the palette.
- **Visual check** (10 of the 45 sheets viewed at full size, including the largest changes of both sets and two characters with eyes): no subject lost, no shading collapsed (silver stays silver, ramps keep dark, middle and light), eyes and glints present, dithered skies unchanged. The difference is clear in the close-ups and subtle at thumbnail size.
- The 21 images without a detected grid are not affected: their Clean is the raster route.

**Style judge, round 2 (no gate).** **OBSERVED**, [style-judge.mjs](../../prototype/scripts/style-judge.mjs), 3,760 cases (3,361 with ground truth, 399 raster), tuning seeds 101–112, showcase and study images local-only.

| Compared with | Style | Ground truth W / T / L | Outputs changed | Raster W / T / L | Blank (current, reference) | Clean differs from Faithful (current, reference) |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| `719a31f` (before both rounds) | Clean | 167 / 3,145 / 49 | 546 | 8 / 386 / 5 | 1.2 %, 1.2 % | 2.30 %, 2.54 % |
| `719a31f` | Faithful | 0 / 3,361 / 0 | 0 | 0 / 399 / 0 | 1.0 %, 1.0 % | |
| Round 1 (`6378ef2`) | Clean | 8 / 3,329 / 24 | 67 | 0 / 399 / 0 | 1.2 %, 1.2 % | 2.30 %, 2.23 % |
| Round 1 (`6378ef2`) | Faithful | 0 / 3,361 / 0 | 0 | 0 / 399 / 0 | 1.0 %, 1.0 % | |

The judge's corpus is small sprites, where the palette rule rarely fires (67 of 3,361 outputs). Where it fires it loses to the truth three times as often as it wins, as in the audit above; the largest loss is `potion/bilinear8` (`emSnap` −0.063), the others are below 0.01. Both rounds together win 167 and lose 49. The blank counts did not move.

### Round 3: the size gate

**Why a gate.** The round 2 losses are all small sprites; the real images that gain are large. The lead asked for a gate on a scale-free signal of a noisy palette, with the threshold chosen on the tuning data only (seed 1 and the first real set).

**Signals tested.** **OBSERVED**, measured on the palette before the fold: the 9 seed 1 cases that round 2 made worse, against the 9 tuning real images in which a shade folds (local-only, not rights-cleared).

| Signal | Cases made worse (seed 1) | Real images with a fold | Separates? |
| --- | ---: | ---: | --- |
| Palette colours | 6–26 | 6–55 | no |
| Near-duplicate pairs (within 0.08) per colour | 0.17–0.43 | 0.17–0.54 | no |
| Share of cells in colours under 1 % of the drawing | 0.00–0.07 | 0.00–0.21 | no |
| Share of cells in sprinkled colours | 0.12–0.34 | 0.01–0.27 | no |
| Opaque cells | 256–1,267 | 1,540–45,580 | yes, narrowly |
| **Opaque cells per palette colour** | 14–63 | 128–2,420 | **yes** |

A noisy palette and a small dense one look the same in the first four signals: a 44 × 72 character with 20 colours has as many close pairs and scattered shades as a generated scene. What differs is how many cells stand behind each colour. With 60 cells per colour, ten scattered cells of a shade are a drawn texture as often as noise, and the truth says drawn. The gate is the midpoint of the gap, rounded: 100 cells per colour (`TIDY_AREA`). It is a ratio, so it does not depend on the output size alone: a 16-colour picture needs 1,600 opaque cells, a 6-colour one 600.

**Against the truth with the gate.** **OBSERVED**, current Clean against the round 1 Clean (`6378ef2`), 192 native and 96 defect cases per seed. Seed 1 is the tuning seed; seeds 2 and 3 were run once with the final gate.

| Seed | Cases with a fold | Native wrong cells before → after | Defect wrong cells before → after | Colours: truth / Faithful / before / after (native) | Differs from Faithful, native | Cases worse (per-case rule) | Largest `emSnap` fall |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 (tuning) | 16 | 85,246 → 85,558 (+0.37 %) | 24,319 → 24,483 (+0.67 %) | 15.8 / 10.8 / 10.3 / 10.2 | 0.27 % | **0** | 0.017 |
| 2 (held out) | 19 | 75,421 → 75,765 (+0.46 %) | 29,907 → 29,986 (+0.26 %) | 15.8 / 10.9 / 10.3 / 10.1 | 0.32 % | **0** | 0.016 |
| 3 (held out) | 21 | 90,938 → 91,388 (+0.49 %) | 29,431 → 29,572 (+0.48 %) | 15.8 / 10.8 / 10.3 / 10.1 | 0.28 % | **0** | 0.018 |

- No case run is worse than the round 1 Clean under the per-case rule (0 of 864). The count of cases where Clean is worse than Faithful is the same as after round 1 (4, 5 and 3).
- The fold still costs a little on the larger truth pictures that pass the gate (tiles, interface art, a platformer scene): under 0.7 % more wrong cells, and never a gain in a case's `emSnap`. On true pixel art a folded shade was a real one.
- The injected-defect repairs are unchanged (jaggies shown correctly: 88, 101 and 94, against 88, 102 and 94).

**On real generated images with the gate.** **OBSERVED, local-only, not rights-cleared**, old Clean at `6378ef2` (round 1). The tuning folder has grown since round 2 (37 images, 27 with a grid). The held-out set was run once with the final gate.

| Set | With a grid | Images with a fold | Colours: Faithful / round 1 Clean / Clean (mean) | Same, images with a fold only: Faithful / Clean | Differs from Faithful: round 1 → now (mean) | Differs on ≥ 1 % of pixels | Largest difference |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Tuning | 27 | 9 | 23.8 / 23.6 / 22.2 | 30.2 / 25.7 | 0.31 → 1.27 % | 5 | 10.4 % |
| Held out | 26 | 15 | 30.0 / 29.9 / 26.5 | 38.1 / 32.2 | 0.76 → 1.97 % | 13 | 10.1 % |

- The gate stops the fold on 2 of the 17 held-out images that folded in round 2 (both had about 90 cells per colour) and on none of the tuning images.
- **Visual check** (5 held-out sheets viewed at full size: the two largest changes, two portraits and a night scene): speckled skin, hair and wet-street shading are flatter; eyes, jewellery, lamps, lettering and outlines are unchanged; no subject lost and no ramp collapsed. The difference is clear in the close-ups and subtle at thumbnail size.

**Style judge with the gate.** **OBSERVED**, same corpus as above.

| Compared with | Seeds | Style | Ground truth W / T / L | Outputs changed | Worse under the per-case rule | Raster W / T / L | Blank (current, reference) |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| Round 1 (`6378ef2`) | tuning 101–112 | Clean | 1 / 3,360 / 0 | 2 | 0 | 0 / 399 / 0 | 1.2 %, 1.2 % |
| Round 1 (`6378ef2`) | tuning 101–112 | Faithful | 1 / 3,360 / 0 | 0 | 0 | 0 / 399 / 0 | 1.0 %, 1.0 % |
| Round 1 (`6378ef2`) | held out 9001–9008 | Clean | 0 / 2,244 / 0 | 1 | 0 | 0 / 399 / 0 | 1.4 %, 1.4 % |
| Round 1 (`6378ef2`) | held out 9001–9008 | Faithful | 0 / 2,244 / 0 | 0 | 0 | 0 / 399 / 0 | 1.2 %, 1.2 % |
| `719a31f` (before all rounds) | tuning 101–112 | Clean | 169 / 3,149 / 43 | 543 | 5 | 8 / 386 / 5 | 1.2 %, 1.2 % |
| `719a31f` | tuning 101–112 | Faithful | 0 / 3,361 / 0 | 0 | 0 | 0 / 399 / 0 | 1.0 %, 1.0 % |

The judge's sprites are small, so the gate keeps the palette rule off almost all of them: against round 1 the Clean output changes in 2 of 3,361 tuning trials and 1 of 2,244 held-out trials, none worse under the per-case rule. Both changed tuning trials are cases whose grid was misread (`emSnap` about 0.1 in every engine): one moves by +0.001 and one by −0.012. The single win in the first two rows is one trial whose output is byte-identical in both engines and was scored differently on that run; it is not an engine difference. Against `719a31f` the tally is round 1's, and its 5 trials worse under the per-case rule come from round 1's isolated-cell rule (procedural icon and dot sprites, `emSnap` falls of 0.03–0.06), not from the palette rule. Clean differs from Faithful on 2.23 % of the pixels on this corpus, as after round 1.

**Gates.** **OBSERVED** against the round 1 engine (`6378ef2`). `bench --seeds 1` (906 cases): the headline is identical (`emSnapRec` 0.9874, `emSnap` 0.9595, recommended 0.9774, best 0.9805, errors 0, false-grid rate 0); the share of cases whose recommendation is the best candidate moves from 0.7476 to 0.7429. Per case the recommended score rises in 14, falls in 36, by at most 0.026, and none is worse under the per-case rule; the recommendation changes in 8 cases. `compare.mjs --seeds 1` (390 cases): 0 up, 5 down, largest fall 0.026, none worse under the per-case rule, target-size interior match 0.9874 (0.9874 before). Engine tests: 18 files, 421 passed, 2 expected failures, 22 skipped, including both ratchets against the unchanged baseline. App tests: 169 passed, including parity. Both type checks pass. The recommendation logic is the same as in round 1; the round 2 override that kept Faithful recommended after a fold is removed. No baseline was rewritten and the engine version, constants count and Clean profile are not bumped here: the lead numbers the change on merge.

## Reductions: no fold before a size reduction (0.14.21, D97)

**What went wrong.** **OBSERVED, local-only, not rights-cleared.** A blind review of every style against `887e3e3` on real generated images, at a 64 px long side, found visible Clean losses on grid-route images: lit cabin windows merged into dark clusters, a hammer's gold bands broke up, a bowl's border and a drum rim were harder to read. The lead's bisect placed all four at the merge of D91 and D92. Every audit above measured Clean at the native grid size; none looked at a reduction.

**Cause.** Switching the rules off one at a time, at the review's settings, attributes the change to the palette fold running before the reduction:

| Image | Native grid → output | Path | Pixels differing from `aab9f37`: as merged | Without the fold | With the earlier isolated-cell rule |
| --- | --- | --- | ---: | ---: | ---: |
| Forest scene | 254 × 167 → 64 × 43 | `grid-reduce-k` | 752 | 254 | 680 |
| Hammer | 81 × 79 → 64 × 64 | `grid-then-resample` | 253 | 57 | 238 |

At native size a fold moves a cell by at most ΔE 0.08. The reducer, however, keeps a minority colour in a block only while it is distinct. Once a window light or a gold highlight shares a palette entry with its larger neighbour, the block's dominant dark colour wins and the highlight is gone, a far larger step than the fold itself.

**The change.** The fold runs only when the output keeps the native cells (an exact or locked grid at the target, or an integer enlargement). On the two reduction paths Clean does not fold. The narrowed isolated-cell rule is unchanged. No constant is added.

**Blind review after the change.** **OBSERVED, local-only, not rights-cleared.** Clean of this engine against a reference, on the 66 real images at the requested size (64 px long side, 32 px for two sprites) and at the suggested size: 111 cases, shown as A/B pairs with the side randomized per pair. Byte-identical pairs are ties; the others were rated by a reviewer who saw only the pairs (one independent reviewer per reference, a language-model agent with no access to the key).

| Reference | Byte-identical | Rated | Clean wins / ties / losses (all 111) |
| --- | ---: | ---: | ---: |
| `887e3e3` | 23 | 88 | 11 / 92 / 8 |
| `aab9f37` (before D91 and D92) | 36 | 75 | 12 / 95 / 4 |

- The four reported cases are ties against `887e3e3`.
- Of the 8 losses against `887e3e3`, all at the requested size, 4 are byte-identical to `aab9f37` (the raster route, outside these rules). The reviewer of the `aab9f37` comparison rated the other 4 as ties, so they come mostly from earlier changes.
- Against `aab9f37`, 9 of the 12 wins are at the suggested size, where both rules apply. The 4 losses: three reductions where only the isolated-cell rule differs (two merged letters, darker wing patches, the hammer's gold bands again, rated a tie by the other reviewer), and one drum scene at the suggested size whose rim highlights the fold dimmed.
- Two reviewers disagree on several pairs, so single cases are weak evidence; the totals are the result.

**Tried and not kept.**

- *The earlier isolated-cell rule before every reduction.* Reductions then equal `aab9f37` byte for byte, which removes the three reduction losses and three reduction wins above. But the judge's `inv64/native` case, whose grid is misread by every engine, falls by 0.057 under the per-case rule on all 6 seeds it appears in, so the variant breaks the zero-loss rule.
- *Relaxing the near-shade clause of D91* (a full cell within ΔE 0.08 goes with 6, 5 or 4 agreeing neighbours instead of 8), prompted by two sprites where 2 or 3 such cells stay: on seed 1 the native cells moved away from the truth rise from 1,363 to 1,401, 1,454 and 1,540, more than the cells moved towards it.
- *A fold that never dims a lighter shade*, prompted by the drum rim: on the truth audit folding lighter into darker costs no more than the reverse (native wrong cells 85,577 with both, 85,441 without lighter-into-darker, 85,400 without darker-into-lighter), and on the held-out real images Clean's mean palette goes from 26.5 to 27.9 colours.

**Gates.** **OBSERVED** against main (`284d3df`). Style judge: no output of any style changes on the tuning seeds (3,760 trials) or the held-out seeds 9001–9008 (2,643 trials), so no case is worse under the per-case rule. `bench --seeds 1` (906 cases): the headline is identical (`emSnapRec` 0.9874, `emSnap` 0.9595, recommended 0.9765, errors 0, false-grid rate 0); per case the recommended score rises in 1, falls in 4, by at most 0.003, and none is worse under the per-case rule. `compare.mjs --seeds 1` (390 cases): no case changes. Engine tests: 20 files, 442 passed, 2 expected failures, 22 skipped, with both ratchets against the unchanged baseline. App tests: 169 passed, including parity; no thumbnail changed. Both type checks pass. On the held-out real images at the suggested size the fold is unchanged (15 of 26 images, 26.5 colours against Faithful's 30.0). No baseline was rewritten.

## Remaining failures

1. **Crisp stray pixels, islands and pinholes stay.** No tested cell-level feature separates them from eyes, glints and texture dots at useful precision. Removing them needs either an owner decision to give up lone accents without a twin, or evidence from outside the cell grid.
2. **Staircase corners.** `pixelPerfect` moves 15 cells towards the truth and 232 away on the native cases, and it restores 67 of the 194 injected jaggies that Faithful leaves. No tested feature (arm length, transparency, colour share, contrast, which side is paper, a mixed corner cell) separates a drawn corner from an added one. Round 2 measured the restrictions and kept none.
3. **Broken outlines at native size.** Nothing repairs a one-cell outline gap unless the image is an exact-grid reduction.
4. **Outline rebuild after a failed grid.** When grid detection reads every pixel as a cell (seen on `onebit-ss/jpeg-heavy`), the reduction's outline rebuild recolours a white outline. The cause is upstream in grid detection.
5. **Reductions.** They have no truth here. Clean differs most from Faithful on them (about 3 %), through the reducer's own orphan and outline passes, which this audit did not score.
7. **Clean's palette costs a little fidelity on large true pixel art.** The fold cannot tell a noisy generated ramp from a deliberate texture of close shades. The size gate keeps it off small sprites; on larger true pictures it adds under 0.7 % wrong cells, with no case worse under the per-case rule.
8. **Small sprites are still close to Faithful.** The palette rule needs at least 100 cells per colour and a sprinkle of at least ten pieces, so Clean differs from Faithful by well under 1 % on sprites of about 50 cells a side and below.
6. **Mixed cells in busy areas.** 0.14.14 gives up about a third of the old rule's correct repairs (836 → 556 on seed 1) to avoid twice as many wrong ones.

## Reproduce

```
cd prototype
node scripts/clean-sheets.mjs                                   # sheets and numbers vs 887e3e3
PIXILATE_REFERENCE=719a31f node scripts/clean-sheets.mjs --no-sheets --kind native,defects --seed 1
PIXILATE_REFERENCE=719a31f node scripts/clean-sheets.mjs --no-sheets --kind native,defects --seed 2
PIXILATE_REFERENCE=719a31f node scripts/clean-sheets.mjs --no-sheets --kind native,defects --seed 3
node scripts/clean-sheets.mjs --filter terrain/jpeg --tile 500 --rows 1 --cols truth,clean,overlay   # close-up
PIXILATE_REFERENCE=6378ef2 node scripts/clean-sheets.mjs --no-sheets --kind native,defects --seed 1   # palette rule against round 1 (also --seed 2, 3)
PIXILATE_REFERENCE=719a31f node scripts/clean-real.mjs --in <folder of real images>            # source | Faithful | old Clean | Clean
node scripts/style-judge.mjs --engine current=. --engine old=git:719a31f --jobs 8
npm test && npm run check
```

Sheets, `index.txt` and `stats.json` go to the gitignored `.local/clean-sheets/` (`clean-real.mjs`: `.local/clean-sheets-2/`). The staircase restrictions and the rule variants were temporary switches in the working tree and are not in the code. Without the local showcase crops the script runs the procedural sprites and the bundled samples only.

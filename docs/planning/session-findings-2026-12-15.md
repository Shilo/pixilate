# Session Findings — 2026-12-15

## Purpose

This is the resume point. It sums up the December 12–15 algorithm round (engine 0.14.10 to 0.15.6, decisions D69–D108), what shipped, what was rejected and what is open. Earlier history is in the [2026-10-21 findings](session-findings-2026-10-21.md). Where a number here differs from its source, the source governs: the [Deviations log](prototype-algorithm-design.md#deviations) and the linked reviews.

Results on real AI images are **OBSERVED, local-only, not rights-cleared**. The raters are two AI models, not people.

## Current state

- **Engine** 0.15.6, constants 77, Clean profile `ai-sprite-crisp/14`.
- **Styles.** Original, Nearest, Faithful, Clean and Smooth, each with its own purpose. The [algorithm reference](../algorithm-reference.md) explains how each one works.
- **App.** A short description of the selected style is always visible under the picker, in all ten languages, in a space of fixed height. A Warnings section appears only when a style has something to report. The reason for the recommendation is in Details.

## What was found and changed

| Area | Finding | Change | Source |
| --- | --- | --- | --- |
| AI pixel grids | Real AI images draw blocks of nearly constant size whose position slips across the picture, so a single whole-image grid does not fit. This caused many "no grid" results. | Block size is measured line by line and cuts may shift between bands. Misreadings at two or three times the block size, or on one axis only, are corrected. | D98, D101, D102 · [grid recovery](../reviews/ai-grid-recovery.md) |
| Empty strips | Outputs at a detected size could keep empty rows or columns, and raters disliked that more than any other flaw. | Every style fills the frame when the picture's shape allows it. | D100, D103 |
| Clean, large reductions | Averaging washed out eyes, lettering and small accents. | Above 16× on both axes, Clean picks colors that exist in the picture. | D105, D106 · [raster styles](../reviews/raster-styles.md) |
| Clean, on a grid | It kept noisy near-duplicate shades, and it flattened deliberate one-pixel texture. | Near-duplicate shades are merged and isolated pixels are judged by their source. | D91, D92, D97 · [Clean audit](../reviews/clean-grid-audit.md) |
| Smooth | Large photos and cutouts came out speckled or with faded outlines. | Extremes are tempered, and cutout outlines keep their darkest supported color. | D80, D82, D84, D86 |
| Original and Nearest | They ignored the color limit, and Original ignored the chosen size. | Both follow the color limit, and Original is resized smoothly. | D76–D78 · [resize comparison](../reviews/original-resize.md) |
| Blank results | A visible subject could turn into an empty or one-color image. | The engine falls back to another route and reports it. | D79, D90 |
| Recommendation | It matched blind picks less than half the time. | Three rules were added for faint grids, noisy clear grids and large reductions. | D104, D107, D108 · [round three](../reviews/recommend-round3.md) |

## Measured result

Blind comparison of engine 0.15.3 with the version before this round (`887e3e3`), as new better / tie / old better ([round 4](../reviews/style-lineup.md)):

| Style | Rater 1 | Rater 2 |
| --- | ---: | ---: |
| Faithful | 56 / 25 / 15 | 53 / 34 / 9 |
| Clean | 73 / 95 / 16 | 72 / 96 / 16 |
| Smooth | 2 / 12 / 3 | 0 / 14 / 3 |

Smooth is level with the old version, not better. The recommendation matches at least one rater on 81 of 133 development cases (57 before) and 31 of 58 unseen cases (23 before).

## Tried and rejected

- **Adaptive, a sixth style.** It changed 1.4–4.1 % of Smooth's pixels on real AI images and looked the same. Stronger variants lost small features (D93–D95, [review](../reviews/adaptive-style.md)).
- **A second Clean rework for large cutouts** (D99, not in the log). It failed the blind line-up ([round 3](../reviews/style-lineup.md)).
- **Choosing the border sliver by edge strength.** It broke the heavy-drift quality gate ([review](../reviews/recommend-round3.md#tried-and-not-shipped)).
- **Recommending Nearest for reductions.** It looked better mainly because other styles left empty strips, which D100 fixed.

## Open issues

1. **Owner testing** on real phones and your own AI images ([checklist](testing-todo.md#app-what-the-owner-should-test)). All visual ratings so far come from AI raters.
2. **Recommendation.** On unseen images it still misses both raters' picks almost half the time (27 of 58). Transparent cutouts at large reductions have no rule of their own yet.
3. **Small text and faces** at 64 px and below. Letters merge, and eyes can turn into a dash.
4. **Drift near the border.** Two of 4,479 fresh synthetic cases got a worse recommendation because one border line was misplaced.
5. **Not rated by eye yet:** the new Smooth, Nearest and Original pixels at the detected size (D103), and Clean at exactly half of a clear grid (D106 exception) on unseen images.

Details and the full backlog are in the [testing to-do](testing-todo.md).

## How to resume

1. Read [AGENTS.md](../../AGENTS.md), this page, then the [testing to-do](testing-todo.md).
2. For engine work, compare with `main` using the [style judge](../reviews/style-judge.md) on the tuning, held-out and a fresh seed base, and add a Deviations row.
3. Treat the third real-image batch (`live3`, group V) as validation only. Do not tune on it.

# Session Findings — 2026-12-15

## Purpose

This is the resume point. It sums up the December 12–16 algorithm rounds (engine 0.14.10 to 0.18.2, decisions D69–D139), what shipped, what was rejected and what is open. Earlier history is in the [2026-10-21 findings](session-findings-2026-10-21.md). Where a number here differs from its source, the source governs: the [Deviations log](prototype-algorithm-design.md#deviations) and the linked reviews.

Results on real AI images are **OBSERVED, local-only, not rights-cleared**. The raters are two AI models, not people.

## Current state

- **Engine** 0.18.2, constants 82, Clean profile `ai-sprite-crisp/17`.
- **Styles.** Clean, Faithful and Smooth, then Adaptive (D113) and the two ordinary resizes, Nearest and Bilinear (called Original before). All six follow Remove background (D114). The [algorithm reference](../algorithm-reference.md) explains how each one works.
- **Size and grid.** Every picture opens at a size: the detected grid, even a faint one (with a warning), or a starting size when there is none. One line under the size says how it relates to the grid, and **Match grid** returns to it. Size and Pixel grid are two matching headers that open the presets and the grid editor. The editor shows Split: the original under its grid lines beside the live result. ([`OWN-012`](product-requirements.md#own-012--one-wording-for-size-and-grid-and-a-crop-that-only-cuts-2026-12-15))
- **Crop empty space** cuts the finished picture, so it never enlarges or changes the drawing. The cut is made in the app (`app/src/lib/crop.ts`), not by the engine's Trim, which reads the cropped part again. Each style is cut on its own, and its size is read from its result.
- **Views.** Before, After, Split and Loop, which alternates the two, plus an optional magnifier and single-key shortcuts ([`OWN-013`](product-requirements.md#own-013--matching-panels-loop-single-keys-and-a-magnifier-2026-12-15)).
- **App.** A short description of the selected style is always visible under the picker, in all ten languages, in a space of fixed height. A Warnings section appears only when a style has something to report. The reason for the recommendation is in Details, which now starts with the PNG and the steps from the original to it.

## Second round: comparison with Retro Diffusion (0.17.0 and 0.18.0)

The branch was compared with the two public Retro Diffusion tools and changed where their pictures looked better. Three AI raters voted blind. Two of them started at 4–16 and 7–13 against the reference tool. On unseen pictures the three now vote 10–6, 8–8 and 9–7. See the [blind panels](../reviews/blind-panels-2026-12-15.md) and the [head-to-head on grids](../reviews/reference-head-to-head.md).

| Area | Change | Source |
| --- | --- | --- |
| Grid size | Slightly rotated, noisy or uneven grids are found more often, and grids read at twice their block size are corrected. | D115, D118, D120, D121, D124, D129, D134 |
| Colors | Areas drawn apart keep separate colors, dark scenes and wide skies get finer shades, white highlights stay white, and Auto may use up to 128 colors on large colorful pictures. | D116, D122, D123, D125, D127, D130, D133, D136, D137 |
| Clean | Only stray pixels change. Outlines and corners stay closed. | D117, D126 |
| Reductions | Clear shades are kept instead of averaged. | D128 |
| Half-block details | Doubling a grid shows faces and lettering drawn with smaller blocks, and the app says when that helps. Single-size art is not cut by it. | D131, D135, D138, D139 |
| Recommendation | Faithful is chosen for more faint grids at their own size. | D132 |
| Start size | Without a grid the app starts at a quarter of the long side, between 128 and 256, instead of 128. Faces and lettering stay readable. | [Panel 6](../reviews/blind-panels-2026-12-15.md#starting-size-without-a-grid-panel-6) |
| App | Paste button, Copy colors, Square, and a list of other grids that fit the picture. | [App guide](../../app/README.md) |
| Rejected | Outline, a style that draws lines first, lost the blind comparison with Adaptive. | D119 |

## What was found and changed

| Area | Finding | Change | Source |
| --- | --- | --- | --- |
| AI pixel grids | Real AI images draw blocks of nearly constant size whose position slips across the picture, so a single whole-image grid does not fit. This caused many "no grid" results. | Block size is measured line by line and cuts may shift between bands. Misreadings at two or three times the block size, or on one axis only, are corrected. | D98, D101, D102 · [grid recovery](../reviews/ai-grid-recovery.md) |
| Empty strips | Outputs at a detected size could keep empty rows or columns, and raters disliked that more than any other flaw. | Every style fills the frame when the picture's shape allows it. | D100, D103 |
| Clean, large reductions | Averaging washed out eyes, lettering and small accents. | On opaque pictures Clean picks colors that exist in the picture: from 6× without a grid, above 16× with one. | D105, D106, D110 · [raster styles](../reviews/raster-styles.md) |
| Clean, on a grid | It kept noisy near-duplicate shades, and it flattened deliberate one-pixel texture. | Stray near-duplicate shades are calmed (D117) and isolated pixels are judged by their source. | D91, D92, D97 · [Clean audit](../reviews/clean-grid-audit.md) |
| Smooth | Averaging, added early in this round to calm speckle (D80–D86), faded colors and left gray specks in lettering. | Removed. Smooth keeps the sample it picks. | D109 · [votes](../reviews/raster-styles.md#smooth-without-averaging-december-15-2026-d109) |
| Bilinear and Nearest | They ignored the color limit, and Original ignored the chosen size. | Both follow the color limit and size. Original is now a true bilinear resize and named so. | D76, D77, D111 |
| Blank results | A visible subject could turn into an empty or one-color image. | The engine falls back to another route and reports it. | D79, D90 |
| Whole multiples | Twice or three times a recovered grid was redrawn: on two local sprites 37.6–69.9% of pixels matched a plain enlargement. | They are now the same picture enlarged exactly, apart from half-block details (D131). Guards keep the finer reading where one is supported. | D112 |
| Recommendation | It matched blind picks less than half the time. | Three rules were added for faint grids, noisy clear grids and large reductions. | D104, D107, D108, D110 · [round three](../reviews/recommend-round3.md) |

## Measured result

Blind comparison of engine 0.15.3 with the version before this round (`887e3e3`), as new better / tie / old better ([round 4](../reviews/style-lineup.md)):

| Style | Rater 1 | Rater 2 |
| --- | ---: | ---: |
| Faithful | 56 / 25 / 15 | 53 / 34 / 9 |
| Clean | 73 / 95 / 16 | 72 / 96 / 16 |
| Smooth | 2 / 12 / 3 | 0 / 14 / 3 |

The Smooth row covers only 17 changed cases at one size. A wider check of 63 pairs found one rater even and the other 42 to 11 against the new Smooth, so it was reverted (D109). Before D110, the recommendation matched at least one rater on 81 of 133 development cases (57 before) and 31 of 58 unseen cases (23 before).

## Tried and rejected

- **Adaptive, a sixth style.** It changed 1.4–4.1 % of Smooth's pixels on real AI images and looked the same. Stronger variants lost small features. Rejected here, then shipped as an option by owner decision in 0.16.0 (D93–D95, D113, [review](../reviews/adaptive-style.md)).
- **A second Clean rework for large cutouts** (D99, not in the log). It failed the blind line-up ([round 3](../reviews/style-lineup.md)).
- **Choosing the border sliver by edge strength.** It broke the heavy-drift quality gate ([review](../reviews/recommend-round3.md#tried-and-not-shipped)).
- **Recommending Nearest for reductions.** It looked better mainly because other styles left empty strips, which D100 fixed.

## Open issues

1. **Owner testing** on real phones and your own AI images ([checklist](testing-todo.md#app-what-the-owner-should-test)). All visual ratings so far come from AI raters.
2. **Recommendation.** On unseen images it missed both raters’ picks almost half the time (27 of 58, measured before D110). Large opaque pictures are now covered; transparent cutouts at large reductions have no rule of their own yet. Flat poster-like pictures without a grid get Clean, though Smooth suits them better.
3. **Small text and faces** at 64 px and below. Letters merge, and eyes can turn into a dash: there are too few pixels. The larger starting sizes avoid most of it.
4. **Drift near the border.** Two of 4,479 fresh synthetic cases got a worse recommendation because one border line was misplaced.
5. **Uneven AI blocks at other sizes.** A drifting grid is used at its own size and at whole multiples of it. At any other size, half included, the picture is redrawn without it, and the app says so. Resampling the recovered art instead was tried at 48, 64, 96 and 128 px. It cut noise but moved colors and outlines further from the source and kept small details unevenly, so it did not ship (D112).
6. **Guessed grids at whole multiples.** At 2× a guessed grid, Faithful is now exact but Smooth is still recommended, while at 1× Faithful is. Changing that needs a blind comparison first.
7. **Smeared pictures.** When blur has removed all block edges, the reference finds the size more often ([final check](../reviews/reference-head-to-head.md#final-check-on-fresh-seeds-engine-0181)).
8. **Real photographs.** Never compared: no photo with clear rights was available.
9. **Not rated by eye yet:** Smooth and Nearest at the detected size (D103), and Clean at exactly half of a clear grid (D106 exception) on unseen images.

Details and the full backlog are in the [testing to-do](testing-todo.md).

## How to resume

1. Read [AGENTS.md](../../AGENTS.md), this page, then the [testing to-do](testing-todo.md). For new styles, read [Building a new style](../new-styles.md): building blocks, rules, every place to change, ideas already tried and open gaps.
2. For engine work, compare with `main` using the [style judge](../reviews/style-judge.md) on the tuning, held-out and a fresh seed base, and add a Deviations row.
3. Treat the third real-image batch (`live3`, group V) as validation only. Do not tune on it.

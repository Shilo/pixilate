# Building a new style

Start here to add, change or judge a style. Engine 0.17.0 · December 15, 2026

The [algorithm reference](algorithm-reference.md) explains how the six current styles work. This page covers what a seventh one needs: the building blocks, the rules it must keep, every place to change, what was already tried, and where the gaps are. Facts about the code are **CODE-DERIVED** unless marked otherwise.

## Before writing code

1. **Name the job.** Say which pictures the style is for and what the six current ones get wrong on them. Adaptive was rejected at first because it had no visible job (D95), and later replaced by Outline (D119).
2. **Check [what was already tried](#what-was-already-tried).**
3. **Check the scope.** Pixilate has no recolouring feature: a style may reduce the colors of the picture but not replace them with a theme. Fixed palettes, such as a four-green handheld look, and dithering are both excluded by an [owner rule](reviews/mvp-app-test-results.md) (2026-10-20, row “No recolouring”). Either one needs a new owner decision first. If dithering is ever allowed, `DITH-001` to `DITH-005` in the [requirements](planning/product-requirements.md) apply.
4. **Prototype in a script.** Compare contact sheets before wiring anything into the app. Most ideas below failed there.

## Rules every style must keep

| Rule | Detail |
| --- | --- |
| Exact size | The output is exactly the requested width and height, with Contain, Cover and Stretch. |
| Solid or empty pixels | Alpha is 0 or 255. Only Bilinear and Nearest may keep partial alpha, and only on Auto colors. |
| Color limit | A limit of N means at most N visible colors, after every later step. |
| Tools | Remove background and Trim apply as in the other styles. The app's Crop empty space cuts the finished result. |
| Never blank | A visible subject must not vanish or turn into one color (D79). `keepSubject` covers the grid route and Clean only, so a new raster route has to guarantee this itself. |
| Deterministic | No `Math.random`, no transcendental `Math` (use `color.ts`), no module-level state, and a fixed order for ties. Cleanup reads the old grid and writes a new one. Any exception, such as the in-order shading pass in `cleanup`, must have a fixed scan order. |
| Bounded | Refuse or fall back above a fixed memory budget and report it as a warning. The largest output is 1024 × 1024. |
| Honest | The report names the route, the path and any fallback. |

## The pipeline a style plugs into

`run()` in [pipeline.ts](../prototype/src/lib/core/pipeline.ts) drives Faithful, Clean, Smooth and Outline:

1. **Analysis**, once per picture and shared by all styles: grid, background estimate, generator signals.
2. **Cells.** One OKLab color and alpha per output pixel or per grid cell. This is where styles differ most.
3. **Background** is removed on the cells, if requested.
4. **Palette.** `buildPalette` turns cells into indexed pixels.
5. **Cleanup**, for Clean only.
6. **Size.** On the grid route, native cells are kept, enlarged by whole numbers or reduced.
7. **Place, render, validate, report.**

Bilinear and Nearest skip all of this. They work on RGBA and return through `directResult`.

### Building blocks

| Function | File | Use it for |
| --- | --- | --- |
| `workingImage` | `resample.ts` | Linear-light area average at 4 × the target size. Transparent-safe. |
| `smoothCells` | `resample.ts` | Smooth's pick per pixel from that image. |
| `ridges` | `resample.ts` | Finds thin dark or light lines and dots. 1 is dark, −1 is light. |
| `kuwahara`, `morph` | `resample.ts` | Edge-preserving smoothing that ignores samples with no weight, and minimum or maximum filters. |
| `network` | `outline.ts` | Connected one-pixel lines, dark or light. Not exported yet. |
| `sampleHeavyOpaque` | `resample.ts` | Picks a real source color per pixel from 25 points. Opaque pictures only. |
| `areaCells` | `resample.ts` | Plain area average at any size, for masks. |
| `sampleCells` | `sample.ts` | One color per detected grid cell, with how dominant and how pure it is. |
| `reduceToTarget` | `resample.ts` | Shrinks indexed pixels by coverage while keeping outlines and small features. |
| `upscaleInteger` | `resample.ts` | Whole-number enlargement. |
| `buildPalette` | `palette.ts` | Palette from cells: automatic, limited or supplied. |
| `calmStrays`, `cleanup` | `cleanup.ts` | Clean's near-shade stray replacement and other cleanup rules. |
| `ditherMask` | `cleanup.ts` | Marks 3 × 3 checker dithers so that no pass destroys them. |
| `removeBackground`, `peelBlends` | `cleanup.ts` | Background removal on cells and its soft rim. |
| `repair` | `stroke.ts` | Reconnects broken thin lines, checked against the source. |
| `indexImage`, `q4` | `orphans.ts` | Counts stray pixels and separates noise from detail. |
| `toe`, `dist2` | `color.ts` | Color distance. `dist2` is the plain squared distance, so apply `toe` first. Palette, cleanup and Outline compare with corrected lightness. Smooth's pick, the 25-point pick and the recommendation's agreement test use plain OKLab. Stored colors are always plain OKLab. |

### Three ways in

- **A new color choice per pixel** (like Outline). Write a function that returns `Cells` (`w`, `h`, `lab`, `alpha`, `dominance`) and give it a route. Background, palette, limits, placement and reports then work unchanged. This is the usual choice.
- **A new finish on an existing style** (like Clean on Faithful). Work on `Indexed` pixels after the palette.
- **A direct resize** (like Nearest). Return RGBA through `directResult`. Color limits and reports work, but nothing cleans the result.

## Where to change things

Outline is the model: search the repository for `outline`. It is called without `keepSubject`, because it returns Smooth's pixels when nothing would be visible.

### Engine

| File | Change |
| --- | --- |
| `prototype/src/lib/core/<style>.ts` | The algorithm, with its constants at the top. |
| `core/types.ts` | Add the route to `Options.route`. |
| `core/pipeline.ts`, `normalize` | Accept the route and name it in the error text. |
| `core/pipeline.ts`, `run` | Choose the cells and the reported `path` in the raster branch. Reuse `working()` and `smooth()`, which are shared within one conversion. |
| `core/pipeline.ts`, `renderStyle` | Return early for a route without a grid, as `'raster'` does. |
| `core/pipeline.ts`, `buildCandidates` | Push the style inside `if (styles)`, in its own `try`. It then exists in the editor only and cannot change `convertCandidates` or the recommendation. |
| `core/pipeline.ts`, `ENGINE` | Raise the version and the constants count. |

Adding a style to `convertCandidates` or `recommend` is a separate decision with its own blind test. Candidate order matters there: identical outputs are merged into the earlier one.

### App

| File | Change |
| --- | --- |
| `app/src/lib/copy.ts` | Add the ID to `STYLE_ORDER`. Update the `1–6` shortcut text. Map or hide each new warning in `WARN` or `HIDDEN`, or Details shows the raw engine text. `copy.test.js` finds warnings only in `pipeline.ts`, `palette.ts` and `decode.ts`, so add yours in `pipeline.ts`. |
| `app/src/locales/*.json` | `style_<id>` and `desc_<id>` in all ten languages. The longest description sets the height of the panel. `copy.test.js` bans technical words in English, such as raster, quantize, lattice, alpha and candidate (list: `BANNED` in `copy.ts`), and requires American spelling. |
| `app/src/lib/keys.ts` | `quickKey` accepts only `1` to `6`. A seventh style has no key until this changes. |
| `app/src/components/StylePicker.svelte` | The tiles form three columns. Seven or eight leave an uneven row, so plan the set, not only the style. |
| `app/src/App.svelte`, `outName` | Only if the file name should differ from the ID. |
| `app/src/lib/opts.ts`, `recipe` | Only if the style ignores the pixel grid. |

Preview tiles, Loop, Split, per-style cropping, Copy, Save and Details need no change: they work from the list of candidates.

### Tests and tools that list styles

- Engine: `pipeline.test.js` and `resize.test.js` expect six candidates. Add a `<style>.test.js` like [outline.test.js](../prototype/test/outline.test.js), which checks repeat runs, all fits, color limits, background removal, the fallback and that the recommendation is untouched, plus what the style promises.
- App unit tests: `keys.test.js`, and `parity.test.js`, which expects six different pictures on each of four samples. A seventh style must differ from the other six on all of them.
- Browser tests in `app/e2e`: `editing.spec.ts` expects six tiles in exactly two rows and checks keys 1 to 6. `workspace.spec.ts` expects six different descriptions. `views.spec.ts` lists the six styles for background removal. `colours.spec.ts` lists all six.
- `style-lineup.mjs` has a fixed list of five styles, **without Outline**. Extend it before a blind comparison.
- `style-judge.mjs` picks up new IDs by itself.
- `style-matrix.mjs` requires every listed style in the old engine too, so it cannot judge a new one unless `PIXILATE_REFERENCE` names a revision that has it.

### Documents

Add a Deviations row with evidence ([design](planning/prototype-algorithm-design.md#deviations)), a section in the [algorithm reference](algorithm-reference.md), and update [app/README.md](../app/README.md), [app/DESIGN.md](../app/DESIGN.md) and this page.

## How to judge it

Run from `prototype/`, with at most 8 processes.

1. **Nothing else moved.** Compare with the previous engine: the other styles and the recommendation must stay byte-identical.

   ```sh
   npm test
   npm run check
   node scripts/style-judge.mjs --engine current=. --engine old=git:main --quick
   ```

   Then in `app/`: `npm test`, `npm run check` (which also checks the translations) and `npm run e2e:smoke`.

2. **Is it different enough?** Measure the share of pixels that differ from each current style by more than 0.05 OKLab. For scale (**OBSERVED, mixed procedural and local-only, not rights-cleared**, [round 2](reviews/style-lineup.md#pairwise-distinctness-1)): Clean and Smooth differ on about 15% and Faithful and Clean on about 3%. The former Adaptive and Smooth differed on a [median of 5%](planning/prototype-algorithm-design.md#deviations) (D113), and on contact sheets they looked the same to the reviewer. Outline and Smooth differ on a median of 13%.
3. **What does it lose?** Count small features, outlines, stray pixels and colors ([metrics](research-spikes/evaluation/pixel-art-quality-metrics.md)). Do not use the error against an area average as a goal: it rewards blur.
4. **Full judge** on the tuning seeds, then `--holdout`, then a fresh `--seed-base`. A case is worse when its snapped match falls by more than 0.03 and color error, the within-12 share or small-feature recall also gets worse.
5. **Blind picks** by two independent raters on real AI images, with the key in a separate file ([method](reviews/style-lineup.md#method-and-rerun)). Keep the third real-image batch for validation only.

Numbers alone have misled this project twice. Averaging scored better and looked muddy (D109, D110). A cutout version of Clean passed the case rule and lost the blind round (D99).

## What was already tried

| Idea | Result | Why | Source |
| --- | --- | --- | --- |
| Blending each picked color with the local average | Shipped, then removed | Faded colors, gray specks in lettering, soft outlines | D80–D89, D109, D110 · [votes](reviews/raster-styles.md) |
| Adaptive: joint labeling of Smooth's pixels | Shipped in 0.16.0, then replaced | It calmed textures, but looked like Smooth on most pictures | D93–D95, D113, D119 · [review](reviews/adaptive-style.md) |
| Outline: variants of the line search and the fill | Rejected | Wider lines, other limits for busy areas, unsmoothed fills and no accent rule all lost on the line test or the galleries | [variants](reviews/outline-style.md#rejected-variants) |
| Very small automatic palettes (6, then 8 to 16 colors) | Replaced | Materials changed color and small accents merged into the scene | D83, D85, D87, D89 |
| Adaptive with a cap of 12 or 16 colors | Rejected | Looked more distinct but lost accents: a yellow sun merged into the sky | [sharpening](reviews/adaptive-style.md#sharpening-attempts) |
| Adaptive with stronger flattening | Rejected | Reached Clean's noise level only by losing features: 76.5% kept against 99.6% | same |
| Content-adaptive kernels (Kopf, Shamir and Peers 2013) | Rejected | Mean colors turn into noise after the palette step, and it was about 10× slower | [kernels](reviews/adaptive-style.md#rejected-first-kopf-shamir--peers-kernels) |
| Smoothing labels on grid cells, with a finer merge limit | Rejected | It beat the reference tool on the hardest synthetic group (.879 against .871), but failed 17 quality checks and grew real palettes by 23–119%. **Open lead:** the current merge limit with a diagonal-only term cut stray pixels by 10–30% in a quick check, never fully tested | D64 |
| Center-weighted cell colors | Rejected | Scored lower than the current cell colors | D46 |
| Other palette merge limits | Rejected | Better color match, but more specks and near-duplicate shades | D46 |
| Stroke repair as its own style | Not added | It changed 2 of 657 results once cleanup was on | [study](algorithm-reference.md#does-stroke-repair-need-its-own-style) |
| Second Clean rework for large cutouts | Rejected | Lost the blind line-up to the current one | D99, which has no row in the log · [round 3](reviews/style-lineup.md) |
| Resampling recovered art to other sizes | Rejected | Less noise, but colors and outlines moved away from the source | D112 |
| Aligning shifted transparent masks | Not shipped | Perfect on small shifts, ambiguous near half a square | [masks](reviews/adaptive-mask.md) |
| Area average as the plain resize | Replaced by Bilinear | Not what people know as a named resize | D111 |

**What has worked so far:** keeping colors that exist in the picture, deciding outlines and thin lines before any smoothing, protecting eyes and glints by contrast rather than size, and changing a pixel only when the source supports it.

## Where a new style could help

These are gaps the measurements point to, not decisions. The directions are **INFERRED** and untested.

| Gap | Evidence | Possible direction |
| --- | --- | --- |
| Dark outlines break up on cutouts (**addressed by Outline**, D119) | At engine 0.14.19 about 40–46% of outline pixels survived on a mixed gallery and 55–58% on AI images, in all four measured styles ([table](reviews/adaptive-style.md#distinctness-and-quality-without-ground-truth)). Local-only. Clean's dark accents improved later (D96). | Decide the outline first as a closed line, then fill the inside |
| Busy textures look speckled in Smooth and Outline | Adaptive had fewer stray pixels on opaque pictures, but was replaced for looking the same as Smooth ([table](reviews/outline-style.md#galleries)) | Merge texture only where no line or accent is near, inside Smooth itself |
| Small faces and lettering at 64 px and below | Letters merge and eyes turn into dashes ([open issues](planning/session-findings-2026-12-15.md#open-issues)) | Spend pixels on eyes and strokes, and simplify the rest |
| Flat poster-like pictures without a grid | Both raters preferred Smooth there, though Clean is recommended. This rests on two pictures ([D110](reviews/raster-styles.md#clean-without-averaging-december-15-2026-d110)) | A flat-shape style with few colors and protected accents |
| Transparent cutouts at large reductions | They cannot use Clean's source colors, which need an opaque picture, and have no recommendation rule | Extend the 25-point pick to partly covered pixels |
| Real detail against a clean palette | On 16 opaque pictures at 96 and 128 px, Nearest ranked above Clean in 22 of 32 votes, but it keeps thousands of colors ([votes](reviews/raster-styles.md#clean-without-averaging-december-15-2026-d110)). Local-only. | Nearest's detail with a limited palette |
| A deliberately textured look | Dithering was never tried | Ordered dithering on gradients only. Needs an owner decision first |

Published methods surveyed but never tried here: detail-preserving downscaling (DPID) and pixelated image abstraction (Gerstner and others, 2012). Perceptually based downscaling (Öztireli and Gross, 2015) has an active patent, so keep it out. See the [survey](research-spikes/algorithms/state-of-the-art.md#downscaling-and-abstraction-literature).

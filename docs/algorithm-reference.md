# Pixilate algorithm reference

Engine 0.15.6 · Clean profile `ai-sprite-crisp/14` · December 15, 2026

## Which style should I use?

| Key | Style | Start here when… | Check before saving |
| --- | --- | --- | --- |
| 1 | [Original](#1-original) | You want your picture at the chosen size without a pixel-art look. | Soft edges and partial transparency remain. |
| 2 | [Nearest](#2-nearest) | You want a plain resize or an exact block reduction. | Look for skipped lines and uneven pixel widths. |
| 3 | [Faithful](#3-faithful) | You see a regular pixel grid, even through blur. | Inspect the detected size and one-pixel details. |
| 4 | [Clean](#4-clean) | You see stray dots, jagged corners or broken thin strokes. | Compare eyes, lettering, texture and intentional gaps with Faithful. |
| 5 | [Smooth](#5-smooth) | You have a photo, painting or irregular pseudo-pixel art. | Check whether small shapes survived the reduction. |

**How each style works, in one line each** (CODE-DERIVED):

| Style | Where its pixels come from | What happens next |
| --- | --- | --- |
| Original | The average of the source pixels each output pixel covers, or bilinear interpolation when enlarging. | Nothing. Soft edges stay. |
| Nearest | One source pixel per output pixel, at a fixed position. | Nothing. |
| Faithful | One color per cell of the detected grid, read from the inside of the cell. Without a grid, Smooth's resize. | Reduced palette, solid or empty pixels. |
| Clean | Faithful's cells, or Smooth's resize without a grid. Above 16× reduction on opaque pictures, a color picked directly from the source. | Near-duplicate shades merged, stray pixels and jagged corners removed, short breaks in thin lines repaired. |
| Smooth | A 4× working image of the whole picture. The most typical sample of each output pixel wins, with extra contrast on thin lines. | Reduced palette, solid or empty pixels. |

The app shows a shorter version of this under the picker ([strings](../app/src/locales/en.json), keys `desc_*`).

The [picker and keyboard shortcuts](../app/src/lib/copy.ts) follow a fixed comparison sequence. First inspect the source and a simple resize. Then compare grid recovery with and without cleanup. Finally try a fresh raster conversion. Smooth takes a different route, so the sequence does **not** rank quality or filter strength. The recommendation star moves while the keys stay fixed. Shortcuts work with the preview focused.

**Before** is a viewing mode that always shows the source. **Original** selects pixels for export: the source smoothly resized to the chosen size and fit. If the app needs a target size, it offers Original at the source size and **Choose a size**. Picking a size enables the comparison. Equal results keep separate labels in the editor. [Preview crops](../app/src/lib/stylePreview.ts) magnify a shared detail and can miss changes elsewhere. The detail is chosen from the source under the Faithful output, never from output colors, so it stays in place when you change the color limit or the style. Check the full canvas at 1× or higher.

## What the engine does

**CODE-DERIVED** from the [conversion pipeline](../prototype/src/lib/core/pipeline.ts). All work runs locally. [Decoding](../prototype/src/lib/decode.ts) produces RGBA pixels. [Canonicalization](../prototype/src/lib/core/canonical.ts) zeros hidden RGB where alpha is zero. The editor caches the source-size Original when an image opens and requests every style, Original included, at the chosen size and color limit from [the worker](../app/src/lib/jobs.ts). With a color limit, the worker also returns the source-size Original with that limit. The editor shows it if the size is later cleared, for example by clearing the only manual grid.

| Setting | Original | Nearest | Faithful, Clean and Smooth |
| --- | --- | --- | --- |
| Target dimensions and fit | Applied (source size until one is chosen, limited when a color limit is set) | Applied | Applied |
| Manual grid | Ignored | Ignored | Guides grid recovery in Faithful and Clean. Smooth samples the raster. |
| Color limit | Applied | Applied | Applied |
| Background removal and subject crop | Ignored | Ignored | Applied when requested and supported |
| Alpha | Averaged, partial alpha kept; binary with a color limit | Sampled; binary with a color limit | Binary transparent or opaque |

**Color limit on Original and Nearest** (CODE-DERIVED, [decisions D76 and D77](planning/prototype-algorithm-design.md#deviations)). Auto leaves both styles byte-identical. With a number N, alpha becomes binary first, as in the other styles: alpha 128 or more is opaque and anything lower is transparent. For Original this happens after the resize. If the visible pixels already use N colors or fewer, they keep their exact colors. Otherwise the shared [palette construction](../prototype/src/lib/core/palette.ts) runs with one cell per pixel. Above 262,144 visible pixels, the engine divides them in scan order into 262,144 groups of nearly equal size and takes one pixel at a varying offset from each. All visible pixels then snap to the nearest palette entry. This avoids sampling only one phase of a repeating pattern. Very small details can still miss the sample. The export has at most N visible colors, and Details reports the exact count.

Contain preserves proportions with padding, cover crops to fill, and stretch allows distortion. Preview zoom is independent of export. Save enlargement repeats output pixels by an integer factor after style selection. See [settings](../app/src/lib/opts.ts) and [export geometry](../app/src/lib/geometry.ts).

### 1. Original

`originalStyle` → `resized` → [`resizeImage`](../prototype/src/lib/core/resize.ts) → `directResult`. Fit, crop and centring are the same as Nearest. Each axis is then resized independently:

- **Reducing.** Each output pixel averages the source pixels it covers, weighted by overlapping area.
- **Enlarging.** Bilinear interpolation between pixel centres, clamped at the edges.
- **Equal size.** The axis is copied.

Colour is weighted by alpha, so transparent pixels never tint edges, and averaged in sRGB like browsers and common editors. Weights are integers and rounding is half-even, so the output is identical everywhere and stays within the input's range: no ringing or halos.

Without a size, or at the source size with no crop, Original is the canonical decoded source, with the color limit applied when one is set. A PNG export can differ from the input file in compression, format and metadata, and a compatibility decoder can also affect colors. See the [PNG specification](https://www.w3.org/TR/png-3/) for sample and alpha semantics.

**Why this resize** In a [measured comparison](reviews/original-resize.md), area averaging changed reductions least and has no ringing. Lanczos3 and Catmull-Rom were sharper when enlarging, by about 6–7 % lower error, but overshoot by up to 33 levels at hard edges. Area averaging leaves faint moiré on extreme fine patterns, and bilinear softens large enlargements. See [D78](planning/prototype-algorithm-design.md#deviations). With a color limit, the resized pixels are then limited as described above.

**Check** [resize tests](../prototype/test/resize.test.js) and [editor export tests](../app/e2e/editing.spec.ts) decode the download and compare pixels with the engine.

### 2. Nearest

`nearest` computes the fitted rectangle and samples one source pixel per output pixel. For a crop starting at `x0`, compute `dx = cropWidth / fittedWidth` first. Output column `x` takes source column `x0 + floor(x × dx)`. Apply the same rule vertically. Coordinates are relative to the fitted image. There is no half-pixel offset or blending.

For example, reducing five columns to three samples columns 0, 1 and 3. A detail confined to column 2 disappears. By contrast, reducing a 576 × 384 image made of perfectly uniform 4 × 4 blocks to 144 × 96 recovers every block color. A divisible image size alone cannot establish that the blocks are uniform.

**Reference** [Aseprite resize implementation](https://github.com/aseprite/aseprite/blob/main/src/doc/algorithm/resize_image.cpp#L24-L39) informed the origin convention. Other editors can resolve boundaries differently. See [decision D69](planning/prototype-algorithm-design.md#deviations) and [pipeline tests](../prototype/test/pipeline.test.js).

### 3. Faithful

The internal ID is `grid`. [Grid detection](../prototype/src/lib/core/grid.ts) looks for exact repeated blocks, checks for native 1:1 art, and uses edge spacing and second differences to estimate less regular grids. [Cell sampling](../prototype/src/lib/core/sample.ts) reads inset interiors to avoid contaminated borders. [Kernel fitting](../prototype/src/lib/core/fitcells.ts) helps recover smoothly enlarged cells when supported by the evidence.

**Filling the frame** (CODE-DERIVED, [decision D100](planning/prototype-algorithm-design.md#deviations)). A detected grid's cell count rarely has exactly the picture's shape: edge cells are partial, and AI cells are often slightly taller than wide. When Faithful or Clean resamples the cells to another size, it fits the picture's own shape, as Smooth and Nearest do. An opaque picture then fills the frame instead of getting empty rows or columns. A size within one or two cells of the grid re-solves the grid at that size. Padding remains only when the chosen size has a different shape from the picture, or when exact pixel art is kept 1:1.

**One axis at twice the cell size** (CODE-DERIVED, [decision D102](planning/prototype-algorithm-design.md#deviations)). When one axis reads about twice the cell size of the other, either the art has double-wide pixels or that axis was misread. If the picture also has clear edges halfway between that axis's cuts, the cell size is halved. Otherwise it stays.

**Same frame for every style** (CODE-DERIVED, decision D103). At the detected grid's own size, Smooth, Nearest and Original fill the frame too, instead of leaving a thin empty strip.

**Drifting AI grids** (CODE-DERIVED, [decisions D98 and D101](planning/prototype-algorithm-design.md#deviations)). AI images often draw pixel blocks whose size is nearly constant while their position slips by part of a block across the image. The whole-image edge spectrum then smears, and the detector above reports a weak grid or none. When that happens, the engine measures the block size from up to 256 rows and 256 columns separately. Each line's edges are compared with themselves at every shift, so a line keeps its own phase and the slip cannot cancel the signal. Soft transparent edges, such as a feathered matte, are ignored, because they follow the matte rather than the blocks. The size that best separates peaks from troughs across both axes wins, with a guard against choosing half the true size, and each axis then refines it to a fraction of a pixel. If the whole-image estimate for an axis agrees within 3 %, that more precise estimate is used instead. The cuts are placed on the regular lattice of that size and then pulled toward nearby edges. The image is also split into bands about five blocks deep. Each band gets its own cuts, solved outward from the middle band so a slow drift can build up, and keeps them only when they fit its edges clearly better than the whole-image cuts. Each cell is read between the cuts of its own band. When the edges also sit halfway between the cuts, or at the thirds, the blocks are taken to be half or a third of that size, and the smaller blocks are checked again the same way. This catches art drawn mostly in two- or three-block strokes but with some one-block details. When bold strokes carry most of the edge contrast but many cells still hold a crisp step of their own (a large pixel font over a scene with one-block stair steps), the size is not divided and the drift reading is declined instead: no grid is better than one three times too coarse. The drift reading counts only when both axes repeat clearly and strongly enough, the cells are mostly uniform and evenly sized, there are at least eight cells per axis, the lines hold enough edges and no more than about two edge steps per block along a line (flat blocks change colour only at their borders; a sprite sheet or a textured image has more). Otherwise detection keeps its previous verdict. When drift only agrees with the earlier reading (the same block size on both axes, or a weak grid within one block of the same count), that reading stands unchanged. When the earlier reading was a weak grid of another size, drift supplies the cuts, but the grid stays weak: Faithful is recommended only at exactly that grid's size ([decision D107](planning/prototype-algorithm-design.md#deviations)), Smooth at other sizes, and you are still asked to choose the size, with the drift size offered. Only a grid the earlier reading did not find at all becomes a normal grid. The drift reading is only a size suggestion: when you ask for a different size (or, with Trim, a size that is not the trimmed block count), the engine uses its earlier reading exactly as it would without drift recovery, and the requested-size alignment described below then applies as usual. Drift recovery never replaces the 1:1 verdict for low-color art with hard transparency, and it stays off for images that look like a smooth (bilinear or bicubic) enlargement, judged by how many pixels sit on straight color ramps, because those are handled better by the smooth-upscale and raster routes.

The pipeline can use native cells, lock a nearby grid to the target, enlarge by repetition, or [reduce by fractional coverage](../prototype/src/lib/core/resample.ts). The reducer groups close tones, weighs their coverage and protects thin high-contrast features. Large reductions also use core continuity rules. Faithful skips the optional Clean profile. With no usable grid, the editor offers the same raster pixels as Smooth under Faithful.

**No blank style.** A visible subject must never come out blank. If a grid reading would return no visible pixel, or one colour while the source has several, that style is rendered with the raster path instead and its report says `path: fallback-raster` with the raster route. Clean retries without its profile when the profile caused the loss. A user-set grid (`manualPeriod`) is explicit and keeps the grid path. An opaque lattice whose cells already mix several colours keeps its own coarse reading, because the raster path measured lower exact-colour fidelity there. See [decision D79](planning/prototype-algorithm-design.md#deviations) and [blank tests](../prototype/test/blank.test.js).

For an unmasked conversion without trimming, background removal or a manual period, the requested size can supply a grid period when detection finds weak or no grid evidence. Alpha and visible OKLab color edges must agree with that period on both axes. The engine compares several phases and favors zero when the gain is small. For accepted phases it adjusts the source cuts with the same output-cell indices. Clean uses the same cuts before cleanup. An offset near half a cell is ambiguous, and offsets a whole cell apart describe the same seams. On transparent art, ink where the nearest offset needs empty canvas means the art may sit one cell further along, so the fallback declines. See the [phase evaluation](reviews/faithful-phase.md).

**Method sources** The [unfake.js review](research-spikes/products/unfake-js.md) traces the detector, grid lock, elastic boundaries and inset sampling to version 1.4.0. The [Retro Diffusion fixer review](research-spikes/products/retro-diffusion-pixel-art-fixer.md) documents the rule for preferring the smallest qualifying grid period. See the [detector design](planning/prototype-algorithm-design.md#approximate-grid-detector) for Pixilate’s thresholds and modifications.

**Limit** Repeating patterns, inconsistent block spacing and flattened backgrounds can mislead detection. Drift recovery assumes one block size per axis: art that mixes block sizes gets the dominant size, and fine details drawn at half a block are averaged into their cell. Band cuts apply only to grids found by drift recovery, not to grids the spectral detector accepts. See the [AI grid recovery review](reviews/ai-grid-recovery.md). A manual grid changes the sampling hypothesis. It cannot restore detail already lost in the source. See [grid tests](../prototype/test/grid.test.js) and [grid research](research-spikes/algorithms/state-of-the-art.md#5-detecting-a-real-or-approximate-pixel-grid).

### 4. Clean

Clean applies [indexed cleanup](../prototype/src/lib/core/cleanup.ts) to grid recovery or, without a grid, to raster conversion. It evaluates isolated colors, pinholes, small islands and staircase corners. Strong source evidence and texture checks protect some intentional details. An isolated eye or highlight can still resemble noise.

**Heavy reductions of opaque pictures (D105, D106).** When each output pixel spans more than 16 source pixels on both axes, Clean can pick a source color directly. It looks at 25 points within each footprint, estimates the local color and boosts contrast against neighboring footprints. It uses that estimate to select one of the 25 colors, favoring the center. Auto uses up to 48 colors and joins isolated, closely matching shades. This can preserve small colored features, though some fine textures still break into dots.

This path requires an opaque image with more than 256 colors and more than 64 occupied four-bit-per-channel bins. It applies when no grid was found or when the found grid, weak or clear, would need shrinking along both axes. Exact pixel art, a size within one or two cells of the grid, and half the size of a clear grid (every output pixel then covers 2 × 2 whole cells) keep the grid route. An explicit grid, manual period, background removal or trim excludes it. Supplied palettes and color limits still take precedence. See the [evaluation](reviews/raster-styles.md#heavy-opaque-reductions-december-14-2026).

**Large continuous-tone reductions.** For the opaque images described under Smooth, Clean combines one part selected color with nine parts coverage-weighted mean, then runs paired detail recovery. Auto tries eight colors. If more than 5% of visible cells shift by over 0.10 OKLab during quantization, it rebuilds with up to sixteen colors. The test runs before cleanup and excludes transparent padding. This gives broad, flat regions and strong boundaries. A small face or a color used only for highlights can disappear. A supplied palette or color count takes precedence. When replacing an isolated shade, Clean minimizes squared toe-OKLab distance divided by the number of neighbors of that color. The orphan pass reads earlier replacements in row order so neighbors can pair up. This can favor the top or left side of a texture. It stops after this pass, keeping protected accents and dither cells. On large transparent cutouts, Clean uses the same outline rule as Smooth. Elsewhere it keeps highlights above .65 lightness, dark ink at or below .35, and strokes at least .15 darker than the mean lightness of covered samples in the cell. For other cells it moves the target lightness 80% toward the local mean and keeps the a and b coordinates of the selected color. Clean takes the covered sample nearest to that target in OKLab. It builds up to twenty-eight colors on Auto and only joins isolated shades below 0.18 toe-OKLab distance. This keeps a bright accent from taking on the surrounding shadow color. The grid route keeps its existing cleanup.

**Purpose and limits.** Faithful keeps the exact recovered colors. Clean is the tidier version of the same grid: it folds sprinkled near-duplicate shades into the color they resemble, and it removes sampling noise (cells that straddle two colors, faint off-shade dots in flat areas and doubled staircase corners). It does not try to judge a crisp, full cell. A wrong pixel that the generator drew as a complete cell looks the same as an eye, a glint or a texture dot, and Clean keeps all of them. On small sprites Clean therefore changes well under 1% of the pixels and is often identical to Faithful. The visible difference is on larger pictures with noisy shading. The [grid audit](reviews/clean-grid-audit.md) measures both.

**Tidy palette on a grid.** Generated pixel art often shades one material with several shades that are almost the same, sprinkled among each other. Before the other rules run, Clean folds such a shade into a larger one. All of these must hold:

- The output keeps the recovered grid cells (the suggested size, or a whole-number enlargement of it). When the requested size is smaller, nothing folds: the size reduction keeps a small highlight only while its color is distinct, so folding first made lit windows and metal bands disappear into their surroundings (0.14.21, [decision D97](planning/prototype-algorithm-design.md#deviations)).
- The picture is large enough for its palette: at least 100 opaque cells per color in use. Below that, a few scattered cells of a shade are as likely drawn texture as noise, so small sprites keep every shade.
- The shade is sprinkled: its cells have fewer than two neighbors of their own color on average, and it lies in at least ten separate pieces. A small detail drawn in one or a few pieces, such as a buckle, an eye or a highlight, is left alone.
- A larger color lies within 0.08. The distance counts a hue or saturation difference twice, so a lightness step folds before a hue step and distinct hues stay apart.
- The sampled cell colors run from one shade to the other without a gap. Two colors that the picture keeps apart, each with cells clustered on it, are two drawn colors and both stay. So do shades whose cells are exact, flat cells.

The larger color keeps its own value, and no cell moves further than 0.08 from its recovered color, however many shades fold. A ramp of six noisy shades typically becomes three (dark, middle and light). Solid areas, outlines, dithering and contrasting accents do not change. The cost is measured: on real pixel art under synthetic degradation, where every recovered shade is a true one, Clean has about 0.4% more wrong cells than before, and no test case is worse under the per-case rule. See [decision D92](planning/prototype-algorithm-design.md#deviations).

**Isolated cells on a grid (0.14.19).** A cell with no neighbor of its own color is replaced by the most common neighboring color only in two situations. First, the cell was a mixture in the source (its main color covers under 60% of it) and either five or more of its eight neighbors share one color or the cell is within 0.15 Oklab of that color. Second, all eight neighbors share one color and the cell is within 0.08 of it. Full cells in textured areas stay. A cell on the outline of the subject, next to transparency, has fewer than eight neighbors and is not inside a texture, so it is judged by the neighbors it has: a mixed cell is replaced when half of them share one color, and a cell within 0.08 of that color is replaced as before. Before 0.14.14 any mixed cell and any cell within 0.08 of its neighbors was replaced, which flattened deliberate one-pixel texture: on real pixel art that rule moved about twice as many cells away from the reference as towards it. The raster route and the cleanup after a grid reduction keep the earlier rule. See [decision D91](planning/prototype-algorithm-design.md#deviations).

**Letter corners.** Clean can remove a corner that looks like an extra pixel on a staircase. It now leaves the corner in place if the neighboring diagonal space has ink on all four sides, the inside matches the background just outside both arms, and one straight stroke extends beyond that space. This protects the stem of a tiny B without needing to recognize text. It cannot reconstruct letters already lost during resizing.

**Transparent openings.** Clean normally fills an isolated transparent cell surrounded by one color. When both dimensions shrink at least 2× from an exact grid with the intact automatic palette and background removal off, it checks the source first. Every native cell touched by the opening must be transparent and the complete one-cell rim must match the surrounding color. This protects a [handle opening](../prototype/test/opening.test.js) while still cleaning a partly covered pinhole. Irregular openings and multicolored rims can still be lost.

**Thin strokes.** When shrinking an exact grid with its original automatic palette and no axis enlarged, [stroke recovery](../prototype/src/lib/core/stroke.ts) runs after reduction and before final cleanup.

1. Find two matching endpoints separated by one or two missing cells. Inspect both axes, including the image borders.
2. Require a single thin, uninterrupted source run through the local band. Reject third colors, forks and ambiguous area votes. For a slope, use the overlap between source pixels and destination cells to place each step.
3. Reject touching proposals and groups that would close a loop. The engine checks eight-direction connections across the entire output so two simultaneous repairs cannot seal an opening together.
4. Reuse the endpoint color and report restored cells separately in `cleanup.changed.restored`. The earlier reducer bridge has its own counter.

This conservative rule can leave a missing bar inside a closed frame. Even one nearby shade can veto a repair, including a shade grouped with the background during reduction. The pass does not infer continuity through JPEG noise or color remapping. See [decisions D71 and D72](planning/prototype-algorithm-design.md#deviations), [radio antenna tests](../prototype/test/stroke.test.js) and [exact-pixel challenges](../prototype/scripts/stroke-challenge.mjs).

**Related research** [Cartesian Resizing of Line Drawing Pictures for Pixel Line Arts](https://www.jstage.jst.go.jp/article/transinf/E97.D/4/E97.D_1008/_article) explores the tradeoff between connectivity and shape. Pixilate uses its own local tests and loop guard.

### 5. Smooth

`resampleToTarget` in [resample.ts](../prototype/src/lib/core/resample.ts) area-samples premultiplied linear-light colors at four times the fitted width and height. An alpha-weighted Kuwahara filter favors low-variance regions. For each output cell, a [PixelOE](https://github.com/KohakuBlueleaf/PixelOE) contrast rule can favor a light or dark extreme. Otherwise the selector chooses the sample closest to the center-weighted perceptual mean. On thin light or dark ridges it uses an extreme from the unfiltered samples to keep contrast. Palette selection and binary alpha produce the final pixels.

**Large continuous-tone reductions.** With no detected grid, trim or background removal, a reduction of at least 6× on both axes can temper extreme highlights and shadows. Opaque inputs need over 256 colors. If both axes shrink by more than 16×, opaque images keep the normal selector and cleanup because each working sample already covers more than 4×4 source pixels. Cutouts require at least 12× reduction per axis and at least 5% of pixels below alpha 128. Partial alpha bypasses the 256-color screen. Both require over 64 RGB groups among pixels with alpha at least 128, keeping the top four bits of each channel. Smooth averages the selected color equally with the OKLab mean of the sixteen unfiltered area samples on opaque inputs. For cutouts, a visible cell beside transparency takes the darkest covered sample if at least two of its sixteen samples have lightness at most .35. Otherwise a selection at least .15 darker than the covered mean moves toward that mean by 45% in lightness, then takes all three color components from the covered sample nearest that lightness. Coverage of at least half qualifies a sample. This avoids blending the outline into the fill. A thin line with little support can still disappear. Both styles retain the selector’s binary mask on this path. Paired detail recovery still runs afterward. After palette construction Smooth joins an isolated shade to a neighboring color only when the replacement chosen by Clean’s distance and support rule is less than 0.08 away in toe-OKLab. Protected high-contrast accents and dither cells stay. Faithful shares this fallback. Clean uses a smaller automatic palette and more averaging on opaque inputs. See the [raster evaluation](reviews/raster-styles.md).

**Paired dark details.** At reductions of 4× or greater on both axes, the raster path checks for a pair of small dark marks the ordinary selection missed. Each needs a consistent dark center inside an almost opaque, lighter ring. The two centers must have similar colors and lie on the same row, two to six output pixels apart. A nearby third mark can veto the pair even if it is too faint to restore. Each restored cell takes the lightest center sample from its own source region before palette selection. This rule also applies when other styles use the raster path. It recognizes geometry, so it can preserve paired decorations as well as eyes. Tilted or off-center marks can still disappear. See the [paired detail tests](../prototype/test/raster-detail.test.js).

Smooth can discard fine texture or simplify an intentional outline. Compare it with Faithful when a source grid seems plausible. [Content-Adaptive Image Downscaling](https://johanneskopf.de/publications/downscaling/) studies feature-aligned sampling using optimized kernels. Pixilate uses a different, deterministic sequence. See [resampling tests](../prototype/test/resample.test.js).

**Related experiment.** The [adaptive downscaling review](reviews/content-adaptive-downscaling.md) compares feature-aligned sampling with the current editor on thin lines, text and color sprites. The numerical reference runs only in the research scripts. Adaptive, a sixth style that relabeled Smooth's pixels jointly, was measured on the final Smooth and not shipped. It changed only 1.4–4.1 % of Smooth's pixels on real AI images and looked the same. See the [Adaptive review](reviews/adaptive-style.md#final-re-measurement-after-d80d90) and decision D95.

### Shared color processing

[Palette construction](../prototype/src/lib/core/palette.ts) can retain up to 256 distinct colors on qualifying exact art with Auto. Otherwise it uses variance-based box splits, weighted cluster refinement, merging and representative colors. A supplied palette constrains output colors. See [Oklab by Björn Ottosson](https://bottosson.github.io/posts/oklab/), [color math](../prototype/src/lib/core/color.ts) and the [algorithm research survey](research-spikes/algorithms/state-of-the-art.md).

## Why a style is recommended

**Editor safeguard in 0.14.10.** If a plain reduction to a smaller width and height would recommend a solid, opaque image, Pixilate checks whether Smooth retains visible detail. It requires multiple opaque colors and at least two pixels outside the usual color agreement threshold. This can rescue thin lines. It can also preserve high-contrast noise. The [style study](reviews/style-validation.md) covers this tradeoff and compares all five outputs with the earlier engine. Since [decision D90](planning/prototype-algorithm-design.md#deviations), the grid and Clean outputs themselves keep the subject, so this recommendation rule mainly covers a deliberately kept grid (a user-set grid or a colour limit).

**CODE-DERIVED.** Read `buildCandidates` and `recommend` in [pipeline.ts](../prototype/src/lib/core/pipeline.ts) in that order. A manual selection stays separate from the automatic choice.

- **Nearest** gets priority for an unedited resize that exactly recovers aligned, uniform square blocks at the detected dimensions, or an eligible whole-number enlargement of unambiguous, limited-palette pixel art.
- **Original** can win only at unchanged size when no conversion settings require processing. At any other size it is a reference, never recommended.
- **Smooth** usually wins for absent or weak grids without a manual override. The two exceptions are a weak grid at its own size (Faithful) and a heavy opaque reduction (Clean). It can also win when smooth enlargement evidence is strong and the requested size is far from the inferred grid.
- **Faithful** is preferred for a confident exact grid after the direct cases. It is also chosen for a weak grid at exactly its own size without Trim, when its cells are at least 5 px, both axes are confirmed, and the grid's position is not an exact tie at the borders (decision D107). It is also the usual choice for substantial grid reductions. Choose Clean manually to inspect stroke recovery on those images.
- **Clean** can win when it differs from Faithful, agrees on at least 97% of evaluated pixels and passes the outline check. A noisy-grid exception allows 90% agreement with at least 12 noise pixels covering at least 4% of opaque pixels. At a confident grid's own size without Trim, 90% agreement, a kept outline and 12 noise pixels are enough (decision D108). These rules exclude second-difference grids and reductions of at least 1.25× on both axes. Clean is also recommended for an opaque picture without a usable grid that shrinks more than 16× on both axes, where it picks real source colors (decision D104).

These percentages use a color tolerance. They differ from the exact-match metric below. The engine can fall back when a candidate fails. The editor preserves equivalent styles even when the lower-level API deduplicates their pixels.

## Reproducible comparison

### Does stroke repair need its own style?

**OBSERVED, December 13, 2026, Node 24.22.1.** The [style experiment](../prototype/scripts/style-ablation.mjs) compares Faithful, repair alone, cleanup alone and current Clean. It flips the repair gate in memory for a second editor run and verifies that Nearest and Smooth stay byte-identical.

Across 657 conversions (528 procedural, 28 bundled sample, 89 degraded and 12 raster), cleanup alone changed 318 results relative to Faithful. Adding repair to cleanup changed two. Offering repair alone alongside the existing styles would have added one distinct target-size result. These are pixel differences across settings, not estimates of user preference.

The 28 additional controls include a radio with a transparent handle opening. Repair alone can restore its antenna and preserve the opening. Engine 0.14.8 restored the antenna and filled the opening as a pinhole. Starting with 0.14.9, Clean keeps the opening too. In 0.14.8, Faithful was recommended in all seven conversions where repair changed Clean, including the controls. Three of those seven also had other cleanup edits, so automatically selecting Clean on every repair could alter unrelated details.

Keep the five stable choices. If more examples show this tradeoff, test independent repair under Faithful before adding another style.

### Detail checks in 0.14.9

**VERIFIED, December 13, 2026.** Compare with 0.14.8 at commit `220b331`. The [raster test](../prototype/test/raster-detail.test.js) checks for both dark cells at the intended coordinates on a noisy gradient. Seeds 100–131 at three spacings yielded 92 of 96 complete pairs, up from zero. All 96 single-mark, triple-mark and speckle controls retained their previous pixels. These tests simulate specific features. They cannot estimate how often real faces will improve.

The [Clean corner comparison](../prototype/scripts/letter-corners.mjs) uses a 32 × 32 procedural sprite with a six-character nameplate. Eight simulated distortions and 12 seeds yield 96 conversions. The test reads the previous engine from Git, finds the best horizontal offset within one pixel using only its output, then scores both versions at that offset. It counts ink and background using a red-channel threshold of 100. The first six seeds improved 78 pixel classifications and the second six improved 68, with no new mistakes under this measure. This checks shape, not color accuracy or text recognition.

The [lettering probe](../prototype/scripts/letter-probe.mjs) compares 15 glyph arrangements under seven sampling conditions. The output hashes matched the previous engine in all 105 Smooth cases. Both versions passed 100. Blur erased small punctuation and a horizontal offset merged word gaps in two examples. Preserving gaps between letters at fractional offsets remains open. See [D73](planning/prototype-algorithm-design.md#deviations).

### Running the checks

**OBSERVED · December 13, 2026 · Node 24.22.1.** The [comparison script](../prototype/scripts/style-comparison.mjs) runs six project-owned procedural sprites through each of five [synthetic presets](../prototype/test/synth.js). It requests the known native canvas size, stretch fit, automatic colors and no background removal. Original is resized to the same target (area averaging, D78), so it is scored too. Without a target, it still matches the canonical decoded input.

Each cell reports **exact foreground RGBA match % / mean Oklab error**. Higher match and lower error are better. Each sprite has equal weight. Pixels transparent in the reference are excluded to avoid scoring the synthetic backdrop. The [G2 error](../prototype/test/metrics.js) counts a missing opaque pixel as an error of 1. Rounded values can hide small differences.

| Input preset | Original | Nearest | Faithful | Clean | Smooth |
| --- | ---: | ---: | ---: | ---: | ---: |
| Uniform integer blocks | 100.0 / 0.000 | 100.0 / 0.000 | 100.0 / 0.000 | 100.0 / 0.000 | 100.0 / 0.000 |
| Fractional nearest | 36.5 / 0.061 | 70.6 / 0.086 | 100.0 / 0.000 | 100.0 / 0.000 | 77.9 / 0.026 |
| Fractional bilinear | 37.0 / 0.072 | 69.9 / 0.080 | 97.8 / 0.008 | 97.8 / 0.008 | 87.2 / 0.021 |
| Heavy grid drift | 0.1 / 0.080 | 0.0 / 0.111 | 0.0 / 0.032 | 0.0 / 0.033 | 0.0 / 0.045 |
| Heavy JPEG damage | 0.8 / 0.051 | 0.0 / 0.135 | 8.3 / 0.003 | 8.3 / 0.003 | 0.0 / 0.018 |

The JPEG row illustrates why both numbers matter. Few colors match byte for byte, yet the average error for Faithful and Clean is small. The table cannot measure unwanted background pixels, visual preference, automatic size detection or performance on arbitrary artwork.

**Stroke benchmark.** On the Clean subset of [stroke-eval.mjs](../prototype/scripts/stroke-eval.mjs), the helper restored 145 of 908 broken synthetic lines and introduced zero new end-to-end closures in 2,464 gap cases. This isolates the helper. It bypasses the editor’s routing checks. All 640 separate sprite reductions stayed unchanged. The [integration tests](../prototype/test/stroke.test.js) demonstrate the narrower benefit on straight and slanted antennas with intact and deliberately cut variants.

Run from the repository root with the pinned Node version. Install dependencies once with `npm ci` inside `prototype`.

```sh
cd prototype
node scripts/style-comparison.mjs
node scripts/style-ablation.mjs
node scripts/letter-probe.mjs
node scripts/letter-corners.mjs # requires 220b331 in local Git history
node scripts/stroke-challenge.mjs
node scripts/stroke-challenge.mjs --identity
node scripts/stroke-eval.mjs
npm test -- --no-file-parallelism
```

The identity control should miss every required repair. For release checks, use the [regression gates](../prototype/test/regression.test.js), [benchmark methodology](research-spikes/evaluation/benchmark-methodology.md) and [decision log](planning/prototype-algorithm-design.md#deviations). Local-only suites can skip when their fixtures are unavailable. Update this reference and rerun the comparison when changing a style, threshold or fixture.

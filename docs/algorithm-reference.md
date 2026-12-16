# Pixilate algorithm reference

Engine 0.18.2 · Clean profile `ai-sprite-crisp/17` · December 16, 2026

To add or change a style, continue with [Building a new style](new-styles.md).

## Which style should I use?

| Key | Style | Start here when… | Check before saving |
| --- | --- | --- | --- |
| 1 | [Clean](#4-clean) | You have messy AI pixel art or a detailed picture. | Compare eyes, lettering, texture and intentional gaps with Faithful. |
| 2 | [Faithful](#3-faithful) | You see a regular pixel grid, even through blur. | Inspect the detected size and one-pixel details. |
| 3 | [Smooth](#5-smooth) | You have a small cutout without a grid, or flat poster-like art. | Check whether small shapes survived the reduction. |
| 4 | [Adaptive](#6-adaptive) | Smooth looks speckled on a textured picture. | Compare with Smooth. On simple pictures they are nearly the same. |
| 5 | [Nearest](#2-nearest) | You want an exact block reduction, or a plain resize to compare with. | Look for skipped lines, uneven pixel widths and thousands of colors. |
| 6 | [Bilinear](#1-bilinear) | You want to compare with what an ordinary resize gives. | Soft edges and partial transparency remain. It is not pixel art. |

**How each style works, in one line each** (CODE-DERIVED):

| Style | Where its pixels come from | What happens next |
| --- | --- | --- |
| Bilinear | A weighted average of the source pixels around each output pixel, as ordinary image resizers do. | Nothing. Soft edges stay. |
| Nearest | One source pixel per output pixel, at a fixed position. | Nothing. |
| Faithful | One color per cell of the detected grid, read from the inside of the cell. Without a grid, Smooth's resize. | Reduced palette, solid or empty pixels. |
| Clean | Faithful’s cells, or Smooth’s resize without a grid. From 6× reduction on opaque pictures, a color picked directly from the source. | Near-shade stray pixels replaced, jagged corners removed, short breaks in thin lines repaired. |
| Smooth | A 4× working image of the whole picture. The most typical sample of each output pixel wins, with extra contrast on thin lines. | Reduced palette, solid or empty pixels. |
| Adaptive | Smooth's palette and transparency. Each pixel takes the color that covers most of its area and agrees with its neighbors. | Solid or empty pixels. |

The app shows a shorter version of this under the picker ([strings](../app/src/locales/en.json), keys `desc_*`).

The [picker and keyboard shortcuts](../app/src/lib/copy.ts) use a fixed order. Pixilate’s own styles come first: Clean, Faithful, Smooth. Clean leads because it is the most often recommended at the opening size (51 of 96 local AI images, Faithful 36, Smooth 9; **OBSERVED, local-only, not rights-cleared**). The second row holds Adaptive and the two ordinary resizes, Nearest and Bilinear, for comparison. The recommendation star moves while the keys stay fixed.

**Before** is a viewing mode that always shows the source. **Bilinear** is the source resized to the chosen size and fit. A picture always opens at a size, so every style can be compared at once. Equal results keep separate labels in the editor. [Preview crops](../app/src/lib/stylePreview.ts) magnify a shared detail and can miss changes elsewhere. The detail is chosen from the source under the Faithful output, never from output colors, so it stays in place when you change the color limit or the style. Check the full canvas at 1× or higher.

## What the engine does

**CODE-DERIVED** from the [conversion pipeline](../prototype/src/lib/core/pipeline.ts). All work runs locally. [Decoding](../prototype/src/lib/decode.ts) produces RGBA pixels. [Canonicalization](../prototype/src/lib/core/canonical.ts) zeros hidden RGB where alpha is zero. The editor requests every style at the chosen size and color limit from [the worker](../app/src/lib/jobs.ts).

| Setting | Bilinear | Nearest | Faithful, Clean, Smooth and Adaptive |
| --- | --- | --- | --- |
| Target dimensions and fit | Applied | Applied | Applied |
| Manual grid | Ignored | Ignored | Guides grid recovery in Faithful and Clean. Smooth and Adaptive sample the raster. |
| Color limit | Applied | Applied | Applied |
| Background removal | Cut from the source before the resize | Cut from the source before the resize | Applied to the cells when requested and supported |
| Crop empty space (app) | Cuts the finished picture | Cuts the finished picture | Cuts the finished picture |
| Alpha | Averaged, partial alpha kept; binary with a color limit | Sampled; binary with a color limit | Binary transparent or opaque |

**Background removal on Bilinear and Nearest** (CODE-DERIVED, [decision D114](planning/prototype-algorithm-design.md#deviations)). Both follow Faithful's decision. The engine finds the background on the source, makes it transparent and then resizes, so Bilinear's soft edges hold no background color. Source pixels at the edge that blend background and subject are removed first, because Nearest would copy them as a colored outline.

**Color limit on Bilinear and Nearest** (CODE-DERIVED, [decisions D76 and D77](planning/prototype-algorithm-design.md#deviations)). Auto leaves both styles byte-identical. With a number N, alpha becomes binary first, as in the other styles: alpha 128 or more is opaque and anything lower is transparent. For Bilinear this happens after the resize. If the visible pixels already use N colors or fewer, they keep their exact colors. Otherwise the shared [palette construction](../prototype/src/lib/core/palette.ts) runs with one cell per pixel. Above 262,144 visible pixels, the engine divides them in scan order into 262,144 groups of nearly equal size and takes one pixel at a varying offset from each. All visible pixels then snap to the nearest palette entry. This avoids sampling only one phase of a repeating pattern. Very small details can still miss the sample. The export has at most N visible colors, and Details reports the exact count.

Contain preserves proportions with padding, cover crops to fill, and stretch allows distortion. Preview zoom is independent of export. Save enlargement repeats output pixels by an integer factor after style selection. See [settings](../app/src/lib/opts.ts) and [export geometry](../app/src/lib/geometry.ts).

### 1. Bilinear

The internal ID is still `original`. `originalStyle` → `resized` → [`resizeImage`](../prototype/src/lib/core/resize.ts) → `directResult`. Fit, crop and centring are the same as Nearest. Each axis is then resized independently with the bilinear (triangle) filter:

- **Reducing.** The triangle is widened by the reduction, so every source pixel counts and pixels near the center weigh more. This antialiased form is what common image editors and libraries call bilinear. Plain two-tap bilinear would skip pixels and alias.
- **Enlarging.** Bilinear interpolation between pixel centres, clamped at the edges.
- **Equal size.** The axis is copied.

Colour is weighted by alpha, so transparent pixels never tint edges, and averaged in sRGB like browsers and common editors. Weights are integers and rounding is half-even, so the output is identical everywhere and stays within the input's range: no ringing or halos.

At the source size with no crop, Bilinear is the canonical decoded source, with the color limit applied when one is set. A PNG export can differ from the input file in compression, format and metadata, and a compatibility decoder can also affect colors. See the [PNG specification](https://www.w3.org/TR/png-3/) for sample and alpha semantics.

**Why bilinear.** The style shows what an ordinary resize gives, under the name of its algorithm (decision D111). Area averaging was used until engine 0.15.8 and is slightly closer to the source, but it is not what people know as a named resize ([measurement](reviews/original-resize.md)). Lanczos and Catmull-Rom overshoot by up to 33 levels at hard edges. With a color limit, the resized pixels are then limited as described above.

**Check** [resize tests](../prototype/test/resize.test.js) and [editor export tests](../app/e2e/editing.spec.ts) decode the download and compare pixels with the engine.

### 2. Nearest

`nearest` computes the fitted rectangle and samples one source pixel per output pixel. For a crop starting at `x0`, compute `dx = cropWidth / fittedWidth` first. Output column `x` takes source column `x0 + floor(x × dx)`. Apply the same rule vertically. Coordinates are relative to the fitted image. There is no half-pixel offset or blending.

For example, reducing five columns to three samples columns 0, 1 and 3. A detail confined to column 2 disappears. By contrast, reducing a 576 × 384 image made of perfectly uniform 4 × 4 blocks to 144 × 96 recovers every block color. A divisible image size alone cannot establish that the blocks are uniform.

**Reference** [Aseprite resize implementation](https://github.com/aseprite/aseprite/blob/main/src/doc/algorithm/resize_image.cpp#L24-L39) informed the origin convention. Other editors can resolve boundaries differently. See [decision D69](planning/prototype-algorithm-design.md#deviations) and [pipeline tests](../prototype/test/pipeline.test.js).

### 3. Faithful

The internal ID is `grid`. [Grid detection](../prototype/src/lib/core/grid.ts) looks for exact repeated blocks, checks for native 1:1 art, and uses edge spacing and second differences to estimate less regular grids. [Cell sampling](../prototype/src/lib/core/sample.ts) reads inset interiors to avoid contaminated borders. [Kernel fitting](../prototype/src/lib/core/fitcells.ts) helps recover smoothly enlarged cells when supported by the evidence.

**Filling the frame** (CODE-DERIVED, [decision D100](planning/prototype-algorithm-design.md#deviations)). A detected grid's cell count rarely has exactly the picture's shape: edge cells are partial, and AI cells are often slightly taller than wide. When Faithful or Clean resamples the cells to another size, it fits the picture's own shape, as Smooth and Nearest do. An opaque picture then fills the frame instead of getting empty rows or columns. A size within one cell or 2 % of the grid re-solves the grid at that size. Padding remains only when the chosen size has a different shape from the picture, or when exact pixel art is kept 1:1.

**One axis at twice the cell size** (CODE-DERIVED, [decision D102](planning/prototype-algorithm-design.md#deviations)). When one axis reads about twice the cell size of the other, either the art has double-wide pixels or that axis was misread. If the picture also has clear edges halfway between that axis's cuts, the cell size is halved. Otherwise it stays.

**Same frame for every style** (CODE-DERIVED, decision D103). At the detected grid's own size, Smooth, Nearest and Bilinear fill the frame too, instead of leaving a thin empty strip.

**Drifting AI grids** (CODE-DERIVED, [decisions D98, D101 and D115](planning/prototype-algorithm-design.md#deviations)). AI images often draw pixel blocks whose size is nearly constant while their position slips by part of a block across the image. The whole-image edge spectrum then smears, and the detector above reports a weak grid or none. When that happens, the engine measures the block size from up to 256 rows and 256 columns separately. Each line's edges are compared with themselves at every shift, so a line keeps its own phase and the slip cannot cancel the signal. Soft transparent edges, such as a feathered matte, are ignored, because they follow the matte rather than the blocks. The size that best separates peaks from troughs across both axes wins, with a guard against choosing half the true size, and each axis then refines it to a fraction of a pixel. If the whole-image estimate for an axis agrees within 3 %, that more precise estimate is used instead. The cuts are placed on the regular lattice of that size and then pulled toward nearby edges. The image is also split into bands about five blocks deep. Each band gets its own cuts, solved outward from the middle band so a slow drift can build up, and keeps them only when they fit its edges clearly better than the whole-image cuts. Each cell is read between the cuts of its own band. When the edges also sit halfway between the cuts, or at the thirds, the blocks are taken to be half or a third of that size, and the smaller blocks are checked again the same way. This catches art drawn mostly in two- or three-block strokes but with some one-block details. When bold strokes carry most of the edge contrast but many cells still hold a crisp step of their own (a large pixel font over a scene with one-block stair steps), the size is not divided and the drift reading is declined instead: no grid is better than one three times too coarse. The drift reading counts only when both axes repeat clearly and strongly enough, the cells are mostly uniform and evenly sized, there are at least eight cells per axis, the lines hold enough edges and no more than about two edge steps per block along a line (flat blocks change colour only at their borders; a sprite sheet or a textured image has more). Otherwise detection keeps its previous verdict. If that verdict is no grid and the reading misses only narrowly, with very even cells, it is offered as a faint grid ([D134](planning/prototype-algorithm-design.md#deviations)). When drift agrees with an earlier weak reading (the same block size on both axes, or counts within one block), the weak reading keeps its cuts. When the earlier reading was a weak grid of another size, drift supplies the cuts, but the grid stays weak: Faithful is recommended only at exactly that grid's size ([decision D107](planning/prototype-algorithm-design.md#deviations)), Smooth at other sizes, and you are still asked to choose the size, with the drift size offered. When the earlier reading reports no grid, an accepted drift reading becomes a normal grid, even if the estimated periods agree. The drift reading serves its own size and whole multiples of it (with Trim, of the trimmed block count), where each block becomes 2 × 2, 3 × 3 or more equal pixels ([decision D112](planning/prototype-algorithm-design.md#deviations)), apart from the half-block details below. At any other size the engine uses its earlier reading exactly as it would without drift recovery, and the requested-size alignment described below then applies as usual. Drift recovery never replaces the 1:1 verdict for low-color art with hard transparency, and it stays off for images that look like a smooth (bilinear or bicubic) enlargement, judged by how many pixels sit on straight color ramps, because those are handled better by the smooth-upscale and raster routes.

The pipeline can use native cells, lock a nearby grid to the target, enlarge by repetition, or [reduce by fractional coverage](../prototype/src/lib/core/resample.ts). The reducer groups close tones, weighs their coverage and protects thin high-contrast features. When one exact shade covers more than half of the winning group’s area, the pixel takes that shade instead of an average ([D128](planning/prototype-algorithm-design.md#deviations)). Large reductions also use core continuity rules. Faithful skips the optional Clean profile. With no usable grid, the editor offers the same raster pixels as Smooth under Faithful.

**No blank style.** A visible subject must never come out blank. If a grid reading would return no visible pixel, or one colour while the source has several, that style is rendered with the raster path instead and its report says `path: fallback-raster` with the raster route. Clean retries without its profile when the profile caused the loss. A user-set grid (`manualPeriod`) is explicit and keeps the grid path. An opaque lattice whose cells already mix several colours keeps its own coarse reading, because the raster path measured lower exact-colour fidelity there. See [decision D79](planning/prototype-algorithm-design.md#deviations) and [blank tests](../prototype/test/blank.test.js).

For an unmasked conversion without trimming, background removal or a manual period, the requested size can supply a grid period when detection finds weak or no grid evidence. Alpha and visible OKLab color edges must agree with that period on both axes. The engine compares several phases and favors zero when the gain is small. For accepted phases it adjusts the source cuts with the same output-cell indices. Clean uses the same cuts before cleanup. An offset near half a cell is ambiguous, and offsets a whole cell apart describe the same seams. On transparent art, ink where the nearest offset needs empty canvas means the art may sit one cell further along, so the fallback declines. See the [phase evaluation](reviews/faithful-phase.md).

**Method sources** The [unfake.js review](research-spikes/products/unfake-js.md) traces the detector, grid lock, elastic boundaries and inset sampling to version 1.4.0. The [Retro Diffusion fixer review](research-spikes/products/retro-diffusion-pixel-art-fixer.md) documents the rule for preferring the smallest qualifying grid period. See the [detector design](planning/prototype-algorithm-design.md#approximate-grid-detector) for Pixilate’s thresholds and modifications.

**Second opinion on faint grids** (CODE-DERIVED, [decisions D118 and D120](planning/prototype-algorithm-design.md#deviations)). A slight rotation, noise or uneven blocks can hide a grid from the checks above. When they report no grid, a weak one, or low-color art at 1:1, the engine cuts the picture into 24 strips and tries every count from 8 to 128 blocks per axis. A count wins when the edges of all strips repeat in step, allowing a small steady shift from strip to strip, and clearly better than any other count. Heavy grain is averaged along the edges first. The result is offered as a faint grid, with its size as the suggestion, and converting at that size or a whole multiple of it reads the recovered blocks, also with Remove background. Where only a few lines carry the evidence, the blocks must also be square, because a few straight edges fit some count by chance ([D121](planning/prototype-algorithm-design.md#deviations)). Pictures drawn without a grid rarely get one from any of these checks: 1 of 48 synthetic test pictures did, and 152 of 7,200 made of plain shapes and noise. See the [head-to-head](reviews/reference-head-to-head.md#strip-phase-recovery-d118).

**Check inside the cells** (CODE-DERIVED, [decision D124](planning/prototype-algorithm-design.md#deviations)). A weak lattice can be checked at twice its count. A drifting lattice can also be checked at a finer pitch supported by the earlier spectral reading. The check samples 16 points inside selected cells, following any band-local cuts, and counts colors more than 0.1 from their cell median in OKLab L1 distance. It adjusts for the expected drop in mixed colors as cells get smaller. A finer size must clearly beat the original cuts and a fresh lock at the original size on the larger confirmation sample. The conversion uses the verified cuts when the request matches the new suggestion. Exact, high-confidence, JPEG and smooth-enlargement readings bypass this check.

**Blocks read at twice their size** (CODE-DERIVED, [decision D129](planning/prototype-algorithm-design.md#deviations)). Bold shapes can make two blocks look like one. When a clear grid has many cells with more than one color inside and half the block size removes almost half of that mixing, the smaller size is used.

**Details of half a block** (CODE-DERIVED, [decisions D131, D138 and D139](planning/prototype-algorithm-design.md#deviations)). AI art often draws faces and letters with smaller blocks than the rest. One output pixel per block cannot show them. At twice the grid’s size, or another even multiple, Faithful and Clean read each quarter of a block separately and change it only where most of its pixels clearly agree on another palette color. Clean leaves out single quarters that stand alone. At least 3% of the quarters must change. If colors change inside the blocks more often than between them, the grid lines are half a block off and nothing is added. At the grid’s own size the app says when doubling would show more. Without such details a multiple stays an exact enlargement.

**Limit** Repeating patterns, inconsistent block spacing and flattened backgrounds can mislead detection. Drift recovery assumes one block size per axis: art that mixes block sizes gets the dominant size, and at that size details drawn at half a block are averaged into their cell. Band cuts apply only to grids found by drift recovery, not to grids the spectral detector accepts. See the [AI grid recovery review](reviews/ai-grid-recovery.md). A manual grid changes the sampling hypothesis. It cannot restore detail already lost in the source. See [grid tests](../prototype/test/grid.test.js) and [grid research](research-spikes/algorithms/state-of-the-art.md#5-detecting-a-real-or-approximate-pixel-grid).

### 4. Clean

Clean applies [indexed cleanup](../prototype/src/lib/core/cleanup.ts) to grid recovery or, without a grid, to raster conversion. It evaluates isolated colors, pinholes, small islands and staircase corners. Strong source evidence and texture checks protect some intentional details. An isolated eye or highlight can still resemble noise.

**Reductions of opaque pictures (D105, D106, D110).** Clean can pick a source color directly. It looks at 25 points within each footprint, estimates the local color and boosts contrast against neighboring footprints. It uses that estimate to select one of the 25 colors, favoring the center. Auto uses the shared automatic palette and joins isolated, closely matching shades. This can preserve small colored features, though some fine textures still break into dots.

This path requires an opaque image with more than 256 colors and more than 64 occupied four-bit-per-channel bins. Without a grid it applies from 6× on both axes. With a grid, weak or clear, it applies above 16× when the grid would need shrinking along both axes. Exact pixel art, a size within one cell or 2 % of the grid, and half the size of a clear grid (every output pixel then covers 2 × 2 whole cells) keep the grid route. An explicit grid, manual period, background removal or trim excludes it. Supplied palettes and color limits still take precedence. See the [evaluation](reviews/raster-styles.md#heavy-opaque-reductions-december-14-2026).

**Large transparent cutouts.** With no detected grid, trim or background removal, a cutout with at least 5% of pixels below alpha 128 that shrinks at least 12× on both axes gets its extremes tempered. A visible cell beside transparency takes the darkest covered sample if at least two of its sixteen samples have lightness at most .35, which keeps outlines. Elsewhere Clean keeps highlights above .65 lightness, dark ink at or below .35, and strokes at least .15 darker than the mean lightness of covered samples in the cell. For other cells it moves the target lightness 80% toward the local mean, keeps the a and b coordinates of the selected color, and takes the covered sample nearest to that target in OKLab. It builds up to twenty-eight colors on Auto and only joins isolated shades below 0.18 toe-OKLab distance. This keeps a bright accent from taking on the surrounding shadow color.

**Near-shade strays on a grid.** When the output keeps the recovered grid cells at native size or a whole-number enlargement, Clean can replace a cell with no same-color neighbor above, below or to either side. It picks the neighboring palette color closest to the source sample, within 0.06 toe-OKLab distance with chroma differences weighted twice. The rule requires at least 100 opaque cells per color in use. Pure cells, checker dither, straight diagonals of at least three cells, and outline cells and corners that the source shows stay (D126). A low-contrast isolated detail can still be lost. The palette entries keep their values. See [decisions D97 and D117](planning/prototype-algorithm-design.md#deviations).

**Isolated cells on a grid (0.14.19).** A cell with no neighbor of its own color is replaced by the most common neighboring color only in two situations. First, the cell was a mixture in the source (its main color covers under 60% of it) and either five or more of its eight neighbors share one color or the cell is within 0.15 Oklab of that color. Second, all eight neighbors share one color and the cell is within 0.08 of it. Full cells in textured areas stay. A cell on the outline of the subject, next to transparency, has fewer than eight neighbors and is not inside a texture, so it is judged by the neighbors it has: a mixed cell is replaced when half of them share one color or it is within 0.15 Oklab of that color, and any cell within 0.08 is replaced as before. Before 0.14.14 any mixed cell and any cell within 0.08 of its neighbors was replaced, which flattened deliberate one-pixel texture: on real pixel art that rule moved about twice as many cells away from the reference as towards it. The raster route and the cleanup after a grid reduction keep the earlier rule. See [decision D91](planning/prototype-algorithm-design.md#deviations).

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

**The steps in order** (CODE-DERIVED):

1. Area-average the fitted picture to 4 × 4 working samples per output pixel, in premultiplied linear light.
2. Filter a copy: each sample takes the mean of the calmest of the four 3 × 3 squares that have it as a corner (Kuwahara, radius 2).
3. Mark ridges on the unfiltered samples: thin dark or light features at least .06 lighter or darker in lightness than their surroundings. A line between two pixels is given to one of them.
4. An output pixel is opaque when at least 8 of its 16 samples are.
5. On a ridge, take the darkest or brightest unfiltered sample. Elsewhere take the darkest sample when the median is below the mean and the bright tail is the longer one, and the brightest in the mirrored case. Otherwise take the sample closest to the average, in which the middle four samples count most.
6. Restore paired dark details, described below.
7. Build the palette from the picked samples.

**No averaging (D109).** Until engine 0.15.6, Smooth averaged its picked color with the local mean on large reductions. That paled colors and left gray fringes on letters and outlines, so it was removed. Smooth now keeps the sample it picked at every size, and Faithful shares this output when it has no grid.

**Paired dark details.** At reductions of 4× or greater on both axes, the raster path checks for a pair of small dark marks the ordinary selection missed. Each needs a consistent dark center inside an almost opaque, lighter ring. The two centers must have similar colors and lie on the same row, two to six output pixels apart. A nearby third mark can veto the pair even if it is too faint to restore. Each restored cell takes the lightest center sample from its own source region before palette selection. This rule also applies when other styles use the raster path. It recognizes geometry, so it can preserve paired decorations as well as eyes. Tilted or off-center marks can still disappear. See the [paired detail tests](../prototype/test/raster-detail.test.js).

Smooth can discard fine texture or simplify an intentional outline. Compare it with Faithful when a source grid seems plausible. [Content-Adaptive Image Downscaling](https://johanneskopf.de/publications/downscaling/) studies feature-aligned sampling using optimized kernels. Pixilate uses a different, deterministic sequence. See [resampling tests](../prototype/test/resample.test.js).

**Related experiment.** The [adaptive downscaling review](reviews/content-adaptive-downscaling.md) compares feature-aligned sampling with the current editor on thin lines, text and color sprites. The numerical reference runs only in the research scripts. Adaptive, a sixth style that relabeled Smooth's pixels jointly, was measured on the final Smooth and not shipped at first. It changed only 1.4–4.1 % of Smooth's pixels on real AI images and looked the same. See the [Adaptive review](reviews/adaptive-style.md#final-re-measurement-after-d80d90) and decisions D95 and D113.

### 6. Adaptive

[`adaptiveToTarget`](../prototype/src/lib/core/adaptive.ts) starts from Smooth's result and keeps its transparency. It builds its palette from Smooth's pixels with the same color options, so on exact pixel art it can have fewer colors than Smooth. It then reassigns colors so that each pixel matches most of its own area (a truncated distance over its 4 × 4 working samples) and differs from a neighbor only where the source shows a real edge. Textured areas become calmer patches while outlines and highlights are protected.

**The steps in order** (CODE-DERIVED, constants at the top of the file):

1. Build the palette from Smooth's pixels, with the same color options.
2. Score every palette color for every pixel: the center-weighted distance to its opaque working samples, where no sample counts for more than .08. Outliers therefore have little weight.
3. Charge .35 × .08 for each of the four neighbors with another color. The charge falls where the source has a color or transparency step between the two pixels, to half at a contrast of .05, or .15 inside texture. Texture means more than 20 ridge pixels in a 5 × 5 window.
4. Lock Smooth's choice on ridges outside texture, on 3 × 3 checker dithers and on every transparent pixel.
5. Run six passes in a checkerboard order. Each pixel picks the cheapest of its own color, its neighbors' colors and its best-scoring color, never further than .12 from Smooth's original pick, with hue and saturation counted twice.

It returns Smooth's pixels, with a note in the report, below two source pixels per output pixel, without an opaque color, or above 2²⁴ scores.

It is never recommended automatically. **OBSERVED, local-only, not rights-cleared:** it differs from Smooth in 0–15.8% of opaque pixels, median 5.2% ([decision D113](planning/prototype-algorithm-design.md#deviations), [experiment](reviews/adaptive-style.md)).

### Shared color processing

[Palette construction](../prototype/src/lib/core/palette.ts) can retain up to 256 distinct colors on qualifying exact art with Auto. Otherwise it uses variance-based box splits, weighted cluster refinement, merging and representative colors. In order (CODE-DERIVED):

1. Count the distinct 8-bit colors of the cells. If the grid is exact, or at least 95% of the cells are a single source color, and there are at most 256, keep them all.
2. Split into at most 64 boxes by variance (Wu), then refine with up to 20 rounds of weighted k-means.
3. Merge the pair that costs least while its colors are closer than .045. A color whose nearest neighbor is further than .12 is protected, so eye whites and glints survive.
4. With a color limit, keep merging down to it, protected colors last. A limit above 64 is capped at 64, with a warning.
5. Grouping by color alone can join areas that were drawn apart, such as dark rock and night sky. On pictures with at least 100 opaque pixels per color, a group is divided again when both parts are large enough, lie together in the picture, and meet at a visible step. Parts are told apart by their own color or by the average around them, so a smooth area separates from a glittering one. Scattered noise and smooth gradients fail this test. Structured texture can pass it. On Auto, a large picture with many drawn colors may go past 64, up to 128. Where an output pixel covers fewer than about four source pixels along an axis, grain is not averaged out, so a part must be three times as large. Below two, nothing is divided again.

   Two exceptions allow finer shades without a visible step: above 48 colors everywhere, and otherwise only in dark groups, because step 3 squeezes dark tones together. Colors under about level 6 of 255 count as one black. On Auto, white highlights that were joined to a tinted light color also get their own entry (decisions [D116, D122, D123, D125, D127, D130, D133, D136 and D137](planning/prototype-algorithm-design.md#deviations)).
6. Each entry becomes the cell color nearest to its group's center, so the palette itself adds no mixtures. Cell colors can already be averages. Without a grid, only Clean's 25-point pick takes every color directly from the source.

Clean uses the same palette on its source-color path, and at most 28 colors on large cutouts. For smooth enlargements with a clean kernel fit, close colors merge only when they look like one color (D48).

Distances are in OKLab with a corrected lightness that spreads dark tones (`toeL`). A supplied palette constrains output colors. See [Oklab by Björn Ottosson](https://bottosson.github.io/posts/oklab/), [color math](../prototype/src/lib/core/color.ts) and the [algorithm research survey](research-spikes/algorithms/state-of-the-art.md).

### Background removal

Off unless chosen. All six styles follow the same switch (CODE-DERIVED, [cleanup.ts](../prototype/src/lib/core/cleanup.ts)).

1. **Estimate.** The border pixels are grouped by color. One color on at least 60% of the opaque border is a solid background. Two light colors that alternate regularly are a painted checkerboard. Otherwise a smooth gradient is fitted to the border. If less than 40% of the border is opaque, there is nothing to remove.
2. **Check.** On the cells, a solid color or gradient must match at least 90% of the border within .03, and a checkerboard 60% within .035. The subject may touch at most 2% of the border. If a check fails, the picture stays as it is and the report gives the reason.
3. **Fill** from the border inwards, so a patch of background color enclosed by the subject stays. Shadows stay too.
4. **Specks.** Tiny floating pieces close to the background color go with it.

Faithful, Clean, Smooth and Adaptive do this on their cells, before the palette. Bilinear and Nearest first make the background transparent on the source, as described above (D114). A removal that would leave nothing is refused.

## Why a style is recommended

**Editor safeguard in 0.14.10.** If a plain reduction to a smaller width and height would recommend Faithful or Clean and that picture is one solid, opaque color, Pixilate checks whether Smooth retains visible detail. It requires multiple opaque colors and at least two pixels outside the usual color agreement threshold. This can rescue thin lines. It can also preserve high-contrast noise. The [style study](reviews/style-validation.md) covers this tradeoff and compares the five outputs of that time, before Adaptive, with the earlier engine. Since [decision D90](planning/prototype-algorithm-design.md#deviations), the grid and Clean outputs themselves keep the subject, so this rule is a last resort. It never runs with a user-set grid, a color limit, a palette, Trim or Remove background.

**CODE-DERIVED.** Read `buildCandidates` and `recommend` in [pipeline.ts](../prototype/src/lib/core/pipeline.ts) in that order. A manual selection stays separate from the automatic choice.

- **Nearest** gets priority for an unedited resize that exactly recovers aligned, uniform square blocks at the detected dimensions, or an eligible whole-number enlargement of unambiguous, limited-palette pixel art.
- **Bilinear** can win only at unchanged size when no conversion settings require processing. At any other size it is a reference, never recommended.
- **Smooth** usually wins for absent or weak grids without a manual override. The two exceptions are a weak grid at its own size (Faithful) and a large opaque reduction (Clean). It can also win when smooth enlargement evidence is strong and the requested size is far from the inferred grid.
- **Faithful** is preferred for a confident exact grid after the direct cases. It is also chosen for a weak grid at exactly its own size without Trim, when its cells are at least 5 px and the grid's position is not an exact tie at the borders. Below 96 cells on an axis, the edges or an accepted drift reading must also confirm the grid (decisions D107 and D132). It is also the usual choice for substantial grid reductions. Choose Clean manually to inspect stroke recovery on those images.
- **Clean** can win when it differs from Faithful, agrees on at least 97% of evaluated pixels and passes the outline check. A noisy-grid exception allows 90% agreement with at least 12 noise pixels covering at least 4% of opaque pixels. At a confident grid's own size without Trim, 90% agreement, a kept outline and 12 noise pixels are enough (decision D108). These rules exclude second-difference grids and reductions of at least 1.25× on both axes. Clean is also recommended for an opaque picture without a usable grid where it picks real source colors: from 6× on both axes without a grid, above 16× with a weak one (decisions D104 and D110).

These percentages use a color tolerance. They differ from the exact-match metric below. The engine can fall back when a candidate fails. The editor preserves equivalent styles even when the lower-level API deduplicates their pixels.

## Reproducible comparison

### Does stroke repair need its own style?

**OBSERVED, December 13, 2026, Node 24.22.1.** The [style experiment](../prototype/scripts/style-ablation.mjs) compares Faithful, repair alone, cleanup alone and current Clean. It flips the repair gate in memory for a second editor run and verifies that Nearest and Smooth stay byte-identical.

Across 657 conversions (528 procedural, 28 bundled sample, 89 degraded and 12 raster), cleanup alone changed 318 results relative to Faithful. Adding repair to cleanup changed two. Offering repair alone alongside the existing styles would have added one distinct target-size result. These are pixel differences across settings, not estimates of user preference.

The 28 additional controls include a radio with a transparent handle opening. Repair alone can restore its antenna and preserve the opening. Engine 0.14.8 restored the antenna and filled the opening as a pinhole. Starting with 0.14.9, Clean keeps the opening too. In 0.14.8, Faithful was recommended in all seven conversions where repair changed Clean, including the controls. Three of those seven also had other cleanup edits, so automatically selecting Clean on every repair could alter unrelated details.

Keep the stable choices. If more examples show this tradeoff, test independent repair under Faithful before adding another style.

### Detail checks in 0.14.9

**VERIFIED, December 13, 2026.** Compare with 0.14.8 at commit `220b331`. The [raster test](../prototype/test/raster-detail.test.js) checks for both dark cells at the intended coordinates on a noisy gradient. Seeds 100–131 at three spacings yielded 92 of 96 complete pairs, up from zero. All 96 single-mark, triple-mark and speckle controls retained their previous pixels. These tests simulate specific features. They cannot estimate how often real faces will improve.

The [Clean corner comparison](../prototype/scripts/letter-corners.mjs) uses a 32 × 32 procedural sprite with a six-character nameplate. Eight simulated distortions and 12 seeds yield 96 conversions. The test reads the previous engine from Git, finds the best horizontal offset within one pixel using only its output, then scores both versions at that offset. It counts ink and background using a red-channel threshold of 100. The first six seeds improved 78 pixel classifications and the second six improved 68, with no new mistakes under this measure. This checks shape, not color accuracy or text recognition.

The [lettering probe](../prototype/scripts/letter-probe.mjs) compares 15 glyph arrangements under seven sampling conditions. The output hashes matched the previous engine in all 105 Smooth cases. Both versions passed 100. Blur erased small punctuation and a horizontal offset merged word gaps in two examples. Preserving gaps between letters at fractional offsets remains open. See [D73](planning/prototype-algorithm-design.md#deviations).

### Running the checks

**OBSERVED · December 13, 2026 · Node 24.22.1.** The [comparison script](../prototype/scripts/style-comparison.mjs) runs six project-owned procedural sprites through each of five [synthetic presets](../prototype/test/synth.js). It requests the known native canvas size, stretch fit, automatic colors and no background removal. The resize column was measured with the earlier area averaging (D78).

Each cell reports **exact foreground RGBA match % / mean Oklab error**. Higher match and lower error are better. Each sprite has equal weight. Pixels transparent in the reference are excluded to avoid scoring the synthetic backdrop. The [G2 error](../prototype/test/metrics.js) counts a missing opaque pixel as an error of 1. Rounded values can hide small differences.

| Input preset | Area average | Nearest | Faithful | Clean | Smooth |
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

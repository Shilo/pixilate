# Pixel Art Fixer head-to-head

December 15, 2026 · **OBSERVED** on committed procedural fixtures.

Before the drift agreement change, Pixilate recovered the exact native size in 171 of 252 cases. Pixel Art Fixer recovered it in 210. Given the native size, Pixilate averaged 0.0090 per-pixel OKLab error and the reference averaged 0.0116. Across 12 continuous illustrations and textures, Pixilate suggested a grid once and the reference CLI returned dimensions all 12 times.

| Damage | Pixilate exact / within 1 | Reference exact / within 1 | Pixilate known-size error | Reference known-size error |
| --- | ---: | ---: | ---: | ---: |
| Clean integer upscale | 18 / 18 | 18 / 18 | 0.0000 | 0.0000 |
| Fractional upscale | 15 / 15 | 16 / 16 | 0.0000 | 0.0000 |
| Non-square upscale | 12 / 12 | 16 / 18 | 0.0007 | 0.0000 |
| Bilinear upscale | 12 / 12 | 12 / 12 | 0.0034 | 0.0060 |
| Bicubic upscale | 15 / 15 | 14 / 14 | 0.0031 | 0.0133 |
| Blur | 14 / 14 | 18 / 18 | 0.0021 | 0.0010 |
| JPEG | 13 / 13 | 17 / 17 | 0.0028 | 0.0043 |
| Noise | 9 / 9 | 13 / 13 | 0.0035 | 0.0195 |
| Drift | 13 / 13 | 18 / 18 | 0.0000 | 0.0000 |
| Warp with rotation | 3 / 3 | 13 / 15 | 0.0026 | 0.0114 |
| Smooth upscale with texture | 6 / 6 | 10 / 11 | 0.0283 | 0.0260 |
| Broken outlines | 18 / 18 | 16 / 16 | 0.0117 | 0.0117 |
| Dead pixels | 18 / 18 | 18 / 18 | 0.0189 | 0.0189 |
| Combined damage | 5 / 7 | 11 / 15 | 0.0484 | 0.0504 |
| **All 252 cases** | **171 / 173** | **210 / 219** | **0.0090** | **0.0116** |

Each damage category has 18 cases from six committed native 1× fixture generators at three seeds. Transparent fixture pixels are composited onto an opaque background before damage, including in the ground truth. Broken outlines and dead pixels are injected before upscaling and scored against the undamaged sprite, so their color error includes any visible damage that survives reconstruction. The benchmark uses Pixilate's own synthetic renderer and takes its category design from [pixel-bench](https://github.com/Retro-Diffusion/pixel-bench/blob/main/docs/DISTORTIONS.md).

The size score uses Pixilate's suggested dimensions, including weak suggestions, and the dimensions returned by the reference's full-mode `process`. Within 1 requires both axes to be within one pixel. Both engines receive the same decoded pixels. The reference reads a PNG of those pixels and Pixilate also receives the original JPEG bytes for its container detection. For the color score, both engines get the native dimensions. Pixilate uses its automatic route with trim, background removal and Clean disabled. The reference uses the CLI's `recon` command with the corresponding canvas pitch and default raw reconstruction. The JSON also records the reference's full-mode color error on the exact-size subset. Color error is an unaligned, per-image pixel mean in OKLab with a penalty of 1 for an alpha mismatch. It reflects color and pixel placement. The continuous control counts any returned dimensions as a claim, so the reference figure describes this CLI's behavior. Pixilate's one claim was 14 × 18 on the shape illustration at seed 2.

## Reproduce

Install the prototype dependencies with Node 24.22.1. Run `cargo build --release` in `rust/` at revision `ef376e57e1c272633ca2dbf5f29ec3fcf6596465` of [Pixel Art Fixer](https://github.com/Retro-Diffusion/pixel-art-fixer). The tested executable's SHA-256 was `709b65188febcd65f0f1fae3e81cf7d969fc74dd7f14b24dfb5733972bf0cea8`.

From the Pixilate repository root, with the engine source of Pixilate revision `c9cb4d1` and the benchmark script from this revision, run:

```sh
node prototype/scripts/reference-bench.mjs --reference /path/to/pixelfixer --seeds 1,2,3 --out .local/reference-results.json
```

## Drift agreement

The spectral detector estimated the right periods for one noisy sprite, but both axes fell below the coherence gate. Per-line autocorrelation and cell purity passed the drift checks. Pixilate previously discarded the drift result because the two period estimates agreed. Keeping the independently accepted result raised exact-size recovery from 171 to 172 on seeds 1–3 and from 168 to 169 on held-out seeds 101–103. The noisy sprite’s known-size error fell from 0.00390 to 0.00314. The held-out JPEG case fell from 0.000156 to 0.000122. Across both runs no case lost an exact size and the number of grid claims on continuous inputs stayed at 1 of 24. The reference remained at 210 and 215 exact sizes, respectively. Use `--seeds 101,102,103` to run the held-out split.

The rotation category had the largest exact-size gap. For example, the native 1× heuristic reported a 192×224 canvas on a warped 24×28 sprite. The non-square category also included a case where the horizontal spectral search found no qualifying period. The drift agreement change addresses the case where both detectors find the same period and only the drift checks pass.

## Strip phase recovery (D118)

**CODE-DERIVED.** When the app asks for an automatic size, a weak or absent grid, or a heuristic 1× reading, gets a second look. The detector reuses the first-difference edge profiles in 24 strips. It scans canvas-spanning counts of 8–128 cells per axis with pitch at least 3.5 source pixels. The score is the amplitude of the fundamental after compensating for a small linear shift between strips, divided by their total windowed edge mass. Competing edge phases within and across strips reduce the amplitude. The fitted phase must also sit near the boundaries of a canvas-spanning lattice. Each axis has to beat its runner-up by 0.012. The relative pitches must be within a factor of 1.45. The weaker axis must score 0.45, or 0.27 when the two axes show compatible opposite shears, the signature of a small rotation. After acceptance, the engine locks the fitted count, refines the cuts using the deskewed edge profile and fits band-local cuts with the existing drift solver.

Dense low-amplitude grain triggers a different edge profile. Along-boundary steps are averaged with their signs intact before scoring, so incoherent noise cancels. The fundamental and its finer multiples can fit the same sharp edges. The coarsest divisor wins when its score is within 0.025 of the strongest peak. Other periods still compete for the runner-up margin. The recovery is reported as a weak automatic size. At first only the suggested size used it; since D120 (below), a conversion at exactly that size also samples the recovered cells.

**OBSERVED, procedural.** Exact size counts use the same decoded inputs and targets as the full reference run at integration revision `dcfc417`. The analysis-only replay uses the fixture generation and detector call from `reference-bench.mjs`. Run that script with `--seeds 1,2,3`, `101,102,103`, or `411,412,413` to reproduce the split.

| Damage | Seeds 1–3 before → after | Seeds 101–103 before → after | Seeds 411–413 before → after |
| --- | ---: | ---: | ---: |
| clean | 18 → 18 | 18 → 18 | 18 → 18 |
| fractional | 15 → 18 | 15 → 18 | 15 → 18 |
| nonsquare | 12 → 17 | 12 → 18 | 15 → 18 |
| bilinear | 12 → 12 | 14 → 14 | 13 → 13 |
| bicubic | 15 → 15 | 13 → 13 | 13 → 13 |
| blur | 14 → 15 | 12 → 17 | 14 → 17 |
| jpeg | 13 → 15 | 15 → 17 | 14 → 15 |
| noise | 10 → 17 | 9 → 17 | 8 → 16 |
| drift | 13 → 17 | 11 → 16 | 12 → 16 |
| warp | 3 → 18 | 3 → 17 | 3 → 17 |
| mush | 6 → 6 | 7 → 7 | 6 → 6 |
| broken-outlines | 18 → 18 | 18 → 18 | 18 → 18 |
| dead-pixels | 18 → 18 | 18 → 18 | 18 → 18 |
| combined | 5 → 11 | 4 → 14 | 2 → 12 |
| Total | 172 → 215 | 169 → 222 | 169 → 215 |

**Independent check.** On seeds 701–703, which were not used during development, Pixilate found 222 of 252 exact sizes and the reference 212. Pixilate claimed a grid on 0 of 12 continuous pictures and the reference on 12 of 12.

### Converting on the recovered lattice (D120)

**OBSERVED, procedural**, seeds 1–2 and 101–102. The table covers the conversions at the native size whose pixels changed. Mean OKLab error against the undamaged sprite, Faithful:

| Damage | Changed cases | Before | After |
| --- | ---: | ---: | ---: |
| Warp with rotation | 20 | 0.0031 | 0.0004 |
| Non-square upscale | 5 | 0.0036 | 0.0000 |
| Combined damage | 12 | 0.0561 | 0.0370 |
| Noise | 9 | 0.0044 | 0.0029 |
| Blur | 4 | 0.0026 | 0.0014 |

One of two changed JPEG cases is 0.0001 worse.

### Review of D118 and D120 (D121)

**OBSERVED, procedural.** An independent review added pictures that are not pixel art: six plain shapes or a smooth scene, each clean or with grain, at 128 to 512 pixels, 300 seeds. Seeds 1–150 were used to choose the rule.

| 7,200 pictures without a grid | Before D118 | D118 | D121 |
| --- | ---: | ---: | ---: |
| Any grid claimed | 134 | 260 | 152 |
| From the strip check, seeds 1–150 | 0 | 71 | 2 |
| From the strip check, seeds 151–300 | 0 | 54 | 15 |

A further 110 textures, halftones, text, interface, brick, fabric and photo-like pictures gave the same class and size before D118 and after D121.

| Exact suggested sizes, of 252 | Before D118 | D118 | D121 |
| --- | ---: | ---: | ---: |
| Seeds 1–3 | 171 | 215 | 211 |
| Seeds 101–103 | 168 | 222 | 218 |
| Seeds 701–703 | 174 | 222 | 217 |

The 13 lost sizes are 12 non-square upscales and one combined-damage case, all on sprites with few lines. No size found before D118 was lost. At the known size, two noisy conversions are worse, by 0.0002 and 0.0012, because they now use the suggested lattice instead of the raster route.

Conversions that changed, seeds 1–3 and 101–102, Faithful, color error plus share of wrong transparency:

| Request | Changed | Better | Worse | Before | After | Largest loss |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Twice the size | 47 | 37 | 10 | 0.0314 | 0.0043 | 0.0040 |
| Three times the size | 47 | 41 | 6 | 0.0333 | 0.0013 | 0.0032 |
| Remove background | 47 | 44 | 3 | 0.3042 | 0.2727 | 0.6404 |
| Remove background, twice the size | 47 | 37 | 10 | 0.3414 | 0.2764 | 0.0128 |

The largest loss is a noisy sprite where Faithful now refuses to remove the background because the subject touches the border, as it already did with a grid set by hand.

### Reference-exact cases missed at the start of Round 2

The table includes every reference-exact case that the integration revision missed. Numbers under **Before** and **After** are Pixilate’s suggestions. **Strip evidence** records the leading strip count when it differs from a remaining miss. A below-gate or competing peak shows where this detector stopped. The remaining misses show where the current detectors leave usable evidence unconfirmed.

| Seed | Fixture | Damage | Native | Before | Failure mode | After | Strip evidence on remaining misses |
| ---: | --- | --- | ---: | ---: | --- | ---: | --- |
| 1 | blob | warp | 24 × 28 | 192 × 224 | 1× heuristic | 24 × 28 | — |
| 1 | blob | combined | 24 × 28 | 24 × 30 | weak, one axis wrong | 24 × 28 | — |
| 1 | tile | warp | 20 × 20 | 160 × 160 | 1× heuristic | 20 × 20 | — |
| 1 | tile | mush | 20 × 20 | — | none, incorrect or rejected period | — | 20 × 18, scores 0.1/0.05, margin 0 |
| 1 | 1bit | noise | 24 × 24 | — | none, drift density gate at true count | 24 × 24 | — |
| 1 | 1bit | drift | 24 × 24 | 192 × 192 | 1× heuristic | 24 × 24 | — |
| 1 | 1bit | warp | 24 × 24 | 192 × 192 | 1× heuristic | 24 × 24 | — |
| 1 | 1bit | mush | 24 × 24 | — | none, incorrect or rejected period | — | 18 × 18, scores 0.17/0.2, margin 0 |
| 1 | 1bit | combined | 24 × 24 | 23 × 25 | grid, both counts wrong | 23 × 25 | Prior grid kept |
| 1 | sparks | warp | 32 × 32 | 256 × 256 | 1× heuristic | 32 × 32 | — |
| 1 | ui | fractional | 29 × 21 | — | none, no qualifying x period | 29 × 21 | — |
| 1 | ui | blur | 29 × 21 | 232 × 168 | 1× heuristic | 232 × 168 | 29 × 21, scores 0.63/0.68, margin 0.01 |
| 1 | ui | jpeg | 29 × 21 | 232 × 168 | 1× heuristic | 29 × 21 | — |
| 1 | ui | drift | 29 × 21 | 232 × 168 | 1× heuristic | 29 × 21 | — |
| 2 | blob | warp | 24 × 28 | 192 × 224 | 1× heuristic | 24 × 28 | — |
| 2 | blob | combined | 24 × 28 | — | none, incorrect or rejected period | — | 24 × 28, scores 0.27/0.33, margin 0.09 |
| 2 | tile | warp | 20 × 20 | 160 × 160 | 1× heuristic | 20 × 20 | — |
| 2 | tile | mush | 20 × 20 | — | none, incorrect or rejected period | — | 10 × 8, scores 0.14/0.08, margin 0.01 |
| 2 | tile | combined | 20 × 20 | 10 × 20 | grid, one-axis octave | 10 × 20 | Prior grid kept |
| 2 | 1bit | nonsquare | 24 × 24 | 18 × 24 | weak, one axis wrong | 24 × 24 | — |
| 2 | 1bit | bilinear | 24 × 24 | 3 × 4 | weak, octave error | 3 × 4 | 8 × 8, scores 0.26/0.22, margin 0 |
| 2 | 1bit | warp | 24 × 24 | 192 × 192 | 1× heuristic | 24 × 24 | — |
| 2 | 1bit | mush | 24 × 24 | — | none, incorrect or rejected period | — | 17 × 24, scores 0.19/0.14, margin 0.01 |
| 2 | 1bit | combined | 24 × 24 | — | none, incorrect or rejected period | 24 × 24 | — |
| 2 | sparks | nonsquare | 32 × 32 | 25 × 32 | weak, one axis wrong | 32 × 32 | — |
| 2 | sparks | jpeg | 32 × 32 | — | none, incorrect or rejected period | — | 32 × 32, scores 0.33/0.36, margin 0.01 |
| 2 | sparks | noise | 32 × 32 | — | none, incorrect or rejected period | — | 32 × 9, scores 0.95/0.86, margin 0.02 |
| 2 | sparks | drift | 32 × 32 | 256 × 256 | 1× heuristic | 32 × 32 | — |
| 2 | sparks | warp | 32 × 32 | 256 × 256 | 1× heuristic | 32 × 32 | — |
| 2 | ui | nonsquare | 29 × 21 | — | none, no qualifying x period | 29 × 21 | — |
| 2 | ui | blur | 29 × 21 | 232 × 168 | 1× heuristic | 232 × 168 | 29 × 21, scores 0.62/0.7, margin 0.01 |
| 2 | ui | jpeg | 29 × 21 | — | none, no qualifying x period | — | 28 × 21, scores 0.68/0.58, margin 0 |
| 2 | ui | drift | 29 × 21 | 232 × 168 | 1× heuristic | 232 × 168 | 29 × 21, scores 0.77/0.86, margin 0.01 |
| 2 | ui | combined | 29 × 21 | — | none, incorrect or rejected period | 29 × 21 | — |
| 3 | blob | bilinear | 24 × 28 | — | none, incorrect or rejected period | — | 9 × 14, scores 0.13/0.15, margin 0.01 |
| 3 | tile | warp | 20 × 20 | 160 × 160 | 1× heuristic | 20 × 20 | — |
| 3 | tile | mush | 20 × 20 | — | none, incorrect or rejected period | — | 10 × 18, scores 0.08/0.05, margin 0.01 |
| 3 | tile | combined | 20 × 20 | 18 × 20 | weak, one axis wrong | 20 × 20 | — |
| 3 | 1bit | bilinear | 24 × 24 | — | none, incorrect or rejected period | — | 8 × 8, scores 0.19/0.26, margin 0.02 |
| 3 | 1bit | noise | 24 × 24 | — | none, drift density gate at true count | 24 × 24 | — |
| 3 | 1bit | warp | 24 × 24 | 192 × 192 | 1× heuristic | 24 × 24 | — |
| 3 | 1bit | mush | 24 × 24 | — | none, incorrect or rejected period | — | 19 × 16, scores 0.15/0.13, margin 0 |
| 3 | 1bit | combined | 24 × 24 | — | none, incorrect or rejected period | 24 × 24 | — |
| 3 | sparks | nonsquare | 32 × 32 | 24 × 32 | weak, one axis wrong | 32 × 32 | — |
| 3 | sparks | bilinear | 32 × 32 | — | none, incorrect or rejected period | 9 × 8 | 9 × 8, scores 0.46/0.5, margin 0.02 |
| 3 | sparks | blur | 32 × 32 | 256 × 256 | 1× heuristic | 32 × 32 | — |
| 3 | sparks | jpeg | 32 × 32 | — | none, incorrect or rejected period | — | 32 × 8, scores 0.46/0.42, margin 0.06 |
| 3 | ui | blur | 29 × 21 | 232 × 168 | 1× heuristic | 232 × 168 | 8 × 21, scores 0.65/0.72, margin 0 |
| 3 | ui | drift | 29 × 21 | 232 × 168 | 1× heuristic | 29 × 21 | — |
| 101 | blob | warp | 24 × 28 | 192 × 224 | 1× heuristic | 24 × 28 | — |
| 101 | tile | warp | 20 × 20 | 160 × 160 | 1× heuristic | 20 × 20 | — |
| 101 | tile | mush | 20 × 20 | 10 × 10 | weak, octave error | 10 × 10 | 20 × 18, scores 0.14/0.07, margin 0 |
| 101 | tile | combined | 20 × 20 | 20 × 22 | weak, one axis wrong | 20 × 20 | — |
| 101 | 1bit | bilinear | 24 × 24 | 3 × 3 | grid, octave error | 3 × 3 | Prior grid kept |
| 101 | 1bit | noise | 24 × 24 | — | none, drift density gate at true count | 24 × 24 | — |
| 101 | 1bit | drift | 24 × 24 | 192 × 192 | 1× heuristic | 24 × 24 | — |
| 101 | 1bit | warp | 24 × 24 | 192 × 192 | 1× heuristic | 24 × 24 | — |
| 101 | 1bit | mush | 24 × 24 | — | none, incorrect or rejected period | — | 18 × 17, scores 0.17/0.16, margin 0 |
| 101 | sparks | nonsquare | 32 × 32 | 32 × 42 | weak, one axis wrong | 32 × 32 | — |
| 101 | sparks | bicubic | 32 × 32 | 32 × 5 | grid, one axis wrong | 32 × 5 | Prior grid kept |
| 101 | sparks | blur | 32 × 32 | 256 × 256 | 1× heuristic | 32 × 32 | — |
| 101 | sparks | drift | 32 × 32 | 256 × 256 | 1× heuristic | 32 × 32 | — |
| 101 | sparks | warp | 32 × 32 | 256 × 256 | 1× heuristic | 32 × 32 | — |
| 101 | ui | nonsquare | 29 × 21 | 66 × 63 | weak, both counts wrong | 29 × 21 | — |
| 101 | ui | blur | 29 × 21 | 232 × 168 | 1× heuristic | 29 × 21 | — |
| 101 | ui | drift | 29 × 21 | 232 × 168 | 1× heuristic | 29 × 21 | — |
| 101 | ui | mush | 29 × 21 | — | none, incorrect or rejected period | — | 8 × 14, scores 0.14/0.14, margin 0.01 |
| 102 | blob | warp | 24 × 28 | 192 × 224 | 1× heuristic | 24 × 28 | — |
| 102 | blob | combined | 24 × 28 | 22 × 28 | weak, one axis wrong | 24 × 28 | — |
| 102 | tile | warp | 20 × 20 | 160 × 160 | 1× heuristic | 20 × 20 | — |
| 102 | tile | combined | 20 × 20 | 20 × 22 | weak, one axis wrong | 20 × 20 | — |
| 102 | 1bit | bilinear | 24 × 24 | — | none, incorrect or rejected period | — | 8 × 9, scores 0.32/0.2, margin 0.02 |
| 102 | 1bit | noise | 24 × 24 | — | none, drift density gate at true count | 24 × 24 | — |
| 102 | 1bit | warp | 24 × 24 | 192 × 192 | 1× heuristic | 24 × 24 | — |
| 102 | 1bit | mush | 24 × 24 | — | none, incorrect or rejected period | — | 16 × 19, scores 0.17/0.16, margin 0.01 |
| 102 | 1bit | combined | 24 × 24 | — | none, incorrect or rejected period | 24 × 24 | — |
| 102 | sparks | nonsquare | 32 × 32 | 32 × 41 | weak, one axis wrong | 32 × 32 | — |
| 102 | sparks | blur | 32 × 32 | 256 × 256 | 1× heuristic | 32 × 32 | — |
| 102 | sparks | noise | 32 × 32 | — | none, drift density gate at true count | 32 × 32 | — |
| 102 | sparks | warp | 32 × 32 | 256 × 256 | 1× heuristic | 32 × 32 | — |
| 102 | ui | fractional | 29 × 21 | — | none, incorrect or rejected period | 29 × 21 | — |
| 102 | ui | nonsquare | 29 × 21 | — | none, no qualifying x period | 29 × 21 | — |
| 102 | ui | bicubic | 29 × 21 | — | none, no qualifying x period | — | 8 × 14, scores 0.44/0.43, margin 0.02 |
| 102 | ui | blur | 29 × 21 | 232 × 168 | 1× heuristic | 29 × 21 | — |
| 102 | ui | mush | 29 × 21 | — | none, incorrect or rejected period | — | 8 × 14, scores 0.13/0.15, margin 0.01 |
| 103 | blob | warp | 24 × 28 | 192 × 224 | 1× heuristic | 24 × 28 | — |
| 103 | tile | warp | 20 × 20 | 160 × 160 | 1× heuristic | 20 × 20 | — |
| 103 | tile | mush | 20 × 20 | — | none, incorrect or rejected period | — | 20 × 20, scores 0.14/0.08, margin 0.01 |
| 103 | tile | combined | 20 × 20 | — | none, incorrect or rejected period | 20 × 20 | — |
| 103 | 1bit | nonsquare | 24 × 24 | 18 × 24 | weak, one axis wrong | 24 × 24 | — |
| 103 | 1bit | bilinear | 24 × 24 | 3 × 6 | weak, octave error | 3 × 6 | 8 × 8, scores 0.25/0.19, margin 0 |
| 103 | 1bit | noise | 24 × 24 | — | none, drift density gate at true count | 24 × 24 | — |
| 103 | 1bit | drift | 24 × 24 | 192 × 192 | 1× heuristic | 24 × 24 | — |
| 103 | 1bit | warp | 24 × 24 | 192 × 192 | 1× heuristic | 24 × 24 | — |
| 103 | 1bit | mush | 24 × 24 | — | none, incorrect or rejected period | — | 17 × 18, scores 0.19/0.17, margin 0.01 |
| 103 | 1bit | combined | 24 × 24 | — | none, incorrect or rejected period | — | 25 × 24, scores 0.36/0.45, margin 0 |
| 103 | sparks | bicubic | 32 × 32 | — | none, incorrect or rejected period | — | 8 × 8, scores 0.41/0.52, margin 0.04 |
| 103 | sparks | blur | 32 × 32 | 256 × 256 | 1× heuristic | 32 × 32 | — |
| 103 | sparks | jpeg | 32 × 32 | — | none, incorrect or rejected period | — | 32 × 8, scores 0.38/0.34, margin 0.06 |
| 103 | sparks | drift | 32 × 32 | 256 × 256 | 1× heuristic | 256 × 256 | 34 × 32, scores 0.84/0.99, margin 0.01 |
| 103 | ui | blur | 29 × 21 | 232 × 168 | 1× heuristic | 232 × 168 | 29 × 21, scores 0.63/0.68, margin 0.01 |
| 103 | ui | drift | 29 × 21 | 232 × 168 | 1× heuristic | 232 × 168 | 29 × 21, scores 0.71/0.73, margin 0 |

For seeds 1–3 and 101–103, the strip pass recovered 43 and 53 exact sizes, respectively, with zero losses of previously exact sizes. The reference still recovered 21 and 18 cases Pixilate missed. The fresh split also had zero losses. The continuous controls held at 1 claim in 24 on the first two splits and 0 in 12 on the fresh split. On the continuous controls the highest weaker-axis strip scores were 0.25, 0.19 and 0.18, respectively. Strong but weakly separated peaks, such as the last two UI rows, show the cost of the runner-up gate. The remaining textured smooth upscales tend to lack a strong fundamental on the first-difference profile. Several already classified grids miss by a cell and bypass this recovery pass.

**Rejected variants.** The initial unguarded strip pass recovered 211 exact sizes on each of the first two splits but changed 4 of 64 tuning-image suggestions, including a previously correct real-image count (**OBSERVED, local-only, not rights-cleared**). The guarded pass with the unfiltered profile reached 207 and 214 exact sizes. Pooling signed steps alone also reached 207 and 214. With noise suppressed, finer harmonics could tie the fundamental at maximum score. Collapsing those near ties into the coarsest supported divisor, then locking the accepted count, yielded the results above.

**OBSERVED, local-only, not rights-cleared.** All 24 `live`, 40 `live2`, and 32 validation `live3` images kept their integration-revision grid classes and suggestions. The earlier 48/61 rater-agreed result and the reference’s 32/61 still apply. On one 1254 × 1254 weak-grid image, median elapsed analysis was 1,394 ms before and 1,306 ms after. The measurement used nine alternating runs per version following three warm-up pairs on the same decoded image.

**VERIFIED.** Against the integration revision, all 101 committed and 86 local showcase fixture outputs were byte-identical at their requested sizes, with zero D40 losses. The committed ratchet passed. The local showcase ratchet reported the same existing `bicubic-x8.f1T1` shortfall on both revisions (0.57633 against a 0.5965 limit). The baseline files were left intact.

## Final check on fresh seeds (engine 0.18.1)

**OBSERVED, procedural**, seeds 8101–8103, used for the first time, 252 pixel-art cases and 12 continuous pictures, through [reference-bench.mjs](../../prototype/scripts/reference-bench.mjs):

| | Pixilate | Reference |
| --- | ---: | ---: |
| Exact automatic size | 208 | 215 |
| Size within one cell | 212 | 228 |
| Mean color error at the known size | 0.0080 | 0.0119 |
| Grids claimed on continuous pictures | 2 of 12 | 12 of 12 |

The tools are about even on size. Most of the difference is one category, pictures smeared until the blocks have no edges left (5 against 12 of 18). There Pixilate reports no grid on 12 of 18 and offers a starting size, while the reference always names one. Pixilate leads on noise, warping and combined damage, and its colors are closer at the known size. Recovering sizes from smeared pictures is open.

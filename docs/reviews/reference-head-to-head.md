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

From the Pixilate repository root, with Pixilate engine revision `c9cb4d1` and the benchmark script present, run:

```sh
node prototype/scripts/reference-bench.mjs --reference /path/to/pixelfixer --seeds 1,2,3 --out .local/reference-results.json
```

## Drift agreement

The spectral detector estimated the right periods for one noisy sprite, but both axes fell below the coherence gate. Per-line autocorrelation and cell purity passed the drift checks. Pixilate previously discarded the drift result because the two period estimates agreed. Keeping the independently accepted result raised exact-size recovery from 171 to 172 on seeds 1–3 and from 168 to 169 on held-out seeds 101–103. The noisy sprite’s known-size error fell from 0.00390 to 0.00314. The held-out JPEG case fell from 0.000156 to 0.000122. Across both runs no case lost an exact size and the number of grid claims on continuous inputs stayed at 1 of 24. The reference remained at 210 and 215 exact sizes, respectively. Use `--seeds 101,102,103` to run the held-out split.

The rotation category had the largest exact-size gap. For example, the native 1× heuristic reported a 192×224 canvas on a warped 24×28 sprite. The non-square category also included a case where the horizontal spectral search found no qualifying period. The drift agreement change addresses the case where both detectors find the same period and only the drift checks pass.

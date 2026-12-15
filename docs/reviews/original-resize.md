# Original at the chosen size

December 13, 2026 · Engine 0.14.13 · Node 24.22.1 · [D78](../planning/prototype-algorithm-design.md#deviations)

> **Superseded on December 15, 2026 ([D111](../planning/prototype-algorithm-design.md#deviations), `OWN-011`).** The style is now called **Bilinear**, sits last in the picker and reduces with the antialiased bilinear filter, so its name says what it does. Option (b) below was chosen after all, without moving anything to the size picker. The measurements stay valid for the area average used from engine 0.14.13 to 0.15.8. The engine row of `resize-study.mjs` now measures the bilinear filter.

## Decision

**INFERRED.** Keep the name **Original** and make it follow the chosen size and fit. It is the first style, so it should mean "your picture without a pixel-art look". Photo editors and filter strips use the same convention: the first choice applies no effect but keeps your crop. Without a size, the target is the source size, so Original stays the unchanged decoded image and can still be saved. **Before** still shows the true source at any size.

**OBSERVED.** The resize uses **area averaging when reducing** and **bilinear interpolation when enlarging**. Colour is weighted by alpha (premultiplied) and averaged in sRGB. Among the methods measured, it changed reductions least. When enlarging, it is the sharpest smooth method that adds no ringing or halos. Catmull-Rom and Lanczos3 measured about 6–7 % lower enlargement error, but overshoot by up to 20 and 33 levels out of 255 at hard edges. A reference style should not add halos that the source lacks.

## Product options

| Option | Effect for a casual user | Verdict |
| --- | --- | --- |
| (a) Keep **Original** and resize to the size with fit | The first thumbnail is the picture without a pixel-art look, at the size every other style uses. A size equal to the source gives the unchanged source. | **Chosen** |
| (b) Rename it (Resize, Standard, Plain) and move "use the source size" to the size picker | Ten locale labels change and a stable name is lost. "Smooth resize" would collide with **Smooth**. The size picker would gain a choice that only one style uses. | Rejected |
| (c) Keep Original at the source size and add a sixth style | The reported problem remains: the first style still ignores the size. A sixth style would break the 1–5 keys. | Rejected |

**CODE-DERIVED.** What composes with this choice:

- **No size.** The editor still shows only Original plus **Choose a size**, and Original saves at the source size. The open-time cache in [jobs.ts](../../app/src/lib/jobs.ts) is still independent of the 1024 px target limit. With a size, the worker returns Original with the other styles from `editorCandidates`.
- **Keys and the star.** The order stays Original, Nearest, Faithful, Clean, Smooth, on keys 1–5. The star is unchanged: Original is recommended only when the size equals the source and nothing else is requested (rule `identity`).
- **Colour limit.** Original returns ordinary RGBA through `resized` in [pipeline.ts](../../prototype/src/lib/core/pipeline.ts), so a colour limit can be applied to that image afterwards like any other style. This change does not apply one.
- **Grid and tools.** Original ignores the manual grid, background removal and subject crop, like Nearest. Partial alpha and soft edges remain because it is a reference, not pixel art.

## What common tools do

All entries were checked on December 13, 2026.

| Tool | Default or relevant behaviour | Evidence |
| --- | --- | --- |
| Pillow 13 | `resize` defaults to BICUBIC (since 7.0.0) and `thumbnail` to BICUBIC. BILINEAR, BICUBIC and LANCZOS have been antialiased convolutions since 2.7.0. RGBA is premultiplied for every filter except NEAREST. | **VERIFIED** [Image docs](https://pillow.readthedocs.io/en/stable/reference/Image.html), [2.7.0 notes](https://github.com/python-pillow/Pillow/blob/main/docs/releasenotes/2.7.0.rst), [filter table](https://pillow.readthedocs.io/en/stable/handbook/concepts.html). The premultiplication is **CODE-DERIVED** from `src/PIL/Image.py` on `main`. |
| libvips 8.19 | `vips_resize` reduces with lanczos3 in sRGB by default. Linear light is optional. Resize does not premultiply alpha. | **VERIFIED** [resize](https://www.libvips.org/API/current/method.Image.resize.html), [thumbnail](https://www.libvips.org/API/current/ctor.Image.thumbnail.html) |
| ImageMagick | Mitchell for enlargement and for shrinking images with transparency or a palette. Lanczos otherwise. More lobes mean more ringing. | **VERIFIED** [Usage: filters](https://usage.imagemagick.org/filter/) |
| GIMP | Interpolation is None, Linear, Cubic, NoHalo or LoHalo. gimprc defaults to cubic, and the docs recommend LoHalo for reductions. | **VERIFIED** [transform tools](https://docs.gimp.org/2.10/en/gimp-tools-transform.html), [gimprc](https://www.gimp.org/man/gimprc.html) |
| Photoshop | Offers Bicubic Smoother (enlargement), Bicubic Sharper (reduction), Bicubic, Bilinear and Nearest. | **UNKNOWN.** Adobe help returned HTTP 403. Search snippets only. |
| HTML canvas | `imageSmoothingQuality` defaults to "low". The spec does not mandate an algorithm. In Chromium, low is bilinear without mipmaps, medium adds mipmaps, and high is Catmull-Rom (Mitchell when enlarging). | **VERIFIED** [WHATWG spec](https://html.spec.whatwg.org/multipage/canvas.html#imagesmoothingquality). The Chromium mapping is **CODE-DERIVED** from `cc/paint/paint_flags.cc` and Blink `canvas_rendering_context_2d_state.cc` on `main`. Which branch `drawImage` takes is **UNKNOWN**. Firefox is **UNKNOWN**. |
| Aseprite | Sprite Size offers nearest (default), bilinear and RotSprite. Its bilinear maps corner to corner, interpolates straight (not premultiplied) alpha and does not prefilter reductions. | **VERIFIED** [SpriteSize API](https://aseprite.org/api/command/SpriteSize). The conventions are **CODE-DERIVED** from reading [resize_image.cpp](https://github.com/aseprite/aseprite/blob/main/src/doc/algorithm/resize_image.cpp). No code was copied. |
| OpenCV | INTER_AREA is "a preferred method for image decimation, as it gives moire'-free results". When enlarging it is "similar to the INTER_NEAREST method". | **VERIFIED** [imgproc.hpp, 4.x](https://github.com/opencv/opencv/blob/4.x/modules/imgproc/include/opencv2/imgproc.hpp) |

**Background.**

- Mitchell and Netravali (1988, [DOI 10.1145/378456.378514](https://doi.org/10.1145/378456.378514)) frame cubic filters as a trade-off between ringing, blur and anisotropy. They recommend B = C = 1/3 and identify (0, 1/2) as Catmull-Rom. **VERIFIED.**
- Keys (1981, [DOI 10.1109/TASSP.1981.1163711](https://doi.org/10.1109/TASSP.1981.1163711)) derives a = −1/2. **VERIFIED.**
- Turkowski, "Filters for common resampling tasks" (*Graphics Gems*, 1990, [DOI 10.1016/b978-0-08-050753-8.50042-5](https://doi.org/10.1016/b978-0-08-050753-8.50042-5)). **VERIFIED** as a bibliographic record only.
- Premultiplication is required because filtering straight alpha bleeds the colour of transparent pixels into edges. See [Hargreaves, 2009](https://www.shawnhargreaves.com/blog/premultiplied-alpha.html) and [NVIDIA](https://developer.nvidia.com/content/alpha-blending-pre-or-not-pre). **VERIFIED.**
- Eric Brasseur's [gamma page](http://www.ericbrasseur.org/gamma.html) argues for scaling in linear light. **UNKNOWN**: the primary page could not be read. A [secondary report](https://bugs.kde.org/show_bug.cgi?id=228934) quotes it.

## Measurements

**OBSERVED.** Run [resize-study.mjs](../../prototype/scripts/resize-study.mjs) with Node 24.22.1 on December 13, 2026. Each method is an independent floating-point implementation, except the last row, which is the engine helper. Inputs:

- six synthetic scenes at 768 px: lettering, thin lines, colour ramp, soft blobs, a transparent sprite and a tilted checkerboard
- the four bundled samples
- 30 local gallery images and 18 local showcase sheets. Their numbers are **OBSERVED, local-only, not rights-cleared**.

Reductions are 1.5–16×. Enlargements are 1.5–16× for the synthetic scenes and 2–16× for the real images.

Metrics:

- **ΔE**: mean OKLab distance ×100 between the 8-bit results, composited over black and over white. Lower is better.
- **Down** and **up**: error against a box-integrated render of the same scene at the output size, in linear light. This is a sensor model: it favours area averaging and linear light, and the text below allows for that.
- **Ref**: reductions of real images against a float Lanczos3 in linear light, the libvips-style high-quality choice. It favours Lanczos.
- **Round trip**: reduce, then enlarge back with the same method. This is the owner's "changes least when scaling down and up".
- **Up real**: enlarging a linear area reduction back to the source.
- **Alias**: output standard deviation (0–255) where the ideal output is flat: a zone plate beyond the output Nyquist, and a 1 px checkerboard at non-integer factors.
- **Ring**: worst overshoot (0–255) beyond a 64/192 step.
- **Fringe**: alpha-weighted ΔE of a red disk on transparency.

| Method | Down | Up | Ref | Round trip | Up real | Alias zone | Alias checker | Ring up | Ring down | Fringe |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Nearest | 2.53 | 1.70 | 7.90 | 8.22 | 6.34 | 90.1 | 102.0 | 0 | 0 | 0.07 |
| Bilinear, no prefilter (pixel centres) | 1.36 | 2.20 | 4.77 | 6.09 | 6.79 | 45.1 | 29.7 | 0 | 0 | 0.07 |
| Bilinear, corner-aligned, straight alpha | 1.67 | 2.40 | 5.75 | 5.80 | 7.02 | 63.6 | 43.8 | 0 | 0 | 0.16 |
| Bilinear, support scaled (Pillow-like) | 1.02 | 2.20 | 2.74 | 6.96 | 6.79 | 4.2 | 0.43 | 0 | 0 | 0.07 |
| Area both ways (pixel mixing when enlarging) | 0.61 | 1.69 | 2.52 | 5.96 | 6.27 | 15.5 | 4.6 | 0 | 0 | 0.07 |
| **Area down + bilinear up** | **0.61** | **2.20** | **2.52** | **6.45** | **6.79** | **15.5** | **4.6** | **0** | **0** | **0.07** |
| Catmull-Rom, scaled | 0.99 | 2.07 | 2.11 | 6.07 | 6.32 | 6.2 | 0.24 | 19.9 | 13.0 | 0.07 |
| Mitchell, scaled | 1.03 | 2.20 | 2.55 | 6.73 | 6.70 | 4.1 | 0.14 | 9.3 | 5.3 | 0.07 |
| Lanczos3, scaled | 1.16 | 2.17 | 1.80 | 5.98 | 6.30 | 5.9 | 0.05 | 32.8 | 22.8 | 0.07 |
| Area/bilinear, straight alpha | 0.69 | 2.15 | 3.06 | 6.00 | 6.58 | 15.5 | 4.6 | 0 | 0 | 0.43 |
| Area/bilinear, linear light | 0.09 | 2.35 | 1.74 | 7.04 | 7.04 | 14.2 | 3.0 | 0 | 0 | 0.07 |
| Area in linear light down + bilinear sRGB up | 0.09 | 2.20 | 1.74 | 6.79 | 6.79 | 14.2 | 3.0 | 0 | 0 | 0.07 |
| Lanczos3, linear light | 0.84 | 2.42 | 0.00 | 6.75 | 6.58 | 6.2 | 0.03 | 79.7 | 69.5 | 0.07 |
| Area down + Catmull-Rom up | 0.61 | 2.07 | 2.52 | 5.97 | 6.32 | 15.5 | 4.6 | 19.9 | 0 | 0.07 |
| Engine `resizeImage` (integer) | 0.61 | 2.20 | 2.52 | 6.45 | 6.79 | 15.5 | 4.8 | 0 | 0 | 0.07 |

The engine row matches the float area/bilinear row to the reported precision. The alias-checker difference comes from 8-bit output rounding. Per-factor and per-family tables are written to `.local/resize-sheets/results.md`. That file is gitignored, and the script reproduces it.

**What the numbers show.** These are **OBSERVED** on this set, not a general ranking.

- **Reductions.** From 2× upwards, area averaging has the lowest sRGB error (tied with unfiltered bilinear at 2×) against the box-integrated truth (0.19 at 2×, 1.01 at 16×). Lanczos3 is 0.45 and 2.06. At 1.5× it is 0.21, against 0.20 for unfiltered bilinear. Area also has zero ringing. Its weakness is aliasing on extreme fine periodic patterns: 15.5 on the zone plate, against 4–6 for the scaled cubic kernels and 45–90 for unfiltered bilinear and nearest. On the contact sheet this shows as faint rings along the axes of the zone plate.
- **Enlargements.** Pixel mixing scores best (1.69, 6.27) because the content is mostly hard-edged. At whole-number factors it equals nearest neighbour, which would duplicate **Nearest** and is not a smooth resize. Among smooth methods, Catmull-Rom beats bilinear by 0.13 ΔE (synthetic) and 0.47 (real), and Lanczos3 by 0.03 and 0.49. Both ring: Catmull-Rom overshoots by up to 19.9 levels and Lanczos3 by 32.8. Mitchell is no more accurate than bilinear here (2.20 and 6.70 against 2.20 and 6.79) and still rings by 9.3.
- **Linear light.** It wins against the box-integrated truth (0.09) because that truth is defined in linear light. It keeps the brightness of a fine black-and-white pattern (188 instead of 128). It lost the round trip (6.79 hybrid, 7.04 fully linear, against 6.45) and thins dark strokes on light backgrounds. Browsers, Pillow and libvips average in sRGB by default.
- **Alpha.** Straight alpha fringes edges six times more (0.43 against 0.07), and the transparent sprite's edges darken visibly. Premultiplied weighting removes it.

**Speed.** **OBSERVED** on a busy machine with Node 24.22.1: 2048² → 64² took 46.6 ms and 64² → 1024² took 63.4 ms in the engine helper. The unit test allows up to 1.5 s.

**Viewed.** Nearest-enlarged contact sheets of every method were inspected in `.local/resize-sheets/`, which is gitignored: lettering, lines, sprite, zone plate, checkerboard, a bundled sample, a gallery image and a 24 → 192 px sprite enlargement. In the sprite enlargement, Catmull-Rom and Lanczos3 show darker red bands beside the yellow stripe, and Lanczos3 adds a second faint ripple. Area/bilinear shows neither. The linear-light variants make these bands stronger and thin the dark lettering slightly.

**Style comparison.** **OBSERVED.** On the committed procedural sets, [style-comparison.mjs](../../prototype/scripts/style-comparison.mjs) now scores Original at the known native size. It reproduces exact integer blocks (100.0 % / 0.000). On the other sets it has lower error than Nearest and higher error than Faithful, Clean and Smooth: for example, fractional nearest 36.5 % / 0.061 against Nearest 70.6 % / 0.086. As intended, it is a reference, not pixel art.

## Engine

**CODE-DERIVED.** [resize.ts](../../prototype/src/lib/core/resize.ts) handles each axis independently:

- **Reducing.** Output `i` covers `[i·L, (i+1)·L)` and source `j` covers `[j·n, (j+1)·n)`, both in units of 1/n pixel. The overlap is an integer weight.
- **Enlarging.** The centre is `(2i+1)·L − n` in units of 1/(2n). It is split into two integer weights and clamped at the edges.
- **Equal size.** The axis is copied.

Sums of `w·a·rgb` and `w·a` are exact integers below 2^53. The worst case is 65025 × 16.7 MP × 2048. Colour is `round(Σw·a·c / Σw·a)` and alpha is `round(Σw·a / Σw)`, both half-even. The output is identical on every platform and stays within the range of its inputs. RGB is 0 wherever alpha rounds to 0.

`originalStyle(img, { targetW, targetH, fit })` fits, crops for cover, resizes and centres the result on a transparent canvas, like Nearest (report `path: 'resize'`). Without a target, or at the source size with no crop, it returns the unchanged source (`path: 'noop'`). `convert`, `convertCandidates` and every other style are unchanged. Both ratchets passed without a baseline rewrite.

## Risks and open questions

- **INFERRED.** Some users may expect a crisper enlargement than bilinear. Bilinear softens 8–16× enlargements noticeably, and Catmull-Rom would be sharper at the cost of halos. Nearest remains the crisp choice.
- **OBSERVED.** Area averaging leaves faint moiré on extreme periodic patterns, such as screen-door textures reduced at non-integer factors. A scaled triangle or Mitchell kernel aliases less but blurs more (round trip 6.96 and 6.73).
- **OBSERVED.** sRGB averaging darkens fine light/dark patterns (a 1 px checkerboard gives 128, not 188).
- **UNKNOWN.** Whether users read "Original" at a new size as "unchanged". The Notes text now says it is smoothly resized and not pixel art, but it has not been user-tested.
- The parallel colour-limit work will change Original's description and colour behaviour. Merge that text with this one.

## Reproduce

From `prototype/`, using at most 8 processes:

```sh
for k in 0 1 2 3 4 5; do node scripts/resize-study.mjs --shard=$k/6 & done; wait
node scripts/resize-study.mjs --merge=6 --sheets
```

Set `PIXILATE_LOCAL` to a `.local` folder holding `style-study/` and `fixtures/showcase/` to include local images. Without it, the study uses the bundled samples and synthetic scenes only. `--quick` runs a short smoke version.

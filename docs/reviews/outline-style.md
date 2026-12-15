# Outline style

December 15, 2026 · Engine 0.16.0 code with the Outline route · Node 25.0.0 · [Decision D115](../planning/prototype-algorithm-design.md#deviations)

## Result

Outline replaces Adaptive as the fourth editor style. It draws dark and light lines first, as connected one-pixel lines, and then fills the areas between them.

- **What it does better (OBSERVED).** On drawn test pictures it keeps 99.3% of the outlines, like Smooth (99.6%), with 78% fewer doubled spots and 81% fewer broken pieces. On opaque AI pictures it leaves 13–22% fewer noise pixels than Smooth. It looks different from Smooth, which Adaptive did not.
- **What it does worse.** It keeps slightly fewer small features than Smooth and Adaptive, most visibly on busy opaque pictures (98.3% against 99.7% on the larger tuning batch). Adaptive left fewer noise pixels than Outline on every gallery set. Full numbers, with every loss, are [below](#galleries).
- **What did not change.** The other five styles and the recommendation. Outline is an editor option and is never recommended automatically.

It was chosen as a replacement and not as a seventh style because the picker, the keys 1 to 6 and the two rows of three are built for six, and Adaptive was the one style with no visible job: it differed from Smooth on a median of 5% of pixels (D113).

## How it works

See the [algorithm reference](../algorithm-reference.md#6-outline). The method is our own. Its parts are standard image processing: a morphological closing, a two-level threshold, topology-preserving thinning and an edge-preserving filter.

## Comparison with a hosted tool

**OBSERVED, black box, December 15, 2026.** Retro Diffusion's hosted image-to-pixel-art page was run through its normal interface on its own samples, this repository's samples and line art drawn for this test, at 48, 64, 96 and 128 px. Its code was not read. 77 outputs were compared side by side with our styles.

| It does better | It does worse |
| --- | --- |
| Calmer scenery. Clouds, water and trees on `lake-day` have softer, larger patches. | In Illustration mode, outlines are blended and blotchy, and the picture keeps many more colors. |
| Photo mode gives solid outlines where the source line is thick. | Photo mode breaks thin outlines, such as the fish at 64 px. |
| It keeps off-white colors that our palette step turns into white (`stacked`). | Small lettering and eyes are less readable. |

The test pictures have a known drawing, so lines can be checked exactly. Per picture, 12 pictures at 64 px:

| Output | Line kept, % | Doubled spots | Extra pieces | Orphan pixels | Colors |
| --- | ---: | ---: | ---: | ---: | ---: |
| Hosted, Illustration | 95.7 | 36.9 | 17.0 | 106.9 | 32.7 |
| Hosted, Photo | 97.0 | 8.9 | 9.4 | 81.4 | 25.4 |
| Nearest | 94.9 | 21.8 | 14.0 | 42.3 | 59.8 |
| Clean | 93.8 | 13.7 | 7.3 | 33.9 | 15.8 |
| Smooth | 99.5 | 9.9 | 4.9 | 5.5 | 8.9 |
| **Outline** | **99.5** | **2.5** | **1.0** | **3.3** | **8.2** |

A hosted output exists for most, not all, of these pictures, so its two rows average fewer of them. This test favors a style made for lines. It says nothing about photos or scenery.

## Line test, all sizes

**OBSERVED.** The same 12 pictures at 48, 64 and 96 px, per picture:

| Style | Line kept, % | False line | Doubled spots | Extra pieces | Orphans | Colors |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Nearest | 95.4 | 70.1 | 49.4 | 12.1 | 290.6 | 84.6 |
| Clean | 94.6 | 4.6 | 29.1 | 7.3 | 38.4 | 15.0 |
| Smooth | 99.6 | 1.0 | 25.6 | 5.2 | 5.6 | 8.7 |
| Adaptive (removed) | 99.6 | – | 25.7 | 5.2 | 4.9 | 8.3 |
| **Outline** | 99.3 | 0.9 | **5.6** | **1.0** | **2.7** | 7.9 |

## Galleries

Every picture at 48, 64 and 96 px on its longest side. *Features* is the share of small features of the source that survive, *isolated* the same for features alone on their surround, *outline* the share of the outermost dark source pixels covered by a dark output pixel, *halo* the number of blended edge pixels.

**OBSERVED, local-only, not rights-cleared**, except the first two sets, which are committed or openly licensed samples and the drawn test pictures.

| Set | Style | Features, % | Isolated, % | Edge match | Noise | Orphans | Colors | Outline | Halo |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Public cutouts (39) | Smooth | 99.9 | 100.0 | .714 | 13.8 | 42.5 | 18.7 | .627 | .18 |
| | Adaptive | 99.9 | 100.0 | .720 | 8.6 | 22.4 | 11.0 | .631 | .21 |
| | **Outline** | 99.3 | 99.6 | .674 | 11.3 | 38.3 | 17.9 | .583 | .49 |
| Public opaque (39) | Smooth | 99.2 | 98.5 | .622 | 142.8 | 290.4 | 32.0 | | |
| | Adaptive | 99.2 | 98.5 | .642 | 100.5 | 217.9 | 30.6 | | |
| | **Outline** | 97.6 | 94.3 | .600 | 109.7 | 228.2 | 30.5 | | |
| AI batch 1, cutouts (30) | Smooth | 99.8 | 99.4 | .698 | 22.5 | 49.8 | 17.9 | .605 | .20 |
| | Adaptive | 99.8 | 99.4 | .700 | 18.0 | 40.5 | 17.0 | .604 | .23 |
| | **Outline** | 99.5 | 99.4 | .675 | 22.0 | 46.0 | 17.4 | .558 | .27 |
| AI batch 1, opaque (42) | Smooth | 99.9 | 99.8 | .660 | 207.9 | 421.7 | 31.1 | | |
| | Adaptive | 99.9 | 99.5 | .668 | 137.6 | 310.2 | 29.7 | | |
| | **Outline** | 99.5 | 97.8 | .642 | 180.2 | 363.8 | 29.4 | | |
| AI batch 2, cutouts (39) | Smooth | 99.9 | 99.7 | .709 | 51.8 | 105.9 | 24.3 | .567 | .69 |
| | Adaptive | 99.7 | 99.5 | .715 | 40.9 | 82.9 | 23.0 | .566 | .77 |
| | **Outline** | 99.3 | 98.9 | .684 | 48.2 | 94.2 | 24.3 | .498 | 1.92 |
| AI batch 2, opaque (81) | Smooth | 99.7 | 99.2 | .665 | 211.6 | 407.3 | 32.9 | | |
| | Adaptive | 99.6 | 99.0 | .675 | 153.4 | 317.6 | 31.5 | | |
| | **Outline** | 98.3 | 97.7 | .643 | 182.4 | 352.9 | 31.7 | | |
| Style study, opaque (174) | Smooth | 99.5 | 98.8 | .445 | 152.7 | 315.6 | 25.1 | | |
| | Adaptive | 99.3 | 98.4 | .483 | 98.9 | 223.2 | 23.9 | | |
| | **Outline** | 98.0 | 94.6 | .436 | 103.8 | 224.1 | 24.1 | | |
| **Validation**, cutouts (48) | Smooth | 100.0 | 100.0 | .701 | 87.8 | 171.8 | 24.0 | .550 | .46 |
| | Adaptive | 100.0 | 99.8 | .706 | 62.2 | 128.6 | 23.0 | .551 | .46 |
| | **Outline** | 99.9 | 99.8 | .675 | 86.1 | 159.0 | 24.1 | .481 | 2.73 |
| **Validation**, opaque (48) | Smooth | 99.8 | 99.5 | .569 | 200.8 | 401.8 | 22.3 | | |
| | Adaptive | 99.8 | 99.3 | .585 | 128.6 | 288.4 | 21.0 | | |
| | **Outline** | 98.5 | 96.6 | .549 | 157.0 | 326.3 | 20.9 | | |

No output is blank in any style.

**The outline score falls, although outlines are the point.** It counts how much of a thick source outline lies under dark pixels. A single line covers less of it than a doubled one, so this score rewards the doubling the style removes. The drawn pictures, where the true line is known, show the opposite. Part of the loss is real: on pixel art reduced only about two times, outlines are near two pixels wide and some gaps open (the cat sample at 64 px).

The validation batch was never used to choose a constant. It was measured three times: before, between and after the last three repairs, which were found on committed and drawn pictures.

**Style judge, quick run (VERIFIED, 255 cases).** Scores of the other five styles are equal to `main`. Outline scores .778 on synthetic pixel art against .815 for Smooth and .813 for Adaptive, and has a raster error of .124 against .111 and .110. These are expected losses: these cases are enlarged pixel art, where Faithful (.879) and Clean (.877) are the right choice.

## Difference from each style

**OBSERVED, partly local-only, not rights-cleared.** 74 pictures at 64 px, share of visible pixels that differ from Outline by more than .05 OKLab:

| Against | Median, % | Range, % |
| --- | ---: | ---: |
| Smooth | 13.2 | 0.3–36.9 |
| Adaptive (removed) | 14.4 | 0.3–37.6 |
| Faithful | 21.3 | 0.3–61.1 |
| Clean | 25.4 | 0.3–73.1 |
| Nearest | 45.3 | 6.8–80.0 |
| Bilinear | 50.7 | 2.7–94.9 |

No output equals another style's. On the same 74 pictures, the other five styles and the recommendation are byte-identical to the previous engine.

## Rejected variants

**OBSERVED** on the line test and the first two or four galleries.

| Variant | Why not |
| --- | --- |
| Wider line search (8 samples instead of 6) | More doubled spots (5.9 against 5.6) and no gain |
| Busy limit .68, .80 or none, instead of .56 | More false line, and fused lettering and eyes |
| No accent rule | Isolated features on public opaque pictures 93.2% instead of 95.6% |
| Filling from raw samples instead of smoothed ones | Noise on the style study 120.9 instead of 114.3, and on public cutouts 20.6 instead of 14.0 |
| A smoothing filter that only fades across edges | Left blended colors beside lines on soft sources |
| Placing lines only where most of the mark is | Silhouettes shrank: outline score .48 instead of .56 |
| Choosing the fill from any sample beside a line | A gray ring around blurred outlines. Fixed at a cost of about .5 points of isolated features |

Repairs found on the contact sheets, now covered by tests: gray rings beside blurred outlines, the ends of faint lines left as dots, and hairlines that thinning ate from their ends.

## Limits

- Text under about six pixels tall stays unreadable, as in every style.
- Patterns finer than about two pixels, such as gear teeth, get simpler.
- Faces can change expression at 48 px when a mouth or brow loses a pixel.
- Outline takes about as long as Smooth itself: 0.1 s at 64 px and about 3 s at 512 px on the test computer. Larger outputs use Smooth's pixels.

## Side findings

- Clean reads the gridless `fish` drawing as a weak 19 × 19 grid and turns it into large blocks.
- Clean on opaque line art leaves blended outline pixels: 16.9 gray line pixels per picture against 3.1 in Smooth.
- Faithful, Clean, Smooth and Outline merge the off-white of `stacked` (255, 249, 237) into its pure white. **INFERRED:** the two are closer than the palette merge limit.

## Reproduce

```sh
cd prototype
npx vitest run test/outline.test.js
node scripts/style-judge.mjs --engine current=. --engine old=git:c9cb4d1 --quick
```

The gallery and line-test scripts and the contact sheets are local, because they use private pictures.

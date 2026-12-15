# Blind panels and tool comparison, December 15, 2026

This page records how the branch was judged against the public Retro Diffusion tools and how one new style was rejected. The raters are three AI models, not people. All picture results are **OBSERVED, local-only, not rights-cleared**. Only public sample pictures were opened on the vendor's website.

## Method

Each sheet shows the source, then output A and output B at the same size and zoom. The side is random and the key is kept apart. Every panel hides a few pairs of identical pictures as a control. The three raters work alone and answer A, B or tie with a reason.

- Rater 1 and rater 2 passed the controls in panels 2 to 4.
- Rater 3 chose side A on 28 of 32 clear votes in panel 2 and called identical pictures different. Its votes are reported but never decide alone. From panel 3 on, close questions are shown in both orders.

The reference is the MIT command-line build of the [Pixel Art Fixer](../research-spikes/products/retro-diffusion-pixel-art-fixer.md), run locally on AI pictures at the size it chose.

## Pixilate against the reference tool

Wins as Pixilate – reference – tie:

| Panel | State of the branch | Pairs | Rater 1 | Rater 2 | Rater 3 |
| --- | --- | ---: | ---: | ---: | ---: |
| 1 | Start of this round | 20 | 4–16 | 7–13 | not asked |
| 2 | After D116–D128 | 31 | 12–19 | 17–14 | biased, not counted |
| 4 | After D129–D131 | 31 | 15–16 | 15–15–1 | 10–18–3 |

At its own chosen size the reference was clearly ahead at the start and is now about even for the two reliable raters. Pixilate is not better on every picture. The remaining losses raters 1 and 2 agree on are small faces and tools drawn with uneven blocks, slight bands in wide skies, and pictures where the recommended style was Smooth although Faithful looked better (D132 addresses part of these).

## Outline against Adaptive (panel 3)

Fifteen pairs, each in both orders. Adaptive won 28–2 for rater 1, 22–8 for rater 2 and 15–13 with 2 ties for rater 3. Outline had better line measurements (D119), but its fills looked flat and its lines heavy. It was removed.

## Feature comparison with Image to Pixel Art

Checked by using the [public page](https://retrodiffusion.ai/tools/image-to-pixel-art) as a visitor.

| Their page | Pixilate | Verdict |
| --- | --- | --- |
| Automatic, pixel art, illustration or photo | One engine decides and recommends a style with a reason | Same purpose. On two of nine public pictures their automatic mode missed the grid and fell back to 64 × 64. Pixilate offered a grid on both |
| Width 8 to 512, quick widths, height | 1 to 1024, presets, Half, Double, Square, Fit, Fill, Stretch | More choice |
| Three downscalers, four color reducers | Six named styles with live previews, one palette method | Deliberately fewer technical choices |
| Outline strength | Automatic | Not added: Outline lost the panel |
| Seven dithering modes | None | Owner rule: crisp output |
| Any color count from 2 to 128 | Auto, 4, 8, 16, 32, 64 | Theirs is finer. Not requested so far |
| Alpha cutoff slider | Fixed at 128, with a notice for very faint art | Their extreme setting can erase the picture without a message |
| Before and after slider, magnifier | Before, After, Split, Loop, zoom, pan, grid lines, magnifier | More choice |
| PNG at 1× and 8× | 1× to 16×, copy, share, recipe | More choice |
| Paid 3D and generation links | None | Out of scope: no generative AI |

**UNKNOWN:** quality on real photographs. No photo with clear rights was available to compare.

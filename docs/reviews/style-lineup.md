# Blind editor style line-up

Run on 2026-12-14. Current `284d3df` (engine `0.14.19`) versus `887e3e3` (engine `0.14.6`). One independent visual reviewer. **Faithful and Clean fail the no-visible-regression criterion.** Nearest is byte-identical, Smooth has one win and no losses, and Original only has a comparable old output at native size.

## Visual verdict

**OBSERVED, local-only, not rights-cleared** for L, M, X and S. **OBSERVED** for G. Counts are current wins / ties / losses / unavailable. Pooled and per-size results include both evidence scopes.

| Corpus | Images | Cases | Original | Nearest | Faithful | Clean | Smooth |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| L, live set 1 | 24 | 42 | 0/0/0/42 | 0/42/0/0 | 0/41/1/0 | 8/28/6/0 | 1/41/0/0 |
| M, live set 2 | 40 | 66 | 0/0/0/66 | 0/66/0/0 | 0/66/0/0 | 6/54/6/0 | 0/66/0/0 |
| X, two source sprites | 2 | 3 | 0/0/0/3 | 0/3/0/0 | 0/3/0/0 | 0/2/1/0 | 0/3/0/0 |
| G, committed app gallery | 5 | 9 | 0/0/0/9 | 0/9/0/0 | 0/9/0/0 | 1/8/0/0 | 0/9/0/0 |
| S, external showcase crops | 20 | 40 | 0/31/0/9 | 0/40/0/0 | 0/40/0/0 | 0/40/0/0 | 0/40/0/0 |
| **All cases** | **91** | **160** | **0/31/0/129** | **0/160/0/0** | **0/159/1/0** | **15/132/13/0** | **1/159/0/0** |
| Requested size | 91 | 91 | 0/12/0/79 | 0/91/0/0 | 0/90/1/0 | 12/68/11/0 | 1/90/0/0 |
| Suggested size | 69 | 69 | 0/19/0/50 | 0/69/0/0 | 0/69/0/0 | 3/64/2/0 | 0/69/0/0 |

**CODE-DERIVED** from the rendered candidates. The 31 comparable Originals and all 160 Nearest pairs were byte-identical in RGBA at matching dimensions. Faithful and Smooth each had 149 exact ties, and Clean had 65. The remaining 117 available pairs went to visual review. At 129 resized targets the old editor exposes source-size Original, so the old half is blank in the same-size comparison. A numerical win for that feature change would require a separately defined comparison.

## Visible losses

The descriptions name what looks worse in current. IDs ending `-preset` are requested size and `-suggested` are the engine's proposed size. All rows below are **OBSERVED, local-only, not rights-cleared**.

| Style | Case | What looks worse |
| --- | --- | --- |
| Faithful | L21-preset | The dragon's feet and snout are harder to separate against transparency. |
| Clean | L03-preset | The key's heart ring has a less continuous dark border and more stray highlight blocks. |
| Clean | L04-suggested | The bright ring around the star reads as a less continuous band. |
| Clean | L07-suggested | The cake's upper edge and pink frosting shapes are harder to separate. |
| Clean | L14-preset | The owl's pupils and feathers lose dark accents that defined their shapes. |
| Clean | L22-preset | The bowl's border pattern looks more like isolated flecks than a repeating motif. |
| Clean | L23-preset | The lit cabin windows and blue stream bank merge into the surrounding dark clusters. |
| Clean | M04-preset | The hammer's gold band and handle have less continuous highlights. |
| Clean | M06-preset | The central teeth and lower-left buckle have less readable shapes. |
| Clean | M07-preset | The porthole borders and rivets blend into the yellow hull. |
| Clean | M13-preset | The drum rim and lightning emblem are harder to pick out. |
| Clean | M21-preset | The beetle's purple legs and mandible edges are more fragmented. |
| Clean | M29-preset | The dial ticks are less sharply defined around the compass needle. |
| Clean | X02-preset | The face and hair lose small readable highlights, and the blue cape edge is rougher. |

## Current styles side by side

**OBSERVED, local-only, not rights-cleared.** Use the three representative pages in `representative/`, with columns Source, Original, Nearest, Faithful, Clean and Smooth. The 12 examples cover sprites, an icon, a playfield texture, an illustrated portrait, text and scenes. They were selected by opaque index to cover different inputs and are illustrative. Verdicts and recommendation counts use the full sets.

| Style | When to pick it |
| --- | --- |
| Original | Pick Original when you want a simple resize that keeps the source's soft shading, or use it as the comparison view before choosing a pixel-art finish. |
| Nearest | Pick Nearest when the source already has hard, regular pixels or when you need to keep small letters and thin lines readable, as on M24. |
| Faithful | Pick Faithful when a sprite already has an implied pixel grid and you want crisp outlines and shading that follow it, as on X01 at 32 px. |
| Clean | Pick Clean when Faithful leaves distracting specks or split colour patches and the simpler shapes keep the details you care about, as on L10. |
| Smooth | Pick Smooth when a raster scene or rounded shape reads better after reduction, such as the waves and sun reflection on G03. |

**OBSERVED, local-only, not rights-cleared** for local examples and **OBSERVED** for G03. Original was chosen zero times as finished art in the real-image cases. Its distinct use here is as a resize and comparison view. Clean does not consistently offer a distinct visual result from Faithful. On images where Faithful uses the uncleaned raster fallback, it can duplicate Smooth and then has no separate visual purpose. On L17, Faithful kept the train silhouette more legible than a very busy Smooth. The same role can go the other way on a different source or size.

### Pairwise distinctness

The table is the upper triangle of the symmetric five-style matrix, with one column per corpus. The diagonal is zero. Each value averages case-level shares of target pixels with Euclidean OKLab distance greater than 0.05. Both images are composited over the same neutral sRGB matte `#e0e0e0` before comparison so opacity changes contribute through visible color. Bold marks a pair below 5%. **OBSERVED, local-only, not rights-cleared** for L, M, X and S. **OBSERVED** for G.

| Pair | L | M | X | G | S | All |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Original × Nearest | 30.15% | 33.88% | 33.12% | 34.04% | 6.05% | 25.94% |
| Original × Faithful | 29.47% | 33.12% | 31.20% | 25.37% | 5.80% | 24.86% |
| Original × Clean | 29.50% | 33.15% | 29.72% | 26.11% | 5.89% | 24.91% |
| Original × Smooth | 26.49% | 30.75% | 31.84% | 28.66% | 5.67% | 23.26% |
| Nearest × Faithful | 27.43% | 31.22% | 28.13% | 32.40% | **3.24%** | 23.24% |
| Nearest × Clean | 27.50% | 30.97% | 27.96% | 32.49% | **3.26%** | 23.16% |
| Nearest × Smooth | 25.33% | 29.16% | 24.46% | 33.58% | **2.98%** | 21.77% |
| Faithful × Clean | **4.57%** | 5.30% | 6.61% | **2.65%** | **0.32%** | **3.74%** |
| Faithful × Smooth | 17.96% | 18.79% | 12.16% | 7.97% | **1.71%** | 13.57% |
| Clean × Smooth | 19.81% | 20.60% | 15.93% | 9.52% | **1.72%** | 14.96% |

## Recommendation agreement

A single preferred current style was selected from each six-column lineup before revealing the pipeline recommendation. An **output match** also counts a recommendation whose RGBA buffer matches the visual pick exactly. L, M and X are **OBSERVED, local-only, not rights-cleared**. G is **OBSERVED**. External showcase crops are outside these real-image totals.

| Corpus | Requested style | Requested output | Suggested style | Suggested output | All style | All output |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| L | 4/24 | 8/24 | 2/18 | 2/18 | 6/42 | 10/42 |
| M | 7/40 | 15/40 | 6/26 | 6/26 | 13/66 | 21/66 |
| X | 0/2 | 1/2 | 0/1 | 0/1 | 0/3 | 1/3 |
| G | 1/5 | 2/5 | 2/4 | 2/4 | 3/9 | 4/9 |
| **Real images** | **12/71** | **26/71** | **10/49** | **10/49** | **22/120** | **36/120** |

**OBSERVED, local-only, not rights-cleared** for the local cases included in the combined counts. The engine recommended Smooth in 66 of the 120 real-image cases, Faithful in 29 and Clean in 25. The visual picks were Faithful in 85, Nearest in 16, Clean in 14 and Smooth in 5. On M17, Nearest kept more of the lettering readable than the recommended Smooth. On M24, Nearest preserved the tower's upper structure more clearly than the recommended Smooth.

## Method and rerun

- **CODE-DERIVED.** Both versions used `editorCandidates` with the app's contain fit, automatic colours and optional tools off. Current `analyze` ran without a target. Its suggestion, when available within the app limit, was passed as the same explicit size to both engines. The requested size preserved aspect ratio with the app's half-even rounding. It used 64 px on the long side, or 32 px for the two source sprites and inputs whose native long side was at most 32 px. Thirteen inputs had matching suggested and requested targets. They appear once in each scenario, so the pooled table counts both decisions.
- **CODE-DERIVED.** PNG and JPEG use the app's strict decode. The committed WebP uses ImageMagick's non-browser decode for this run. The external showcase uses the repository's fixture crop and alpha normalization. The showcase crops are local-only, with the crop definitions committed in `prototype/test/fixtures.js`.
- **OBSERVED.** The fixed SHA-256 ordering assigns A/B independently by style and case. The sheets use the same checkerboard and scale within each pair. I reviewed each changed available pair for silhouette, legibility, shading and visible speckling, and called a tie if neither side gave a meaningfully better finished image. Exact RGBA ties were counted automatically. Larger frames that exceed a tile are shown as reduced previews. Ratings are a single visual judgment on these images and sizes.
- **VERIFIED.** The A/B and recommendation picks were recorded before opening the separate key. Replaying with the current checkout as a path produced identical hashes for all 70 A/B pages and 32 full-corpus lineups. The script writes sheets and opaque row manifests under `blind/`, changed available pairs under `rate/`, all current lineups under `picks/`, and the 12 selected examples under `representative/`. The local run also retains `blind-ratings.tsv`, `style-picks.tsv` and `key/results.json`.

From the repo root with Node 24.22.1, the prototype dependencies installed, ImageMagick available for WebP, and `PIXILATE_LOCAL` set to the input `.local` directory when it is shared across checkouts:

```powershell
node prototype/scripts/style-lineup.mjs --engine current=git:284d3df
node prototype/scripts/style-lineup.mjs --engine current=git:REV --out .local/style-lineup-rerate
node prototype/scripts/style-lineup.mjs --engine current=PATH --out .local/style-lineup-rerate
```

`PATH` can be the checkout or its `prototype` directory. Use a fresh output directory and keep the key closed until the selected styles have been rated. For a strict replay of case definitions after a grid change, compare the requested-size rows, where targets do not depend on the current engine's grid suggestion.

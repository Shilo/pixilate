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

## Round 2 · 2026-12-14 · engine 0.15.0

Current `79b4425`, with D96–D98, versus the same `887e3e3` reference. **Faithful improved against the reference at suggested sizes but retained one visual loss. Clean retained visible regressions in all four real-image corpora.** L, M, X and S results below are **OBSERVED, local-only, not rights-cleared**. G results are **OBSERVED**.

### Blind visual verdict

Cells are current wins / ties / losses. The 91 inputs yielded 173 cases. The requested targets were identical to round 1. The engine provided 13 additional suggestions and changed the dimensions of nine existing suggestions. As in round 1, a suggested target that matched the requested target counted once per scenario. The suggested-size totals therefore cover different case sets across rounds.

| Corpus | Cases | Nearest | Faithful | Clean | Smooth |
| --- | --- | --- | --- | --- | --- |
| L | 47 | 0/47/0 | 6/41/0 | 9/30/8 | 1/46/0 |
| M | 73 | 0/73/0 | 4/69/0 | 7/58/8 | 0/73/0 |
| X | 4 | 0/4/0 | 0/3/1 | 0/2/2 | 0/4/0 |
| G | 9 | 0/9/0 | 0/9/0 | 0/8/1 | 0/9/0 |
| S | 40 | 0/40/0 | 0/40/0 | 0/40/0 | 0/40/0 |
| All | 173 | 0/173/0 | 10/162/1 | 16/138/19 | 1/172/0 |
| Requested | 91 | 0/91/0 | 1/90/0 | 8/69/14 | 1/90/0 |
| Suggested | 82 | 0/82/0 | 9/72/1 | 8/69/5 | 0/82/0 |

Nearest was RGBA-identical to the reference in 173/173 cases. Smooth had 162 exact ties, 10 visual ties and one win, L21 at requested size. Across 151 matching image-size cases, the displayed current Nearest, Smooth and Faithful pixels matched round 1, and 32 current Clean previews changed. This is a check of rendered tiles, which can downsample larger outputs. The Faithful preference at L21 requested size reversed from a round-one loss to a round-two win on identical previews. That reversal reflects reviewer variation. Faithful's other nine wins are in suggested-size cases.

### Remaining visual losses

These descriptions identify the advantage seen in the old output. The 19 Clean losses include 14 at requested size. X02's suggested-size loss in both styles was at a target newly suggested in round 2.

| Style | Case | What the old output does better |
| --- | --- | --- |
| Clean | L07-suggested | The berry and the frosting edge separate more clearly. |
| Clean | L09-preset | The central stones are easier to separate from the seams. |
| Clean | L12-suggested | The cheek and chest markings are more continuous. |
| Clean | L14-preset | The dark pupils and feather markings give the face more definition. |
| Clean | L14-suggested | The cheeks and eyes read more cleanly at this size. |
| Clean | L21-preset | The wing struts and feet are less muddled. |
| Clean | L23-preset | The cabin's lit windows and the blue stream bank stand apart more clearly. |
| Clean | L24-suggested | The face and shoulder disks have clearer shapes. |
| Clean | M04-preset | The gold band and handle have more continuous highlights. |
| Clean | M05-preset | The hair and skate wheels separate more clearly. |
| Clean | M06-preset | The teeth and left eye are more distinct. |
| Clean | M07-preset | Dark porthole borders read more clearly against the yellow hull. |
| Clean | M08-preset | The eyes stand out more clearly against the face. |
| Clean | M13-preset | The drum rim and lightning emblem are easier to pick out. |
| Clean | M36-preset | The goggle and hair highlights are more legible. |
| Clean | M39-preset | The front foot has more definition, and the shorts retain clearer shading. |
| Clean | X02-preset | The face reads more clearly, and the boots have sharper edges. |
| Faithful | X02-suggested | The eyes and hair highlights read more clearly. |
| Clean | X02-suggested | The face and hair highlights have clearer shapes. |
| Clean | G04-preset | The bottom contour closes more neatly. |

### Pairwise distinctness

Same neutral matte and OKLab threshold as round 1. Bold marks shares below 5%. Clean and Faithful now fall below 5% on both live sets. All-corpus shares average the 173 case shares.

| Pair | L | M | X | G | S | All |
| --- | --- | --- | --- | --- | --- | --- |
| Original × Nearest | 29.35% | 32.49% | 31.40% | 34.04% | 6.05% | 25.58% |
| Original × Faithful | 28.82% | 31.92% | 29.45% | 25.37% | 5.80% | 24.64% |
| Original × Clean | 29.10% | 32.11% | 29.61% | 26.11% | 5.89% | 24.86% |
| Original × Smooth | 25.69% | 29.33% | 30.20% | 28.66% | 5.67% | 22.85% |
| Nearest × Faithful | 26.49% | 30.34% | 27.50% | 32.40% | **3.24%** | 23.07% |
| Nearest × Clean | 26.45% | 30.00% | 27.68% | 32.49% | **3.26%** | 22.93% |
| Nearest × Smooth | 24.36% | 27.79% | 24.25% | 33.58% | **2.98%** | 21.34% |
| Faithful × Clean | **3.60%** | **4.48%** | 5.35% | **2.65%** | **0.32%** | **3.21%** |
| Faithful × Smooth | 17.67% | 18.17% | 11.79% | 7.97% | **1.71%** | 13.55% |
| Clean × Smooth | 19.13% | 19.74% | 14.95% | 9.52% | **1.72%** | 14.77% |

### Recommendation agreement

I picked one numbered output from each shuffled five-style set, with the source fixed on the left. I recorded and hashed the 133 position picks before opening the recommendation or the style-position key. A style match counts the exact chosen label. An output match also credits byte-identical RGBA under another label. Labels of visually equivalent columns can vary with the shuffle.

| Corpus | Requested style | Requested output | Suggested style | Suggested output | All style | All output |
| --- | --- | --- | --- | --- | --- | --- |
| L | 8/24 | 11/24 | 6/23 | 6/23 | 14/47 | 17/47 |
| M | 9/40 | 13/40 | 12/33 | 13/33 | 21/73 | 26/73 |
| X | 1/2 | 2/2 | 1/2 | 1/2 | 2/4 | 3/4 |
| G | 2/5 | 2/5 | 2/4 | 2/4 | 4/9 | 4/9 |
| All | 20/71 | 28/71 | 21/62 | 22/62 | 41/133 | 50/133 |

Round 2 recommended Smooth 66 times, Faithful 35 times and Clean 32 times. My picks were Original 1, Nearest 37, Faithful 41, Clean 36 and Smooth 18. The recommended label and rule agreed with round 1 in every matched image-size case. All 13 new suggested-size cases had grid class `grid`, with six Faithful and seven Clean recommendations. Five of those 13 matched my pick. The requested-size agreement was 28/71 by output, compared with 26/71 in round 1, under two different blind pick layouts and a fresh visual pass.

#### Rule and grid class on the tuning and validation sets

Grid class is `editorCandidates(...).analysis.grid.class` for the target under review. Output misses are disagreements after crediting identical pixels. Use L for tuning and M to validate.

| Rule | Grid class | L label misses | L output misses | M label misses | M output misses |
| --- | --- | ---: | ---: | ---: | ---: |
| `grid` | `grid` | 6/10 | 6/10 | 14/20 | 13/20 |
| `light-touch-clean` | `grid` | 7/13 | 7/13 | 8/15 | 8/15 |
| `no-grid` | `none` | 5/6 | 2/6 | 11/14 | 7/14 |
| `no-grid` | `weak` | 15/18 | 15/18 | 19/24 | 19/24 |

The weak-grid branch always recommended Smooth here and had the highest output miss rate on both sets. L's 15 missed picks split across Clean (6), Nearest (5) and Faithful (4). M's 19 split across Nearest (8), Clean (5), Faithful (5) and Original (1). The preferences span several styles on both sets. The `none` class is more sensitive to how agreement is counted because the Faithful fallback can share Smooth's exact output.

#### Case-level disagreements by rule and class

An asterisk after the preferred style marks a label disagreement with identical pixels. All other entries are output disagreements.

| Corpus | Rule | Grid class | Label misses | Output misses | Cases (recommendation → pick) |
| --- | --- | --- | --- | --- | --- |
| G | grid | grid | 2 | 2 | G03-preset (Faithful → Smooth), G04-preset (Faithful → Clean) |
| G | light-touch-clean | grid | 2 | 2 | G01-suggested (Clean → Faithful), G04-suggested (Clean → Faithful) |
| G | no-grid | none | 1 | 1 | G05-preset (Smooth → Nearest) |
| L | grid | grid | 6 | 6 | L06-preset (Faithful → Nearest), L08-preset (Faithful → Nearest), L09-preset (Faithful → Clean), L09-suggested (Faithful → Smooth), L11-suggested (Faithful → Nearest), L13-preset (Faithful → Nearest) |
| L | light-touch-clean | grid | 7 | 7 | L01-suggested (Clean → Faithful), L02-preset (Clean → Faithful), L02-suggested (Clean → Faithful), L05-suggested (Clean → Nearest), L13-suggested (Clean → Faithful), L14-suggested (Clean → Nearest), L16-suggested (Clean → Faithful) |
| L | no-grid | none | 5 | 2 | L05-preset (Smooth → Faithful*), L10-preset (Smooth → Nearest), L14-preset (Smooth → Faithful*), L18-preset (Smooth → Nearest), L21-preset (Smooth → Faithful*) |
| L | no-grid | weak | 15 | 15 | L03-preset (Smooth → Clean), L03-suggested (Smooth → Faithful), L04-suggested (Smooth → Faithful), L07-suggested (Smooth → Faithful), L15-preset (Smooth → Clean), L15-suggested (Smooth → Clean), L17-preset (Smooth → Nearest), L17-suggested (Smooth → Faithful), L19-preset (Smooth → Nearest), L19-suggested (Smooth → Clean), L22-suggested (Smooth → Clean), L23-preset (Smooth → Nearest), L23-suggested (Smooth → Nearest), L24-preset (Smooth → Nearest), L24-suggested (Smooth → Clean) |
| M | grid | grid | 14 | 13 | M02-preset (Faithful → Nearest), M04-preset (Faithful → Nearest), M07-suggested (Faithful → Clean), M08-preset (Faithful → Clean), M12-preset (Faithful → Nearest), M13-preset (Faithful → Nearest), M14-preset (Faithful → Nearest), M14-suggested (Faithful → Nearest), M17-suggested (Faithful → Clean*), M28-preset (Faithful → Nearest), M32-suggested (Faithful → Clean), M34-preset (Faithful → Nearest), M36-preset (Faithful → Smooth), M36-suggested (Faithful → Clean) |
| M | light-touch-clean | grid | 8 | 8 | M01-preset (Clean → Smooth), M03-preset (Clean → Nearest), M05-suggested (Clean → Smooth), M06-suggested (Clean → Faithful), M19-suggested (Clean → Nearest), M20-preset (Clean → Nearest), M22-suggested (Clean → Faithful), M37-suggested (Clean → Faithful) |
| M | no-grid | none | 11 | 7 | M07-preset (Smooth → Faithful*), M09-preset (Smooth → Clean), M10-preset (Smooth → Faithful*), M17-preset (Smooth → Nearest), M22-preset (Smooth → Nearest), M29-preset (Smooth → Clean), M30-preset (Smooth → Clean), M32-preset (Smooth → Faithful*), M35-preset (Smooth → Nearest), M38-preset (Smooth → Nearest), M39-preset (Smooth → Faithful*) |
| M | no-grid | weak | 19 | 19 | M11-preset (Smooth → Nearest), M11-suggested (Smooth → Clean), M15-preset (Smooth → Faithful), M15-suggested (Smooth → Faithful), M18-preset (Smooth → Nearest), M18-suggested (Smooth → Clean), M23-preset (Smooth → Nearest), M23-suggested (Smooth → Faithful), M24-preset (Smooth → Nearest), M24-suggested (Smooth → Clean), M25-suggested (Smooth → Faithful), M26-preset (Smooth → Nearest), M26-suggested (Smooth → Nearest), M27-preset (Smooth → Nearest), M27-suggested (Smooth → Clean), M31-preset (Smooth → Nearest), M31-suggested (Smooth → Original), M33-suggested (Smooth → Clean), M40-suggested (Smooth → Faithful) |
| X | no-grid | none | 1 | 0 | X02-preset (Smooth → Faithful*) |
| X | no-grid | weak | 1 | 1 | X01-suggested (Smooth → Faithful) |

### Reproduction

The same decoding, target-selection method, display scale and visual tie criteria were used as in round 1. The salt `pixilate-style-lineup-r2-79b4425` sets fresh A/B positions. `--blind-picks` independently shuffles the five unlabeled styles in each pick row, with style order, recommendations and grid classes in the separate key. The changed pairs for Nearest, Faithful, Clean and Smooth yielded 152 A/B visual ratings. The positional picks and votes were saved before unblinding.

```powershell
node prototype/scripts/style-lineup.mjs --engine current=. --blind-seed pixilate-style-lineup-r2-79b4425 --blind-picks --out .local/style-lineup-r2
```

The run retains 75 A/B pages under `blind/`, 13 changed-pair pages under `rate/`, and 35 shuffled lineup pages under `picks/`, with opaque row manifests. `style-picks.tsv` stores case and chosen column (1–5). `blind-ratings.tsv` stores A/B/tie ratings. `unblinded.tsv` contains the matched style, recommendation rule and grid class for each real case. All of these artifacts are under `.local/style-lineup-r2/`.

## Round 3 · 2026-12-14 · cutout Clean candidate rejected

**OBSERVED, local-only, not rights-cleared.** Round 2 had two independent blind raters (GPT 6.2 Sol and Claude Fable 5.2). Both preferred `887e3e3` Clean over current Clean on five transparent no-grid sprites (L14, L21, M05, M07, M39). A candidate (engine 0.15.1, `c234e9a`) kept Smooth's raster selection and Clean's classic orphan cleanup for cutouts. It tied `887e3e3` on all five in its author's rating and had zero D40 losses.

The lead built 21 new blind A/B pairs with a separate key, covering every transparent raster case at the 64 px preset where the candidate differs. The same two raters rated them independently (wins / ties / losses for the candidate):

| Rater | Candidate vs main (4449b09) | Candidate vs 887e3e3 |
| --- | ---: | ---: |
| Sol | 3 / 0 / 8 | 5 / 3 / 2 |
| Fable | 4 / 0 / 7 | 6 / 1 / 3 |

Both raters prefer main to the candidate, and agree on five of its losses: L05 (speckled armour), L14 (lost outline), L21 (head), M29 (darker case) and M32 (sparkles). Both also prefer the candidate to `887e3e3`. The preferences are therefore not transitive: round 2 had `887e3e3` above main, and this round has main above the candidate and the candidate above `887e3e3`. The remaining cutout Clean differences are within rater variation. The candidate also cut the Clean–Smooth difference on cutouts from about 19 % to 5.6 %, so it was not merged. Main keeps D96.

## Round 4 · 2026-12-14 · engine 0.15.3, two raters, unseen images

Current `814b3e9` (D96–D101 and D105) versus the same `887e3e3` reference. L, M, V, X and S are **OBSERVED, local-only, not rights-cleared**, G is **OBSERVED**. V is new: 32 AI images that no style had been rated on before. GPT 6.2 Sol and Claude Fable 5.2 rated all 297 changed pairs of 231 cases independently and blind, and logged every tie.

Cells are current wins / ties / losses, over changed pairs only (Nearest is identical in all 231 cases).

| Style | Images | Sol | Fable | Both prefer current | Both prefer reference |
| --- | --- | --- | --- | ---: | ---: |
| Clean | all | 73 / 95 / 16 | 72 / 96 / 16 | 58 | 2 |
| Clean | V (unseen) | 22 / 30 / 5 | 18 / 34 / 5 | 16 | 2 |
| Faithful | all | 56 / 25 / 15 | 53 / 34 / 9 | 46 | 4 |
| Faithful | V (unseen) | 13 / 9 / 6 | 13 / 13 / 2 | 11 | 1 |
| Smooth | all | 2 / 12 / 3 | 0 / 14 / 3 | 0 | 2 |

In round 2 Clean had 16 wins and 19 losses (Sol). Most of the change comes from filling the frame (D100) and from source colours on heavy reductions (D105). Both raters' worst flaw, a square scene squeezed to half height (V32), is in the reference. So are all 56 pale or empty edge strips Fable listed, and 19 of the 23 other flaws Fable tied to one side. The four in the current version are all in lettering: ghost pixels in Clean (L10, V08, V20) and gray speckle on the raster route (V25). The eight shared losses are small: V19 and V20 (Clean), L03, L07, M01 and V25 (Faithful), M39 and V25 (Smooth).

Two defects found in this round and fixed afterwards:

- V32, a square picture, was offered 221 × 113 cells: one axis was read at twice the cell size (D102).
- Smooth, Nearest and Original left thin empty strips at the suggested size (D103).

Not solved: text and small objects at a 64 px long side (V08, M16) are unreadable in both versions.

**Style picks.** On the 58 V cases the recommended style was each rater's pick in 17 cases. Smooth was recommended for the nine opaque presets with no or a weak grid and was picked by neither rater there (18 votes: Clean 9, Nearest 7, Faithful 2).

Reproduction: `node prototype/scripts/style-lineup.mjs --engine current=git:814b3e9 --blind-seed pixilate-style-lineup-r4-814b3e9 --blind-picks --out .local/style-lineup-r4`

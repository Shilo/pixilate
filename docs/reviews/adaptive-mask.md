# Adaptive sampling for transparent icons and lettering

December 13, 2026 · Node 24.22.1 · Engine 0.14.10 · Research only

**INFERRED.** The best lead is recovering a displaced alpha grid when the user knows the native dimensions. A small shift can knock out a dot or fill a letter counter even when the cell size is correct. This is a candidate improvement to Faithful's grid alignment. A sixth general resize would need a separate advantage on artwork with no latent grid.

## What changed in the experiment

[Earlier work](content-adaptive-downscaling.md) tested the [Kopf, Shamir and Peers method](https://johanneskopf.de/publications/downscaling/) on opaque images. [Gerstner et al.](https://gfx.cs.princeton.edu/gfx/pubs/Gerstner_2012_PIA/index.php) motivate evaluating the final limited palette. [Köhler et al.](https://www5.informatik.uni-erlangen.de/Forschung/Publikationen/2015/Koehler15-BDB.pdf) study coupled binarization and deblurring for documents. These are related approaches. The alpha representation, selector and phase control below are independent experiments.

**CODE-DERIVED.** [The probe](../../prototype/scripts/adaptive-mask.mjs) uses only source alpha and requested dimensions to choose a mask. All images have a uniform ink color. The target dimensions imply equal integer scale on both axes. Original is excluded because it exports at source dimensions.

1. Run all four target-size editor styles. Measure coverage by their final binary alpha. For the adaptive kernel reference, map alpha to black on white, run 24 passes at most, then threshold the red channel below 128. This tests coverage independently of RGB and is not a full alpha-aware color pipeline.
2. Estimate horizontal and vertical shifts independently. Weight the circular mean at the requested period by squared alpha differences across each source boundary. Ignore phase when normalized concentration is at most 0.15. Assign source pixel centers to the resulting translated cells.
3. Score each existing mask by absolute disagreement with source alpha inside those cells. Compare that choice with one also allowed to select the kernel mask. Neither sees target truth. This custom selector differs from Pixilate's editor recommendation.
4. Compare both with a simpler method that fills each aligned cell if mean alpha exceeds half. It minimizes that same source disagreement by construction. Evaluate its value **only against external truth**. Test a gate requiring both concentrations above 0.4 and both absolute shifts below 0.45 cell. The stricter version lowers the shift limit to 0.34. Rejected cases keep the editor recommendation.

## Results

**OBSERVED, synthetic.** Each entry counts wrong mask pixels against the authored bitmap or the analytic shape sampled at target pixel centers. Each row has its own total pixel count. Compare methods within rows. Trials reuse designs under multiple transformations.

| Trial family | Runs | Nearest | Faithful | Clean | Smooth | Adaptive kernel | Aligned coverage |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Exact blocks | 33 | 0 | 0 | 0 | 0 | 0 | 0 |
| Blurred, shifted glyphs | 45 | 941 | 182 | 182 | 172 | 149 | 0 |
| Blurred, shifted icons | 54 | 1,673 | 385 | 386 | 365 | 293 | 0 |
| Antialiased curves without blocks | 72 | 996 | 128 | 132 | 128 | 316 | 108 |

The kernel alone beat every current resize in 8 glyph, 16 icon and one curve trial. Allowing the selector to use it helped 24 trials and harmed two. On lettering this cut 152 wrong pixels to 83 but increased cases with the wrong number of connected ink components from four to six. The kernel alone lost one entire glyph mask. The simpler alignment control reproduced every shifted bitmap here. On curves it improved 20 trials and worsened 12 relative to the recommendation.

## Challenges to the alignment result

**OBSERVED, synthetic.** Each subsequent suite uses 64 seeded binary patterns at five settings with noise, plus 42 curve designs at five settings. Neither runs the expensive kernel again. The first suite motivated the strict gate. The validation suite uses different shapes, seeds, phases and blur. Scores below compare against the actual current editor recommendation.

| Suite | Trials | Recommended errors | Ungated alignment | Strict gate | Strict improvements / losses |
| --- | ---: | ---: | ---: | ---: | ---: |
| First, moderate blur | 192 | 528 | 0 | 393 | 22 / 0 |
| First, heavy blur | 64 | 839 | 545 | 839 | 0 / 0 |
| First, 0.58 cell shift | 64 | 2,163 | 2,266 | 2,163 | 0 / 0 |
| First, curves | 210 | 314 | 338 | 314 | 0 / 0 |
| Validation, moderate blur | 192 | 269 | 0 | 218 | 7 / 0 |
| Validation, heavy blur | 64 | 274 | 310 | 274 | 0 / 0 |
| Validation, 0.75 cell shift | 64 | 2,203 | 2,206 | 2,206 | 0 / 1 |
| Validation, curves | 210 | 339 | 294 | 339 | 0 / 0 |

**INFERRED.** Phase alone cannot tell a shift of +0.75 from −0.25. The score uses absolute target coordinates, so a translated but recognizable shape can score poorly. The 0.45 gate worsened 13 first-suite trials at +0.58. Tightening the cutoff avoided those losses but still lost three pixels on one fresh +0.75 case. Simply retuning the cutoff on this case would not resolve the ambiguity.

**Next test.** Use independent registration evidence such as known sprite frame boundaries. Test whether a single offset shared by multiple frames preserves both placement and gaps. Include colored edges, cropped content, soft shadows, noninteger scales and independently authored real assets. Require improvement over the aligned coverage control before paying for the kernel solver. Keep all current outputs available. This probe provides no evidence to enable a default or a new visible style.

## Reproduction

Run from prototype at below-normal priority. The first run covers 204 cases, followed by two sets of 530. The script reports total errors, exact matches, blank results, component counts and paired gains and losses.

~~~sh
node scripts/adaptive-mask.mjs
node scripts/adaptive-mask.mjs --holdout
node scripts/adaptive-mask.mjs --validation
~~~

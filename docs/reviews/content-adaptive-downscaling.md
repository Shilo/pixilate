# Content-adaptive downscaling in Pixilate

December 13, 2026 · Research only · Engine 0.14.9 · Node 24.22.1

## Decision

**INFERRED.** Keep five styles. The adaptive sampler sometimes recovers a better silhouette than every current target-size choice. We cannot predict that advantage reliably from the input yet. A line-art style should at minimum keep isolated lines visible, avoid closing intentional cuts and work with transparent backgrounds. The reference below falls short. Keep exact grid recovery and recommendations unchanged.

## What the sources establish

- **VERIFIED.** The [project overview](https://johanneskopf.de/publications/downscaling/) describes a reconstruction objective. Each output pixel summarizes a neighborhood whose position and shape can change as the algorithm learns which input pixels belong together. The method assumes an output lattice. It does not detect a hidden native grid.
- **VERIFIED.** The [paper](https://johanneskopf.de/publications/downscaling/paper/downscaling.pdf), §§3–4, alternates assigning fractional contributions, updating color and spatial moments, and correcting the kernels. A center can move by at most one quarter of a cell per axis. Section 5.1 and Figure 15 disable the edge-orientation correction for pixel art while retaining locality constraints. The authors reduce the palette separately. The preference study in §5.2 concerns natural images. Section 5.4 identifies symmetry, motion and aliasing problems.
- **VERIFIED.** The [supplement](https://johanneskopf.de/publications/downscaling/supplementary/index.html) separates [cartoon examples](https://johanneskopf.de/publications/downscaling/supplementary/pixel_art/index.html), [initialization](https://johanneskopf.de/publications/downscaling/supplementary/analysis_convergence/index.html), [spatial constraints](https://johanneskopf.de/publications/downscaling/supplementary/analysis_spatial_constraints/index.html) and [edge aliasing](https://johanneskopf.de/publications/downscaling/supplementary/analysis_aliasing/index.html). The examples motivate tests of near-horizontal lines, gaps and palette choice. They provide no success rate on AI-generated sprites.
- **VERIFIED.** The [pseudocode](https://johanneskopf.de/publications/downscaling/paper/pseudocode.pdf) normalizes twice, first across each kernel and then across kernels sharing an input pixel. The covariance update uses the previous center. The supplement lists a fixed overlap cutoff on line 61, whereas §4.2 scales it by the pixel area. The paper's scaled version is used for the optional orientation experiment.

## Interpretation and limits

**CODE-DERIVED.** [Numerical reference](../../prototype/scripts/adaptive-kernels.mjs). Independent implementation with explicit assumptions. Positions use output-cell units. Colors use D65 CIELAB divided by 100. The first assignment is spatial only. This avoids an arbitrary gray bias and tiny initial color weights. Subsequent assignments normalize in log space. The implementation clamps covariance eigenvalues, computes neighbor averages from a frozen set of means, and increases color bandwidth when one kernel dominates. The orientation variant compares undirected normals. The standard run uses 24 passes, the sensitivity run uses 48. These decisions affect results. This is not a reproduction of the authors' executable or a claim about its absolute quality.

The reference accepts only opaque inputs up to 262,144 pixels and 16,384 output cells. It uses floating-point exponentials, logarithms and powers outside the deterministic engine. It has no browser performance guarantee, alpha model or automatic palette selection. None of these scripts are imported into the product.

## Observations

**OBSERVED.** Synthetic ground truth only. Settings of the same underlying drawings are correlated. Counts below describe these fixtures, not user preferences.

| Test | Existing Smooth | Adaptive, 24 passes |
| --- | ---: | ---: |
| Exact 4× monochrome glyphs, exact outputs | 15/15 | 15/15 |
| Degraded opaque lettering, wrong pixels | 253 | 318 |
| Shapes, wrong pixels | 115 | 52 |
| Inverted shapes with noise, wrong pixels | 236 | 80 |
| Continuous line with both ends reached | 72/72 | 34/72 |
| Intentional cut with both pieces preserved | 72/72 | 40/72 |
| Multicolor reference-palette errors | 403 | 917 |

[Opaque comparison](../../prototype/scripts/adaptive-compare.mjs). All outputs use the same gray threshold of 128 for scoring. The reference beat every existing target-size result on 49 of 108 shape trials and 9 of 75 degraded letter trials. Original is a source-size reference. Increasing iterations to 48 reduced letter errors to 229 but raised combined shape errors from 132 to 169. Enabling orientation correction at 24 passes gave 258 letter errors and 121 shape errors. A lower error total can conceal a completely missing part.

[Color test](../../prototype/scripts/adaptive-colors.mjs). Three owned procedural sprite families, two seeds, three simulated degradation recipes with cell size 4.2 and internal scale 1. Flatten transparency before degradation. Snap each output to the same known palette for evaluation. Adaptive beat Smooth in one of 18 cases and beat all target-size choices in none. The editor recommendation had 317 errors. This uses an oracle palette and simulated defects, not live model outputs.

[Transparent text](../../prototype/scripts/adaptive-alpha.mjs). A separate single-step experiment moves borderline alpha sampling windows toward visible ink, limited to one quarter cell. Across 135 trials, errors fell from 718 to 714. All four gains came from one blur/offset combination. Six false joins and one split remained. This does not establish a general alpha improvement.

## Can a fallback preserve the gains?

**OBSERVED.** The [line sweep](../../prototype/scripts/adaptive-lines.mjs) covers six slopes, three offsets, two contrasts and two thicknesses with and without a deliberate gap. Success requires one strand reaching both endpoint regions, or two separate pieces with a clear center column. Of 144 adaptive outputs, 26 were entirely blank. The algorithm never joined a deliberate cut end to end, but that metric alone rewards an empty result.

[Fallback experiments](../../prototype/scripts/adaptive-guard.mjs) use only candidate outputs, never the target drawing. A one-to-one overlap check on dark and light components raised line scores to 68/72 intact and 62/72 cut. It also reduced shape errors from Smooth's 351 to 190, yet 8 of 108 shape trials got worse. Additionally requiring identical occupied rows and columns for each tone passed both line sets by retaining Smooth when uncertain. This erased the shape advantage. Zero of 108 improved and two got worse (355 errors). Neither check is a production selector.

**INFERRED next step.** Test local changes near bends on flat-color, weak-grid or gridless inputs. Protect endpoints and intentional openings locally instead of freezing entire rows. Compare both polarities and test a separate held-out set with new geometry. Require no newly erased features, no new joins, deterministic bounded math, real-image review and both project quality gates before proposing a change. A separate style would also need predictable wins that users can recognize across common tasks.

## Historical comparison and automatic selection

**OBSERVED, December 13, 2026.** The engine in 887e3e3 (five persistent choices) matches 44abdbe (immediately before the new Clean stroke pass). To compare that baseline with 45df109, load the previous editorCandidates using the [corner comparison's Git loader](../../prototype/scripts/letter-corners.mjs) with revision 887e3e3. Run it alongside the current editor on the identical generated inputs. Compare each candidate using the same scoring rule. Original exports source dimensions and is excluded from the target-size scores.

| Fixture and measure | Earlier Clean | Current Clean | Earlier Smooth | Current Smooth | Adaptive |
| --- | ---: | ---: | ---: | ---: | ---: |
| 18 color cases, wrong pixels | 250 | 250 | 403 | 403 | 917 |
| 75 degraded letter cases, wrong pixels | 653 | 653 | 253 | 253 | 318 |
| 108 shapes, wrong pixels | 925 | 925 | 351 | 351 | 132 |
| 72 continuous lines, successes | 45 | 45 | 72 | 72 | 34 |
| 72 cut lines, successes | 56 | 56 | 72 | 72 | 40 |

Equal totals here do not establish identical behavior on other images. On the paired-dot fixture with spacing five and seeds 1, 2, 5, 7, 11, 17, 100, 110, 120 and 130, both intended dark cells survived in 0/10 earlier and 10/10 current Clean, Smooth and Faithful outputs. These cases share the raster path. Nearest stayed at 0/10. The targeted eye, antenna, corner and opening tests exercise differences absent from these totals. Clean uses detected grids when available. The comparison includes routing effects and cannot attribute its losses solely to cleanup.

**OBSERVED.** Scoring the 0.14.9 recommendation on each line input gave 62/72 intact and 68/72 cut successes. Three continuous strands produced single-color Faithful results. Reproduce in adaptive-lines.mjs with thickness 0.55 and (rise, offset, contrast) equal to (0, −0.39, 80), (2, 0, 200) or (2, 0.31, 80). The respective uniform red-channel values were 168, 228 and 168. Smooth retained all three. **INFERRED.** Test a recommendation fallback for a lost foreground before introducing another style. Include deliberately uniform results, small noise, manual choices, limited palettes and exact block recovery as negative controls.

## Reproduction

Use Node 24.22.1 from the prototype directory. Each script runs at low priority. These 495 trials comprise 198 opaque masks, 144 analytic lines, 18 color reductions and 135 transparent cases. They are not 495 independent images.

```sh
node scripts/adaptive-compare.mjs
node scripts/adaptive-lines.mjs
node scripts/adaptive-colors.mjs
node scripts/adaptive-alpha.mjs
node scripts/letter-probe.mjs
```

The last command verifies the original Smooth probe. The adaptive probes run outside production. The [follow-up validation](style-validation.md) covers local bend corrections and the separate editor recommendation change in 0.14.10.

The [transparent icon and lettering study](adaptive-mask.md) tests kernel sampling against simpler alpha-grid alignment and documents a remaining placement ambiguity.

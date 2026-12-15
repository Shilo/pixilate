# Real-image grid audit

The only historical grid suggestion that changed in the 64-image development replay was live2-029, from no grid to 96 × 63. The rater-based tally rose from 33/42 to 34/42 on development and from 48/61 to 49/61 overall. The independent reference's historical count was 32/61. These are agreement counts against the original ratings.

## Development measurements

**OBSERVED, local-only, not rights-cleared.** The audit used 8× nearest-neighbor inspection of edges and stair steps. The counts below give the number of adjacent transition intervals and their mean pitch in source pixels on separate scanlines. For the numerical cross-check, signed RGBA differences were pooled across five pixels along each seam. A subpixel peak was estimated from the peak and its two neighbors. For each pitch, a phase was estimated independently in each of nine regions and the contrast-weighted RMS distance to the nearest lattice line was computed in cell units. This tests periodicity with local offsets. It does not assess the reference's actual cut positions or identify the native count when local pitches vary. The engine's actual cuts were scored separately.

RMS columns show x/y pairs for each rater, Pixilate's canvas size divided by its current suggested count, and the same quotient for the historical reference count. Lower is closer.

| Image | Rater 1 RMS | Rater 2 RMS | Pixilate RMS | Reference RMS | Verdict and observed intervals |
| --- | --- | --- | --- | --- | --- |
| live-011 | .280/.279 | .278/.270 | .239/.238 | .279/.248 | **Raters wrong.** Three x runs contain 3, 4 and 6 intervals at 6.09, 5.82 and 6.03 px. Y runs contain 2, 6 and 6 at 5.59, 5.70 and 5.33 px. The 5 or 5.5 px square pitch fits less well than the current 5.92 × 5.83 px. |
| live-021 | .264/.266 | .264/.266 | .261/.246 | .253/.242 | **Raters wrong on y.** X includes 5 intervals at 9.00 px and 3 at 9.14 px. Y includes 4 at 10.30, 4 at 9.36 and 3 at 9.63 px. The current 9.66 px and reference 9.75 px y pitches fit better than 9 px. |
| live-024 | .243/.246 | .227/.268 | .230/.232 | .230/.226 | **Undecidable.** Two x intervals average 22.94 px in one region and 20.18 px in another. Five y intervals average 21.03 px. The rater and engine disagree, but the x evidence overlaps and the regional y spread leaves the canvas count unresolved. |
| live2-013 | .276/.272 | .248/.250 | .233/.235 | .233/.235 | **Undecidable as a canvas count.** X runs of 6, 7 and 4 intervals average 12.34, 11.81 and 12.05 px. Y contains a 4-interval run averaging 5.94 px, with visible half-height rows. The 12 px lattice omits those rows in that region. The strong coarse x rhythm and mixed y evidence leave a uniform 6 px square lattice unconfirmed. |
| live2-028 | .270/.269 | .269/.280 | .237/.248 | .237/.247 | **Raters wrong on the dominant pitch.** X runs of 7, 4 and 6 intervals average 9.46, 9.60 and 9.67 px. Y runs of 3, 3 and 12 average 10.13, 10.28 and 10.11 px. Finer detail exists locally, while the coarse lattice fits both axes across regions. |
| live2-029 | .231/.258 | .243/.259 | .234/.250 | .231/.237 | **Previous engine wrong.** The current engine recovers a lattice compatible with the existing ratings. Five x steps average 16.19 px and two y runs of 6 and 3 steps average 17.13 and 15.27 px. The exact y count remains uncertain. |
| live2-032 | .263/.253 | .263/.253 | .252/.242 | .267/.253 | **Undecidable as a canvas count.** X has runs of 5 and 3 at 13.99 and 16.73 px. Y has runs of 5 and 3 at 13.59 and 14.65 px. A central staircase drifts across the 16 px engine cuts. Applying the raters' 12.5 px pitch globally increases the regional residual on both axes. |
| live2-033 | .234/.192 | .234/.192 | .200/.194 | .234/.192 | **Undecidable as a canvas count.** X includes 3 intervals at 15.66 px and one at 17.21 px. Y includes 7 intervals at 16.42 px and 2 at 18.46 px. The current x pitch fits much better than a square 16 px grid, while both y pitches fit about equally. |
| live2-040 | .270/.239 | .275/.250 | .257/.229 | .251/.229 | **Raters wrong on the dominant pitch.** X runs of 22, 8 and 16 intervals average 10.53, 9.98 and 10.17 px. Y runs of 9, 7 and 9 average 9.88, 10.31 and 10.18 px. The current and reference pitches fit better on both axes. |

## Cut quality on rater-agreeing images

**OBSERVED, local-only, not rights-cleared.** The overlay sheet is retained locally. Each row shows three source and overlay pairs with cyan global or band-local cuts. Rows are ordered by the greater of the two axes' contrast-weighted shares of edges farther than 0.30 cells from a recovered cut.

| Sheet row | Image | Farther than 0.30 cells, x/y | Observed issue |
| ---: | --- | --- | --- |
| 1 | live2-015 | 33.6% / 30.0% | Bent cuts and changes in local step size across a textured silhouette. |
| 2 | live-007 | 13.4% / 30.8% | Y phase drifts across clean red stair steps while adjacent x cuts track many vertical edges. |
| 3 | live-005 | 25.8% / 24.8% | Cuts bisect bright columns near the middle and miss outer features. The first global x cell is 1.39× the nominal pitch. |
| 4 | live-023 | 25.8% / 19.7% | The global lattice misses visible steps in some regions despite accepted drift evidence at the same count. |
| 5 | live2-024 | 24.7% / 18.0% | Local x misalignment and a first global y cell of 0.55× nominal pitch. |

The measured global cut widths in these five have no intervals shorter than half or longer than one and a half nominal cells. Border phase and local drift are visible, and the edge metric alone cannot establish a doubled or missing row. Three already use band-local cuts. For live-023, the weak-grid agreement branch chooses global cuts over accepted drift cuts.

## Experiments and gates

**CODE-DERIVED.** The strip-phase trial removed the early return for class grid and relaxed the canvas-phase, score and margin gates. The accepted-drift trial used the band-local result on weak auto suggestions even when the earlier counts were close. Both were temporary runtime variants.

**OBSERVED, local-only, not rights-cleared.** The strip trial changed 12 of 64 current development suggestions. It moved live2-033 from 86 × 60 to 86 × 64 and left live-024 and live2-032 unchanged. It also moved live-006 from 68 × 97 to 63 × 92, away from both raters and the reference's 67 × 96.

The drift trial changed cuts on eight development images and changed counts on three. Actual-cut RMS for live-023 improved from .239/.219 to .174/.168. Live-024 moved from 58 × 55 to 57 × 55, with RMS .223/.201 to .223/.188. Live2-011 moved from 147 × 145 to 147 × 147 and its x/y residual changed from .241/.153 to .159/.158. The drift trial therefore introduced a y-axis regression on development.

**OBSERVED, procedural.** The replay used the reference-bench fixture and option generation, Pixilate's normal analysis and known-size conversion, and the benchmark's continuous controls. Historical reference results supplied the comparison counts for the local corpus.

| Seeds | Current exact | Strip trial exact | Strip losses / gains | Continuous claims, current / strip |
| --- | ---: | ---: | ---: | ---: |
| 1–3 | 215/252 | 218/252 | 4 / 7 | 1 / 1 |
| 101–103 | 222/252 | 221/252 | 3 / 2 | 0 / 0 |
| 911–913 | 214/252 | 219/252 | 3 / 8 | 1 / 1 |

Strip losses by fixture and seed were icon drift (1, 911, 912), sparks bilinear (1, 101, 102, 103), tile bicubic (2), sparks bicubic (3), and icon combined (911). Two known-size conversions increased mean OKLab error by more than 0.0001, 1bit combined at seed 1 (+0.000191) and UI blur at seed 103 (+0.000269). The drift trial matched all three baseline exact totals and each continuous claim count, with zero lost exact sizes and no increase above 0.0001 in any known-size conversion.

**OBSERVED, local-only, not rights-cleared.** The shared-host timing used eight decoded development images and warm runs, in baseline–strip–strip–baseline order followed by the drift trial. Median elapsed analysis for an eight-image pass was 2.17 s current, 2.75 s strip (+27%), and 2.00 s drift (−8%). Decode and process startup were excluded. The strip trial exceeded the 10% timing limit.

**VERIFIED.** The retained engine passed the full prototype and app test suites, both type checks, and the committed and local showcase ratchets. The retained revision was replayed once on the 32-image validation split after the development decision. All 32 historical classes and suggestions matched, including the four existing rater disagreements (15/19 agreement).

No engine change was accepted. The next experiment supported by the overlay evidence is to compare accepted band-local and global cuts at identical counts with region-held-out seam residuals, so a phase correction cannot silently add or remove rows.

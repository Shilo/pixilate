# Multi-engine style judge

Last reviewed: 2026-12-13.

Purpose: one reproducible command that scores every editor style an engine returns, on one deterministic
corpus, and compares engine versions side by side. It exists so a style change (a branch, a worktree or a
past revision) can be judged per case, not by eyeballing one output. It is a research harness, not a
quality gate, and it changes no engine code.

Companion script: [`prototype/scripts/style-judge.mjs`](../../prototype/scripts/style-judge.mjs).
Related: [pixel-art quality metrics](../research-spikes/evaluation/pixel-art-quality-metrics.md),
[benchmark methodology](../research-spikes/evaluation/benchmark-methodology.md),
[prototype v1 test results](./prototype-v1-test-results.md).

## Evidence class

| Item | Value |
|---|---|
| Class | Exploratory, in-sample for the tuning seeds; a separate holdout seed range is supported and was run |
| Code revision | Harness: this branch (`test(engine): add multi-engine style judge`). Engines compared: `current` = `719a31f` (engine `0.14.10`, constants 40) and `old` = `887e3e3` (engine `0.14.6`, constants 36) |
| Toolchain | Node 24.22.1 (repo target), 8 worker processes at below-normal priority |
| Labels | VERIFIED, CODE-DERIVED, OBSERVED, INFERRED, UNKNOWN as in the [research index](../research-spikes/README.md#how-to-read-the-evidence) |

The harness and the synthetic corpus are deterministic and reproducible from the repository
(CODE-DERIVED). Every number below was measured by the run described here (OBSERVED). Numbers that
include the gitignored local corpus (style-study images, showcase crops, app samples) are **OBSERVED,
local-only, not rights-cleared**: they cannot be reproduced from a clone and back no public claim.
Local-only material is never copied, named or committed; the report in `.local/` is machine-local.

## Usage

Run from `prototype/`. Every engine root is passed as an argument, so the same judge scores a branch in
another worktree, a past git revision, or a path.

```sh
node scripts/style-judge.mjs \
  --engine current=. \
  --engine old=git:887e3e3 \
  --engine cand=/path/to/other/worktree/prototype \
  [--suite all|gt|raster] [--seeds N] [--holdout] [--jobs 8] [--out DIR] \
  [--reference NAME] [--quick] [--no-sheets] [--max-cases N]
```

- `--engine NAME=SPEC`: `SPEC` is a path to a `prototype/` directory (or the repo root containing one) or
  `git:REV` (that revision's core modules loaded through `git show`). Repeatable; names must be unique.
- `--reference NAME`: the engine wins/ties/losses compare against (default `old`, else the first engine).
- `--suite`: `all` (default), `gt` (synthetic ground truth) or `raster` (no ground truth).
- `--seeds N`: tuning seeds (default 12) or holdout seeds (default 8) with `--holdout`. The two seed
  ranges never overlap (tuning starts at 101, holdout at 9001), so a gain that only exists on the tuning
  seeds is visible.
- `--jobs N`: worker processes, capped at 8; every process runs at `PRIORITY_BELOW_NORMAL`.
- `--quick`: a small smoke corpus (3 seeds, shorter config windows, 12 style-study images, sizes
  16/32/64) for a quick check of a branch.
- `--out DIR`: default `<repo>/.local/style-judge/` (gitignored, wiped at the start of a run).

Local-only corpus roots: set `PIXILATE_LOCAL` to the machine's local material root (default
`<repo>/.local/`), or pass `--style-dir`, `--showcase-dir` and `--samples-dir`. The defaults are never
written to tracked files.

Outputs, all under `--out`:

| File | Contents |
|---|---|
| `results.json` | engine metadata (version, constants, git revision), corpus counts, per-style aggregates, per-suite wins/ties/losses with the worst 20 losses per style, distinctness, sheet list |
| `cases.jsonl` | one compact row per case: per-engine `ids`, recommendations, CPU ms, per-style metrics, output hashes, pairwise style distances |
| `summary.md` | the same tables in markdown (generated) |
| `sheets/*.png` | side-by-side, nearest-enlarged grids: row 0 input, row 1 truth or area-average reference, then one row per engine; `sheets/index.md` maps files to cases and rows |

Exit codes: 0 success; 1 an unexpected error (the message is printed); 2 a bad `--suite`; 3 a worker
could not load an engine; 4 at least one engine failed to load in the main process (the run still
completes for the others).

## Corpus

Ground truth (gt): true low-res sprites are degraded like AI or raster output with the existing
`test/synth.js` generator, then converted back to the known target. Sprites: the committed procedural
fixtures (character blob, opaque tile, icon, 1-bit rules, sparse sparks, UI frame) plus seeded sprites
authored in the judge for features the fixtures do not cover: 5×7 lettering, 1-px rules and diagonals
with deliberate 1-px gaps, curves, dots and eye-like high-contrast singles, multicolour bands, flat
shapes. When the gitignored showcase crops are present they are added as local-only GT sprites with a
smaller canvas budget.

Degradations per sprite come from a seeded window over 23 configs: integer upscales 2×/3×/4×/6×/8×/12×,
non-integer 2.37×/3.5×/5.6×, sub-cell phase shift, light and heavy blur, JPEG block noise, colour noise,
palette drift, mixel detail, drift, soft alpha and its eroded variant, bilinear and noisy-bilinear smooth
upscales, opaque and transparent GPT-like renders, and a `native` config (the degraded input is already
at the target size, which is also the only place Original is a real target-sized style).

Raster (no ground truth): every PNG under the local style-study folder, the showcase folder and
`app/public/samples`, at 16/24/32/48/64 px with proportional height. The reference for the metrics is an
area-average downsample with binary alpha, computed by the harness (independent of any engine).

Tuning run (reported below): 3760 cases — gt 3361 (12 seeds), raster 399 (58 style-study images × 5
sizes, 18 showcase files × up to 5, 4 app samples × 5). Holdout run: 2643 cases — gt 2244 (8 seeds),
same raster 399. The raster corpus is fixed images, so it does not change with `--holdout`.

## Metrics

Every style the engine returns is scored at the same target: Original, Nearest, Faithful (`grid`), Clean,
Smooth and any extra id a future engine adds (unknown ids are handled generically; a style an engine does
not return shows a 0-case row and no wins). Original is the unchanged source, so it is scored only on the
`native` configs.

Ground truth (per case and style):

| Metric | Definition |
|---|---|
| `emSnap` | palette-snapped exact match on the opaque union (each output colour moved to the nearest GT palette colour within 0.05 if close) |
| `emOpaque`, `emAll` | exact-RGB match on the opaque union / on all pixels (`scoreCase` G1) |
| `wrong` | opaque-union pixels whose exact RGB differs from the truth |
| `de` | mean OKLab error over the opaque union; an alpha mismatch costs 1 (`scoreCase` G2) |
| `iou`, `f1` | silhouette IoU on binary alpha, edge F1 at tolerance 1 |
| `g8` | small-feature recall: thin strokes, orphans, dither (`scoreCase` G8) |
| `blank` | output fully transparent, or a single colour when the truth has more than one |
| `cc` | silhouette connected-component count delta (output − truth) |
| `ep`, `gap`, `dot` | share of GT 1-px stroke endpoints, deliberate 1-px gaps and high-contrast single pixels (eyes/dots) that survive with their palette colour (gap: the gap is still a break) |
| `k` | output palette size |
| `vd` | percent of pixels whose OKLab distance from the reference engine's output exceeds 0.05 |

**Phase tolerance (added 2026-12-14).** Sometimes `test/synth.js` puts an axis's lattice phase within 0.05 of half a cell (`truth.phaseAmbiguous`). The two edge slivers are then equal, and a one-cell shift of the whole axis reads the source equally well. The bench has always accepted that shift (`scoreCase` with `truth`, `test/metrics.js`), and the judge now does the same.

- **How it scores.** Each ground-truth style is scored against the truth shifted by −1, 0 or +1 cell on each ambiguous axis. The alignment with the best snapped exact match wins, and every metric uses it, including `wrong`, endpoints, gaps and dots. The case row records it as `shift`.
- **Scope.** Unshifted alignment is always a candidate, so the tolerance never lowers a score. It changes nothing on an axis that isn't ambiguous.
- **Measured effect.** OBSERVED, procedural plus local-only fixtures, not rights-cleared. Main `ec16761` and `887e3e3` were each scored with and without the tolerance.
  - On tuning, 143 of 3,361 cases have at least one shifted style row. For main: Nearest 113, Original 46, Faithful 45, Clean 45, Smooth 38.
  - On held-out data, 163 of 2,244 cases have a shifted row.
- **Verdict changes between the two engines** (the tolerance reclassifies these and nothing else):
  - Tuning, `skill32/mixel-detail/s111`: Clean and the recommended style go from a tie to a win for main.
  - Held-out, `vxace-side/jpeg-heavy/s9002`: Clean goes from a tie to a win.
  - Held-out, `gen-letters/soft-erode/s9006`: Clean goes from a win to a loss on exact match. It stays a D40 gain for main (snapped exact match 0.500 against 0.466).
  - No D40 verdict changes.

Results recorded before that date were scored without the tolerance.

Raster (per case and style):

| Metric | Definition |
|---|---|
| `de` | mean OKLab error against the area-average reference; an alpha mismatch costs 1 |
| `surv` | share of small high-contrast reference features (local contrast > 0.06, components ≤ 4 px) still locally contrasted in the output (> 0.03) |
| `iou` | silhouette IoU on binary alpha against the reference |
| `orph` | noise-orphan count (`orphans.js` Q4) |
| `pal`, `crisp` | palette size; share of opaque 4-neighbour pairs with identical RGBA (edge crispness) |
| `blank` | output fully transparent |

Distinctness: for every trial, pairwise percent of union-opaque pixels differing by more than 0.05 OKLab
between the styles the engine returned, plus the share of trials where every pair differs somewhere and
the share where every pair differs in at least 1 % of pixels.

Wins/ties/losses: per suite, per style, per case, an engine is compared with the reference engine
lexicographically — gt: `emSnap`, then IoU, then mean ΔE; raster: `0.5·(1 − min(1, ΔE/0.15)) + 0.5·feature
survival`, then ΔE. A difference within 0.002 is a tie, so sub-pixel noise does not create wins; the
`changed` count (same-case output SHA-256) reports those cases separately. The raster score is a proxy,
not ground truth: it rewards agreeing with the area average and keeping small features, and it does not
judge aesthetics.

`ms/call` is the CPU time (user + system) of one `editorCandidates` call, which computes every style from
one shared analysis; per-style times are not separable. CPU time is used because the machine can be
shared and wall time then inflates unpredictably.

## Results

Run: 2026-12-13, tuning seeds 101–112, 3760 cases, 2 engines. 218–454 s wall with 8 jobs across repeated
runs (about 9 CPU-min of engine calls); the spread is other work on the same machine, and the slowest run
took 670 s. Holdout (9001–9008, 2643 cases): 188 s wall, 6.4 CPU-min.

All numbers below are OBSERVED, local-only, not rights-cleared (they include local style-study and
showcase images). In a fresh clone the gt suite still runs on the committed procedural sprites, but its
numbers differ from these; reproduce publicly only with a gt-only run that has no local material.

### Ground-truth fidelity (current; 3361 cases per style, Original 290)

| Style | emSnap | emOpaque | mean ΔE | IoU | edgeF1 | g8 | blank | endpoint | gap | dot | ms/call |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Original (identity control) | 0.795 | 0.024 | 0.031 | 1.000 | 0.602 | 0.698 | 0.0 % | 71.6 % | 100 % | 65.3 % | 57 |
| Nearest | 0.618 | 0.406 | 0.285 | 0.741 | 0.748 | 0.589 | 0.03 % | 56.0 % | 85.3 % | 48.8 % | 73 |
| Faithful (`grid`) | 0.844 | 0.489 | 0.084 | 0.928 | 0.951 | 0.856 | 0.98 % | 85.8 % | 95.0 % | 81.3 % | 73 |
| Clean | 0.840 | 0.487 | 0.088 | 0.926 | 0.948 | 0.850 | 1.16 % | 85.4 % | 94.4 % | 78.1 % | 73 |
| Smooth | 0.791 | 0.429 | 0.105 | 0.911 | 0.930 | 0.821 | 0.12 % | 80.0 % | 94.1 % | 73.1 % | 73 |

The 0.14.6 engine produces the same values to five decimals on every gt style.

### Raster reduction (no ground truth; 399 cases per style; reference = area average)

| Style | ΔE vs ref | feature survival | IoU | noise orphans | palette | crispness | blank | ms/call |
|---|---|---|---|---|---|---|---|---|
| Nearest | 0.1300 | 77.1 % | 0.943 | 157.1 | 1000.0 | 0.090 | 0.0 % | 96 |
| Faithful (`grid`) | 0.1238 | 92.3 % | 0.949 | 80.0 | 25.7 | 0.505 | 0.0 % | 96 |
| Clean | 0.1374 | 83.5 % | 0.948 | 12.3 | 22.1 | 0.603 | 0.0 % | 96 |
| Smooth | 0.1307 | 93.7 % | 0.945 | 90.3 | 34.7 | 0.467 | 0.0 % | 96 |

### current vs `887e3e3`

| Suite | Style | W / T / L | Outputs changed |
|---|---|---|---|
| gt | Original, Nearest, Faithful, Smooth | 0 / n / 0 | 0 / 3361 |
| gt | Clean | 0 / 3361 / 0 | 1 / 3361 |
| raster | Nearest, Faithful, Smooth | 0 / n / 0 | 0 / 399 |
| raster | Clean | 3 / 396 / 0 | 47 / 399 |

Holdout repeats the raster outcome exactly (3/396/0, 47 changed) because those are fixed images; the one
changed gt case does not recur under the holdout seeds, so gt Clean is unchanged there (0/W, 0/L).

Reading: the engine changes between `887e3e3` (0.14.6) and `719a31f` (0.14.10) affect Clean only. 48 of 3760 case/style
outputs change (1 gt case, 47 raster cases); the mean visual difference on the changed raster cases is
0.10 % of pixels (largest 0.77 %). The raster Clean aggregate improves by 0.00001 mean ΔE and 0.004
percentage points of feature survival — inside the 0.002 tie band except on 3 cases, and no case is worse
under the decision rule. Every other style is byte-identical. This is a small, targeted change; the
harness's sensitivity is visible in the `changed` column, which catches pixels the aggregates round away.

### Distinctness (styles returned by one engine)

`current`, 3760 trials: mean pairwise difference 15.4 %; all pairs differ somewhere in 887 trials
(23.6 %); all pairs differ in ≥ 1 % of pixels in 640 trials (17.0 %).

| Style pair | Mean % pixels differing |
|---|---|
| Nearest vs Smooth | 38.0 |
| Clean vs Nearest | 37.2 |
| Faithful vs Nearest | 37.1 |
| Clean vs Smooth | 13.2 |
| Faithful vs Smooth | 11.9 |
| Clean vs Original | 9.8 |
| Faithful vs Original | 9.0 |
| Smooth vs Original | 3.0 |
| Clean vs Faithful | 2.6 |
| Nearest vs Original | 0.0 |

Clean and Faithful are nearly the same image on most cases (2.6 % mean difference), which matches the
engine's recommendation rule: Clean is only recommended on a light touch or a noisy grid. Nearest equals
Original on the native configs by construction.

## Findings

- **The 0.14.6 → 0.14.10 changes are Clean-only and small (VERIFIED for the compared revisions;
  OBSERVED on this corpus).** 48 / 3760 outputs differ, all Clean; no style loses; 3 raster Clean cases
  win. If a branch is expected to change Faithful or Smooth, this judge would show it as a zero-change
  result.
- **Blank outputs exist before and after (OBSERVED, local-only).** 33 / 3361 Faithful outputs (0.98 %)
  and 39 / 3361 Clean outputs (1.16 %) are fully transparent or a single colour while the truth has more
  colours; both revisions produce the same counts. They concentrate in specific strata: `soft-erode` (the
  eroded alpha matte; 16 of the 39 Clean blanks), `native` (8, mostly 1-px curves and sparse sparks) and
  `soft-alpha` (6), with the rest spread over non-integer upscales, JPEG and noisy smooth upscales. This
  is engine behaviour the judge surfaces; it was not changed here and is worth a separate look (INFERRED
  impact, not measured).
- **Follow-up, engine 0.14.14 (VERIFIED on this judge, tuning and holdout).** [Decision D79](../planning/prototype-algorithm-design.md#deviations)
  renders a blank grid or Clean style on the raster route. On the same corpus the counts fall from
  33 and 39 to 0 and 0 on the tuning seeds (33 and 39 wins, no losses), and from 28 and 29 to 2 and 2 on
  the holdout seeds (24/2218/2 and 26/2215/3; every holdout loss was a blank before). The two remaining
  holdout blanks are `gen-letters/soft-erode/s9002` and `proc-sparks/soft-erode/s9001`, where the raster
  route is blank too. The corpus and seed windows of that follow-up run may differ slightly from the
  run above (it came from a different checkout), so compare the before and after counts inside one run.
- **Naive reductions are visibly weaker than the styles, as expected (OBSERVED).** Nearest has the
  lowest palette discipline (mean palette 1000 on raster targets) and the lowest feature survival
  (77.1 %); Faithful has the best raster ΔE (0.1238) and Clean the fewest noise orphans (12.3) but a
  higher ΔE (0.1374), consistent with cleanup removing small detail.

## Limitations

- **No rights-cleared raster corpus.** The raster half depends on gitignored local material; in a fresh
  clone the raster suite is simply empty (the corpus counts show gt only) and only the gt suite runs.
  Public comparisons should use gt-only numbers on the committed procedural sprites.
- **Raster quality is a proxy.** The area-average reference and the feature-survival test reward
  agreement and kept small features, not taste. Use the sheets for judgement, the numbers for triage.
- **The tie band hides small changes.** 0.002 on `emSnap` or on the raster score is about one pixel on a
  30 px sprite; read `changed` and `vd` together with the means.
- **Runtime depends on the machine.** The same corpus took 218–670 s wall across runs; CPU time per call
  was stable (about 73 ms for a gt case and 96 ms for a raster case, both engines included). Four other
  agents were running on the same box during the slower runs.
- **Holdout covers synthetic seeds only.** Raster cases are fixed images, so `--holdout` cannot vary
  them; it confirms gt-side stability only.
- **Cross-checkout engines.** An engine root from another worktree is imported in-process; if that
  checkout needs packages missing from its `node_modules`, loading fails and the run reports the error
  (`engine load failed`, exit 3). Engines are expected to be pure (no module-level state); the harness
  cannot detect a candidate that violates that.
- **Original is an identity control, not a candidate.** It is scored only where the target equals the
  source, so its row must not be read as a style quality.
- **No human panel, no confidence intervals.** Cases share sprites and degradation families and are not
  independent; the counts are descriptive.

## Reproduction

```sh
cd prototype
PIXILATE_LOCAL=<local-only corpus root> node scripts/style-judge.mjs \
  --engine current=. --engine old=git:887e3e3 --jobs 8 --out <local-only output dir>
PIXILATE_LOCAL=<local-only corpus root> node scripts/style-judge.mjs \
  --engine current=. --engine old=git:887e3e3 --jobs 8 --holdout --out <local-only holdout dir>
```

The `summary.md` written by the run holds the same tables as above, with the per-group case counts and
the worst 20 losses per style; `sheets/index.md` maps each sheet to its case, style and row legend.

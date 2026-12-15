# Algorithm testing to-do

Last reviewed: 2026-10-21.

Purpose: one checklist for proving that the [prototype](../../prototype/README.md) turns any AI-generated "pixel art" into crisp, proper pixel art at the exact requested size: no mixels, unwanted artifacts, jagged lines, orphan pixels, poor shading or broken silhouettes. Items marked **[Human]** are for the owner, using live images from ChatGPT/GPT Image, Gemini, PixelLab and other generators. Items marked **[Agent]** are algorithm and tooling work for coding agents. Thresholds are PROVISIONAL until calibrated under the [benchmark methodology](../research-spikes/evaluation/benchmark-methodology.md); the metric definitions are in [pixel-art quality metrics](../research-spikes/evaluation/pixel-art-quality-metrics.md).

Rights and privacy: live AI images and their outputs stay in the gitignored `.local/` folder under opaque IDs (`live-001`, `live-002`, …). Do not commit them, their prompts or account details; generator output terms are not rights-cleared for this public repository. Results enter tracked docs only as aggregate, labelled "OBSERVED, local-only, not rights-cleared".

## Definition of "acceptable"

An output **fails** on any of these hard checks:

- Wrong size: output is not exactly the requested W×H.
- Semi-transparent pixels: alpha is not binary (only 0 or 255).
- Mixels (Q13): a visible upscaled block or duplicated row/column inside the output.
- Palette over cap: more colours than requested, when a count was set.
- Non-deterministic: converting the same file with the same options twice gives a different canonical hash.
- Missing feature: a subject element obvious in the source (eyes, outline, weapon, hand, text stroke) is absent or cut in two.

If there is no hard fail, score the **recommended** candidate 1–5 on each criterion below:

| Criterion | 5 means | Related metric |
|---|---|---|
| Silhouette | Shape reads instantly at 1×; no ragged or bitten edges | Q11, G7 |
| Outline | Continuous, one consistent pixel thick where the art has an outline | Q11, Q7 |
| Clean regions | Flat colour areas with no speckle or orphan pixels | Q4, Q5 |
| Line quality | Diagonals and curves step regularly; no jaggies or L-corner doubles | Q6, Q7 |
| Shading | Clear ramps; no banding, pillow shading or muddy blends | Q8, Q9, Q10 |
| Palette | Small, coherent colours with no near-duplicates | Q3 |
| Readability | Face, eyes, key details still read at the target size | Q14, G8 |
| Faithfulness | Recognisably the same subject, pose and colours as the source | S3 |

**Pass:** no hard fail, and every criterion ≥ 4. **Usable with one click:** the recommended candidate fails, but another candidate (grid, clean or smooth) passes; record which.

**v1 target (PROVISIONAL):** at least 80 % of live images pass at targets of 32 px and above, at least 60 % at 16–24 px, and every failure has a recorded failure mode.

## 1. Setup

- [ ] [Human] Install and start the prototype: `cd prototype && npm ci && npm run dev`, then open the printed local URL.
- [ ] [Human] Create the folder `.local/live/` for input images. `node scripts/live-batch.mjs` (run from `prototype/`) creates `.local/live-out/` with outputs, one contact sheet per image and a pre-filled `results-log.md`.
- [ ] [Human] Confirm the baseline works: `cd prototype && npm test` passes with 0 failures.

## 2. Collect live AI images

Name each file by opaque ID only (`live-001.png`, …) and record its generator and category in the log.

For each generator below, collect at least one image in each category, about 10–15 images per generator.

- [ ] [Human] **ChatGPT / GPT Image:** download the original PNG (do not screenshot). If you have API access, also request a few with a transparent background: GPT Image API output can now be truly transparent, probably with soft edges, which no local sample covers yet.
- [ ] [Human] **Gemini (Nano Banana):** download the original.
- [ ] [Human] **PixelLab:** download the original. PixelLab output is usually true pixel art already; use it for the round-trip checks in §6.
- [ ] [Human] **Grok, Midjourney, Flux / Stable Diffusion** (optional): these are the generators with no sample yet.
- [ ] [Human] **Re-saved copy:** for 3 images per generator, also save a screenshot or JPEG re-save, so metadata is stripped and JPEG artifacts are present.

Categories, with prompts written as a typical user would:

- [ ] Single character sprite, "32x32 pixel art" requested, plain background.
- [ ] Single character sprite, "64x64 pixel art, transparent background". Many generators paint a fake checkerboard; keep it.
- [ ] Item or icon, "16x16 pixel art icon".
- [ ] Sprite sheet or multiple objects in one image.
- [ ] Tile or tileset, "seamless 32x32 pixel art tile".
- [ ] Scene or background, "pixel art landscape, 320x180".
- [ ] UI element or text, for example a pixel-art button or logo with letters.
- [ ] 1-bit or limited palette, for example "1-bit pixel art" or "4-colour Game Boy palette".
- [ ] Art with dithering, glow, soft shadows or gradient shading.
- [ ] Very small details: thin weapon, antennae, sparks, eyes.
- [ ] Pixel art that was smoothly upscaled (bilinear or bicubic), for example a sprite re-posted at a larger size or resized in an editor without nearest-neighbour. Note the original size if known.
- [ ] Non-square request, for example "48x32 pixel art".
- [ ] A clearly non-pixel painting (negative control). It should be reported as no grid and converted approximately.

## 3. Run every image

Fast path: put the images in `.local/live/` and run `cd prototype && node scripts/live-batch.mjs`. It converts each image at its suggested size and at 64, 48, 32 and 16 px, in two option sets (engine defaults, and "sprite" = background auto + Trim). It scores every candidate with the hard checks, verifies the recommended output repeats byte-for-byte, and writes contact sheets plus `results-log.md` with the automatic flags filled in. You then score the rubric columns from the sheets. Use the browser steps below for anything the batch does not cover (non-square sizes, colour caps, key-colour background, manual period). Score any single output with `node scripts/score.mjs <file.png> --target WxH [--colors N]`.

Do these steps for each image.

- [ ] [Human] Load the image. Before entering a size, note what the report shows:
  - grid class and confidence;
  - suggested size;
  - ambiguity;
  - generator guess (labelled "file metadata claims").
- [ ] [Human] Click "Use detected size" and convert. Native-size output should be the cleanest: score it.
- [ ] [Human] Convert at the size you originally asked the generator for, for example 32×32. This is the main test.
- [ ] [Human] Also convert at:
  - 64×64, 48×48, 32×32 and 16×16;
  - one non-square size, for example 48×32;
  - for scenes, 160×90 and 320×180.
- [ ] [Human] For each conversion, compare the grid, clean and smooth candidates.
  - Record the recommended candidate and the best candidate.
  - Note whether they differ.
  - Check "Grid used" for extra evidence lines: "smooth-upscale fallback", "cell deconvolution" and "octave lock" show which new path ran. Note them in the log when an output looks wrong.
- [ ] [Human] For sprites on a plain or checkerboard background, tick "sprite on a plain background" (background auto + Trim in one click) and compare against the defaults. Record whether the shortcut helps.
- [ ] [Human] Under Custom, try each of these once per image:
  - Trim on with fit contain;
  - background auto, on images with a plain or checkerboard background;
  - colours 8 and 16;
  - route raster versus grid.
- [ ] [Human] Download the chosen output and its ×N upscale into `.local/live-out/` as `live-001-32x32-clean.png`, and so on.
- [ ] [Human] Score each output with the hard checks and the rubric, and log it.

## 4. Edge cases

- [ ] [Human] A JPEG or screenshot of a gridded image: are JPEG block artifacts mistaken for the grid? Check the grid evidence lines.
- [ ] [Human] An image with a visible generator watermark: is the corner masked from analysis and left unaltered?
- [ ] [Human] A painted checkerboard "transparent" background: is it removed with background auto, without eating white or grey subject parts?
- [ ] [Human] A sprite touching the image border: background auto should refuse, with the reason shown.
- [ ] [Human] A 256×256 input and a 2048×2048 input: both convert in a few seconds, and nothing is cut off.
- [ ] [Human] A target above 1024, or an input over 16.7 MP: expect a clear typed error, not a hang. 1024 itself is valid and must convert.
- [ ] [Human] An empty or fully transparent image with Trim on: expect "empty-visible-region".
- [ ] [Human] An animated GIF/WebP: expect a first-frame warning.
- [ ] [Human] A phone photo with EXIF rotation, saved as JPEG: is the output upright?

## 5. Determinism

- [ ] [Human] Convert the same file twice with the same options: the canonical hash is identical.
- [ ] [Human] Convert the same file in Chrome, Firefox and Safari (and Edge if available): record the hashes. Any difference is a bug; report it with the browser versions.
- [ ] [Human] Convert a PNG and its re-saved JPEG: the outputs may differ, but both should pass.

## 6. PixelLab round trips (ground truth)

PixelLab outputs true pixel art at a chosen size, so it can serve as known-good ground truth.

- [ ] [Human] Generate a native 32×32 or 64×64 sprite in PixelLab. Make a 1024×1024 copy with nearest-neighbour scaling, for example in Aseprite or an image editor.
  - Converting it back at the original size must reproduce the sprite exactly (G-EXACT).
- [ ] [Human] Make the same 1024×1024 copy with bilinear or bicubic scaling, and convert it back.
  - The report should show "smooth-upscale fallback" and the native size.
  - Count the pixels that differ from the original. Expect most pixels within a small colour error (about 95 % or more within 12/255 on the local round trips), not an exact match: close true colours are still merged by the palette stage.
  - Also try a small factor such as ×3. It is below the method's floor and may get worse, which is a known limitation.
- [ ] [Human] Give the PixelLab sprite to ChatGPT or Gemini as a reference, and ask for "this exact character as HD pixel art".
  - Convert the HD result at the sprite's size.
  - Compare the output with the PixelLab original (closeness, not exactness).
- [ ] [Human] Keep PixelLab comparisons private. Never publish one tool's output scored against another's: methodology §12 requires recorded capture conditions.

## 7. Report back

- [ ] [Human] After each batch of about 20 images, tell the agent:
  - the path `.local/live-tests.md`;
  - the five worst outputs (IDs and sizes);
  - the most common failure mode.
- [ ] [Human] Mark failing images that should become permanent local regression cases.

## 8. Algorithm work

Each item is linked to the open questions in the [design](prototype-algorithm-design.md#open-questions-and-next-experiments) and the [session findings](session-findings-2026-10-21.md#ranked-next-steps). For every behaviour change, add a Deviations row with evidence.

- [x] [Agent] `scripts/score.mjs <output.png> [--target WxH] [--colors N] [--json]` (2026-10-20). It prints the hard checks (size, binary alpha, mixels via Q13, palette cap) and the intrinsic metrics from `test/metrics.js` (colours, near-duplicates, orphans by class, L-corner doubles, islands, pinholes). Thresholds are the provisional defaults. The noise-orphan flag fires on most real native outputs, so calibrate it against the live rubric scores. Not done: source-referenced faithfulness and showing the numbers in the UI.
- [x] [Agent] `scripts/live-batch.mjs` (2026-10-20). It covers §3 in one command, including the determinism check (3 local samples × 2 modes × 5 sizes in about 26 s).
- [ ] [Agent] **Calibrate the automatic flags** once the first live batch has rubric scores: set the noise-orphan and L-corner ceilings from outputs the human rated 4 or higher.
- [x] [Agent] **Smooth-upscale detection** (2026-10-20; design D37–D41). Committed smooth-upscale fixtures and gate G-SMOOTH, a second-difference fallback, and cell deconvolution on its lattices. Local PixelLab bilinear round trips: lattice found in 8 of 8 (was 1 of 8), and after deconvolution a median 97.3 % of opaque pixels within 12/255. See [test results](../reviews/prototype-v1-test-results.md#2026-10-20-round).
- [x] [Agent] **Mixel stratum: find the cause** (2026-10-20; D46). Forcing true lattices left M unchanged, and centre-weighted colour estimators scored lower, so the gap to the nearest baseline is palette merging, not the cell estimate. The fix is the palette item below.
- [x] [Agent] **Palette fidelity on clean smooth upscales** (2026-10-20; D48). The `kernelRms` split gate keeps true near colours: stratum I median 0.909 → 0.957 on one seed. τ_merge 0.03 with boundary snap, neighbour smoothing and orphan reassignment was tried in round 3 and rejected (ratchets fail, real palettes +37 to +85 %), and oracle cell colours lift M by only +0.004.
- [ ] [Agent] **Stratum M gap (top priority; structural: palette discovery).** The Real-PixelArt fixed-size reference leads on M at every palette cap (`_kT` 0.872 against 0.835, unchanged in [round 5](../reviews/prototype-v1-test-results.md#round-5-2026-10-21)). Neither the merge threshold, the cell estimate nor lattice placement is the limit. Round 5 (D64): a Potts / ICM relabel on τ_merge 0.03 reached M 0.879 but failed 4 committed and 13 showcase ratchet checks and grew real palettes 23–119 %. Next: bench the unbenched lead (τ_merge 0.045 with a diagonal Potts term only; real noise −10 to −30 % in a quick check) on the held-out split.
  - Accept only if M improves, the defect ratchet holds, and real native palettes stay within +20 %.
- [x] [Agent] **Real-sample Clean noise since D52** (2026-10-21; D61). Bisected to the D52 count-DP trigger; its cells are purer and the extra "noise" is retained detail, so it was accepted. Round 5 follow-up: `gpt-forest` rose again 306 → 417 at the pitch target with the D58/D63 accent keep (INFERRED); check its contact sheet.
- [x] [Agent] **Hold-out split** (2026-10-21; [held-out validation](../reviews/prototype-v1-test-results.md#held-out-validation-2026-10-21), D63). D47–D58 re-measured on bench seeds `k` 7–9 and fresh `k` 10–12: all hold or are weaker; the D55 floor and the D58 threshold were adjusted. Keep tuning on `k` 0–2 and check on unused seeds.
- [ ] [Agent] **Missed second-difference adoptions** (D61 (2)). Exempt well-supported `d2` lattices from the seamless veto (`sparks`, `blade` `bilinear-x8.37`) after no-grid and painted-control checks (`ai-wizard` opens the gate), and fix the `mc-face64` `bicubic-x8-clean` octave lock (period 16 instead of the `d2` 64 × 64 lattice). Nearest still leads on the smooth presets given the true size.
- [ ] [Agent] **D62 reduction steps in the default output** need an owner decision (taken by the orchestrator, flagged for review).
- [ ] [Agent] **Blurred-art recommendation discriminator.** On heavily blurred pixel art (NN ×8, edge blur σ 3) the fallback fires and the recommendation flips from smooth to clean: 14 of 39 cases worse (means −0.01 to −0.04). Hypothesis: use the kernel-fit residual from `fitcells.js` to choose smooth versus clean.
- [ ] [Agent] **Bilinear ×3 scale floor.** The fallback regresses at ×3 (`local-portrait` within-12 94.4 → 85.5 %). Find the floor (by period or ramp share) below which the fallback must not fire.
- [ ] [Agent] **Wrong first-difference lattice on `proc-ui` ×4.** It blocks the fallback (the D39 replacement rule does not trigger).
- [ ] [Agent] **Seamless veto on gradient art.** Check whether the D8 step-ratio veto rejects smoothly upscaled gradient-shaded pixel art before the fallback can help.
- [x] [Agent] **Second-difference profile for `manualPeriod`** (2026-10-21; D65). A user-given period now keeps the smooth-upscale path: bilinear ×8 at the true period 0.436 → 0.952, clean bicubic 0.771 → 0.930. A user-set grid is also trusted by the recommendation (D66).
- [x] [Agent] **Retro Diffusion pixel art fixer** (2026-10-21). Research refreshed, the clean-room reference made faithful to its writeup (`_kT` 0.838 → 0.888; manual size 0.909; ours 0.978), its cell-colour rule tested on our engine and rejected (net losses, 2.5–4× slower), and its manual columns × rows idea shipped as the app's pixel-grid override (typing the true W×H fixes only 52 % of detection misses).
- [x] [Agent] **Soft-alpha stratum** (2026-10-20; D50, D51): synthetic soft-alpha presets, the Trim cell basis, and a gradient-background surface (D49). Still open: real soft model alpha from a live batch.
- [x] [Agent] **Count-constrained `lockGrid` DP and chance-corrected edge support** (2026-10-20; D52, Real-PixelArt ideas, MIT, clean-room). Native size-exact 0.739 → 0.782, false grids on no-grid seeds 1–10 5 → 1 of 40.
- [ ] [Agent] **Other detection misses:** the noisy `bicubic-x8` preset (the fallback does not fire on it; the clean bicubic preset is now recovered) still falls to the raster route, except where only one axis was misread (D102). The non-integer 1-bit case and the fractional nearest-neighbour upscale of the local building sprite are found since D52.
  - Try a calibrated grid / mixel / no-grid confidence (a-contrario test, run-length cross-check).
  - Revisit weak-grid routing with a per-image confidence test. [Switching every weak grid to raster lost detail](../reviews/style-validation.md) in both the committed and held-out sets.
- [ ] [Agent] **Recommendation on large reductions.** On real samples, Smooth beat the recommended Clean for scenes at strong reductions (`unk-dungeon` 64×48 flattened the floor texture; `gpt-forest` 96×54 broke the title text), while Clean was best for `gemini-mage` at 32×32. Decide the recommendation from evidence (ratio, texture, subject) instead of grid class alone.
  - 2026-12-14 ([review](../reviews/recommend-from-picks.md)): in the round-two blind picks both raters preferred Nearest at reductions below the lattice, largely because Faithful and Clean left empty rows or columns there. D100 fills the frame. Open: re-rate the reductions on the fresh blind line-up before changing any recommendation. A "Nearest at reductions" rule was rejected because of Nearest's palette (median 1,484 colours).
  - Done (D103): Smooth, Nearest and Bilinear fill the frame at the detected (suggested) size.
- [x] [Agent] **Weak lattice at its own size** (2026-12-14; D107). Faithful is recommended there. The style judge now applies the bench's half-cell phase tolerance ([review](../reviews/recommend-round3.md)).
- [ ] [Agent] **Half-cell border tie.** When `lockGrid` puts the phase at half a cell, the merge order decides which border sliver disappears, which can shift the output by one cell (`gen-letters/mixel-detail/s9007`). The recommendation now stays on Smooth there (D107), which also gives up cases where Faithful was right. Two edge-based tie-breaks broke the drift-heavy ratchet ([review](../reviews/recommend-round3.md#tried-and-not-shipped)).
- [ ] [Agent] **Clean at a weak grid's own size on cutouts.** On four unseen transparent pictures raters preferred Clean (4 of 8 votes) over Faithful and Smooth (2 each). Needs new data; live3 is validation only.
- [x] [Agent] **Clean over-darkens thin light features** (2026-10-20; D43). The outline rebuild skips salient ridges on thin protrusions; the `gemini-mage` staff prongs stay light at 32 px (OBSERVED, local-only, not rights-cleared, unblinded), with a few new 1-px artifacts.
- [ ] [Agent] **Eyes lost at 32 px and below.** Round 5 (D62): at 32 px eyes still read as a dark lash dash and lose the iris colour; every eye-preserving reduction candidate tried failed. Clean no longer deletes 1-px eyes at native size (D58, D63). Partly fixed (2026-10-20; D42): an orphan whose feature covers at least half of its cell is kept, which keeps the eye on `unk-coat` at 48 px. Still open: eyes that straddle output cells (best-cell coverage 0.375 at 24 px, 0.44 at 32 px; two `it.fails` fixtures marked `[open]`). A coverage threshold of 0.3 adds more than 10 % speckle on `gpt-image-like` and `mixel-detail`, so this needs a different rule, measured with G8.
- [x] [Agent] **Sprite workflow is hidden** (2026-10-20; D45). The simple view has a "sprite on a plain background" checkbox (background auto + Trim; engine defaults unchanged, `AUTO-007`), the hint reads "grid class:", and "Grid used" lists the evidence added during conversion.
- [ ] [Agent] **Large reductions (3× or more, e.g. to 16 px):** evaluate PixelOE-style outline expansion and DPID-style weighting on the reduction path.
  - Pass criterion: live 16 px pass rate improves without regressing 32 px and above.
- [ ] [Agent] **Ambiguous exact grids:** implement the owner's decision on `OD-004`: refuse, require an instructed lattice, or offer the candidates.
- [ ] [Agent] **Clean profile safety:** a diff overlay of the pixels Clean changed. A components-and-holes topology guard was measured in D55 and not added: it never differed on 422 grid recommendations.
- [ ] [Agent] **Painted checkerboards and white ink:** use the live failures from §4 to fix subject parts that share a checker colour. White-on-white sprites need an explicit key colour (round 3: background `'auto'` removes subject cells within its tolerance by design), and `proc-icon/fake-alpha` keeps a checker patch.
- [ ] [Agent] **Sprite sheets:** detect multiple objects with different grids, and either convert them per object or warn.
- [ ] [Agent] **Typed decode errors and colour profiles:** typed codes for decode failures; decide on ICC conversion versus "assumed sRGB".
- [ ] [Agent] **Turn recurring live failures into committed procedural fixtures** that reproduce the failure mode, never the private image itself, so each fix is guarded by a test.

## 9. Owner decisions that unblock testing

- [ ] [Human] Allow agents to download public, licensed sample images for the corpus: see the [sourcing plan](../research-spikes/evaluation/ai-artifact-characterization.md#4-real-sample-sourcing-plan-do-not-download-until-approved).
- [ ] [Human] Decide the ambiguous-grid policy (`OD-004`).
- [x] [Human] Declare the licence: MIT (2026-10-21, `OWN-008`).
- [ ] [Human] Decide whether Trim `{ basis: 'cells' }` becomes the grid-route default (D50; PRD §9.2 fixes τ = 0).
- [ ] [Human] Decide whether semi-transparent glow and shadow layers become an opaque ring or drop under `Binary(128)` (D51; `OWN-005`).

## App: what the owner should test

The app is live at <https://shilo.github.io/pixilate/>. Its measured state and known gaps are in the [app test results](../reviews/mvp-app-test-results.md). Live images and notes stay in `.local/` under opaque IDs, as above.

- [ ] [Human] **Run it.** Open the live app, or run `cd prototype && npm ci`, then `cd ../app && npm ci && npm run dev`. On a phone, open it over HTTPS or on `localhost` (for example through a USB port forward). A plain-HTTP LAN address converts but cannot show the hash.
- [ ] [Human] **Real phones and tablets,** in portrait and landscape. Check that Save stays reachable, the keyboard does not cover the size fields, and Share works.
- [ ] [Human] **Your own AI images** from GPT Image, Gemini, Grok and PixelLab. Note when Best is not the style you would pick.
- [ ] [Human] **The casual flow.** Drop an image, then Save, with no other step. Check whether the detected size is right.
- [ ] [Human] **Crop empty space** on transparent sprites. Check that the crop is tight, nothing is cut and the drawing keeps its size.
- [ ] [Human] **Pixel grid override.** On an image where the detected size is wrong, open **Pixel grid** under Size and match the lines to the squares. Check that the size follows, then go back with **Go back to …**.
- [ ] [Human] **Loop and magnifier.** Try styles in Loop and judge its pace. Use the magnifier with a mouse and on a phone, and check that panning, zooming and Split feel unchanged.
- [ ] [Human] **Small targets** (16–32 px). These are a known engine limit; record the failure modes.
- [ ] [Human] **Dark and light** system themes.
- [ ] [Human] **Screen-reader spot checks** (VoiceOver on iPhone, TalkBack or NVDA). Open an image, change the style and Save.

## Results log template

Copy this into `.local/live-tests.md`. Add one row per output.

| ID | Generator | Category | Source size | Suggested size | Target | Recommended | Best | Hard fail | Silhouette | Outline | Clean | Lines | Shading | Palette | Readable | Faithful | Pass | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| live-001 | gpt | sprite-32 | 1254×1254 | 126×116 | 32×32 | clean | clean | – | 4 | 5 | 4 | 4 | 4 | 5 | 3 | 4 | no | eyes merge at 32 px |

# Pixilate editor verification

**2026-12-12** · Editor work since `4a24bba` including preview and language changes on top of `bc8f61e` · Windows, Node.js 24.22.1, npm 11.19.1, managed Chromium

The [workflow review](converter-ux-research.md) distinguishes three decisions. Output size sets the artwork dimensions, zoom changes the view and enlargement changes the saved PNG. The [design reference](../../app/DESIGN.md) and [application guide](../../app/README.md) describe the resulting editor.

## Design and independent review

- **INFERRED** A clearly labelled, editable example lets a newcomer try the app immediately. Open stays in the same place whether a sample or personal image is selected. The main accent moves from Open to Save on a ready personal image. Dark is the default, with a light theme available in the toolbar or image menu.
- **CODE-DERIVED** The [editor](../../app/src/App.svelte) keeps one header, canvas and inspector. It starts the normal local analysis and conversion pipeline on Lighthouse. A thumbnail holds the composition while the worker runs. The other examples exercise transparent sprites and an illustration that needs a size.
- **CODE-DERIVED** The review identified stale replies, false loading after a failed example, failed replacements losing the previous result, and invalid input hidden behind a closed phone panel. The editor now separates starter loading from error dismissal, prioritises newer imports, restores a valid result after a failed open and takes the user back to invalid fields on Save. A pending enlargement checks the candidate and scale before downloading.
- **OBSERVED** Phone and short landscape inspections exposed clipped controls, a partially hidden size warning, missing magnification and an isolated last colour limit. The revised controls retain Fit and actual size. The size warning fits above the simulated keyboard. The colour controls form one row or two balanced rows.
- **CODE-DERIVED** The [worker](../../app/src/lib/jobs.ts) calls the shared engine. Animated inputs get a still of the decoded frame for comparison. The engine algorithm, baselines and publishing workflow are unchanged. The app adds [Whisper-i18n](https://github.com/Shilo/whisper-i18n) 3.0.1 for language support.

## Verification

**VERIFIED** Both projects passed `npm run check`. Svelte reported zero errors and warnings. Vite built the app at the origin root and with `--base /pixilate/`. The project-site build was served locally to check SVG symbols, styles, samples and the module worker under the nested path.

| Check | Result | Coverage |
| --- | --- | --- |
| Engine Vitest suite | 326 passed, 2 expected failures, 24 skipped | Committed [quality gates](../../prototype/test/regression.test.js) and existing engine tests. The two [known reductions](../../prototype/test/resample.test.js) can lose small eye details in Clean. Local fixture coverage depends on available files. |
| App Vitest suite | 145 passed | [PNG and sample parity](../../app/test/parity.test.js), [transfer formats](../../app/test/transfer.test.js), worker recovery, settings, viewport geometry, palette, copy and CSP. |
| Production Playwright suite | 66 passed across desktop and emulated phone | [Persistent workspace and Fit](../../app/e2e/single-workspace.spec.ts), [language switching](../../app/e2e/localization.spec.ts), [preview gestures and rendering](../../app/e2e/preview.spec.ts), [paste and drop](../../app/e2e/transfer.spec.ts), [conversion and downloads](../../app/e2e/conversion.spec.ts), [editing and recovery](../../app/e2e/editing.spec.ts) and [responsive controls](../../app/e2e/workspace.spec.ts). |
| Seeded artwork generation | 7 PNG files reproduced byte for byte | The procedural example, three sprite sources and their native-size previews. The static Lighthouse pair is checked separately by the parity suite. |

**VERIFIED** The browser tests retained references to the original header, preview, inspector, Open and Save elements across import. A delayed starter request and an HTTP 503 were tested separately. Drop and paste used synthetic browser events with a fixture named like the bundled example. Download tests compared PNG bytes against the engine, including a 2× nearest-neighbour export.

**VERIFIED** Additional cases covered a 37 × 53 result, manual grid recipe, out-of-order reads, interrupted worker, stale enlargement, two-frame GIF, split view, stable panning, keyboard focus and palette reset. The conversion test recorded no external requests or CSP violations.

**VERIFIED** The fitted image reaches the available width or height with an 8–12px inset. The toolbar sits above the image. The interior of the rendered Lighthouse preview contained no colours outside the reference palette on either Chromium test project. Fractional magnification can give adjacent pixels different screen widths. The zoom buttons still use whole steps.

**OBSERVED** In the T3 Code browser at 1280 × 800 with Lighthouse fitted at 6.5×, switching from After to Split changed 280 of 273,680 displayed pixels in the right-hand region. The comparison excluded the divider and its shadow. With the original clipped over the unchanged output canvas, the same comparison recorded zero differences.

**VERIFIED** The [preview tests](../../app/e2e/preview.spec.ts) compare rendered pixels on both sides, position the line by clicking or tapping at Fit and after zooming, and check wheel and two-finger zoom anchors. They cover all three mouse buttons, one-finger panning, double-tap to Fit, the inspector transition and reduced motion, recovery of an invalid field, and a 2× PNG downloaded inside Save options.

**INFERRED · 2026-12-12** Direct positioning lets people compare a detail without dragging a narrow handle. The slider also supports arrow keys. See [W3C guidance on dragging movements](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html) and [Apple’s gesture guidance](https://developer.apple.com/design/human-interface-guidelines/gestures).

**VERIFIED** Synthetic paste and drop tests exercised the toolbar, inspector, a focused number field, Help, the document menu and the canvas. Mocked responses covered signed query preservation, media links, expiry and a newer local import overtaking a pending download. The ordinary file path still performed no external requests.

**OBSERVED · 2026-12-12** A separate production build under `/pixilate/` fetched a [public Discord default avatar](https://docs.discord.com/developers/reference#cdn-formatting) without a referrer and downloaded the 256 × 256 PNG. Private attachments were not used. The live check used a public image URL, while tests used simulated signed attachment responses.

**OBSERVED** Screen inspections included 320 × 568, 390 × 844, 568 × 320, 844 × 390, 1280 × 720 and 1440 × 900. At 568 × 320 the inspector scrolls independently while the artwork stays visible. A 390 × 424 window simulated space above a keyboard. At 200% root text size the toolbar reflows. Opening a section at 320 × 568 with that setting leaves a small preview until the section is closed.

**OBSERVED** Impeccable's static scan reported no primary findings and two colour advisories for the black crop outline and the split divider shadow. The [stage](../../app/src/components/Stage.svelte) uses a constant light and dark edge to separate these marks from the artwork in either theme. The static scan does not measure rendered contrast in Svelte components.

## Language support

**VERIFIED** The [catalogs](../../app/src/locales/) contain 295 message keys per language across ten languages. `npm run check:locales` found no missing, extra, unused or undefined keys and no placeholder mismatches. The production build includes English at startup and emits one separate chunk per additional language. An in-memory build at `/pixilate/` confirmed the nine dynamic imports. Running every entry with numeric substitutions and plural counts of 0, 1, 2 and 100 produced 3,100 messages with no missing keys or unresolved placeholders.

**VERIFIED** [Browser tests](../../app/e2e/localization.spec.ts) switched languages without replacing the preview, moving the divider or changing the downloaded file name or PNG bytes. An invalid width retained its value and displayed the new language’s error. A browser set to Portuguese from Portugal matched Brazilian Portuguese. A manual Japanese choice survived a reload, and Automatic restored the browser match. A simulated failed download retained the working language and image. With storage disabled, the picker still worked and the header, preview toolbar and dock stayed in bounds at 320 × 568 in French, Spanish, Brazilian Portuguese and German.

**OBSERVED** At 320 × 568, the initial French header clipped the example label and the Spanish Tools label broke mid-word. The more compact header and variable dock widths kept both labels intact on reinspection.

## Still open

**UNKNOWN** Native-speaker review of the nine translations, physical touch and trackpad gestures, iOS and Android keyboards, safe areas, system clipboard and share sheets, VoiceOver and NVDA, phone performance and first-time user completion. Browser emulation and a forced-colour visual check cannot establish accessibility conformance or real-device usability. No changes were published to the live site.

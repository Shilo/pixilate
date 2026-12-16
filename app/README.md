# <picture><source media="(prefers-color-scheme: dark)" srcset="public/brand/mark.svg"><img src="public/brand/mark-light.svg" width="32" alt=""></picture> Pixilate app

Turn AI-generated or handmade images into real pixel art at the exact size you choose. [Open Pixilate](https://shilo.github.io/pixilate/) · [Product brief](PRODUCT.md) · [Design system](DESIGN.md) · [Workflow research](../docs/reviews/converter-ux-research.md) · [Verification notes](../docs/reviews/editor-overhaul-2026-12-12.md)

The [Pixelwing artwork](../docs/brand.md) includes the logo, compact mark and app icons. The [web app manifest](public/manifest.webmanifest) uses relative paths so an installed shortcut opens in the same deployment directory.

[Algorithm reference](../docs/algorithm-reference.md) covers all six styles, recommendation rules, research sources and reproducible comparisons.

## From image to PNG

1. **Start in the editor.** Lighthouse is a working example. Open a file or paste or drop a copied image, file or direct Discord image link anywhere in the app. Choose the image name in the top bar for **Paste image**, which needs no keyboard, and the other examples. Paste image appears where the browser lets a page read images from the clipboard, and says so calmly when there is none. The three sprites demonstrate grid recovery. Mountain lake demonstrates choosing a size when the grid is uncertain.
2. **Set the size.** Every picture opens at a size. With a pixel grid, each square of the picture becomes one pixel, even when the grid is a guess (the line under the size says so). Without one it is a starting size: a quarter of the long side, at least 128 and at most 256. Enter 1 to 1024 pixels, use − and +, or select the **Size** header to open the presets. **Half**, **Double** and **Square** change the current size. When a picture holds details smaller than one square, a warning says that Double shows them. When other grids fit the picture exactly, their sizes follow as **Also fits**. They stay open until you select the header again. One line says how the size relates to the pixel grid, and **Match grid** returns to it. While a size field has focus, an outline around the artwork shows what is being measured. Keep shape links the two fields. Unlink them to enter an independent width and height. When the shapes differ, choose Fit, Fill or Stretch. At the size of the pixel grid there is nothing to choose, so they stay hidden, also when the squares are slightly uneven.
3. **Inspect the result.** Hold the preview to peek at the original. Split shows the original on the left and the output on the right. Press anywhere on the image and the split line jumps there at once, then follows as you drag, like a slider. If a second finger lands to pinch, the line returns to where it was. You can also focus the divider and use the arrow keys. **Loop** switches between Before and After every 1.2 seconds, so you can try styles without changing views. Each new style starts on After. With reduced motion set in the system, nothing moves by itself and each press of Loop switches the picture. A small label between the two toolbars, or below them when there is no room, says which one you see. Screen readers hear the side once, when you start Loop, and can read the current side at any time.
4. **Choose corrections if needed.** Background removal, cropping empty space, color limits and manual grid adjustment are optional. When the background cannot be removed, the switch goes back off and a warning icon beside it explains why. Crop empty space is available once the edges are transparent, and every view then shows the same cut. The color strip shows the result. Details shows the PNG, the steps from the original to it, anything worth knowing and a downloadable settings recipe. It shows up to 64 colors and counts the rest as “+N”. **Copy colors** copies all of them, one `#rrggbb` per line. Technical details holds the measurements. Keyboard shortcuts are in How it works: 1–6 pick a style, ← and → step through the views, B, A, S and L pick one, G shows the grid lines and M the magnifier. Shift with an arrow key moves the picture. They work anywhere except in a text field, and a switch there limits them to the preview.
5. **Save PNG.** At 1× the file matches the artwork dimensions. Use the arrow beside Save to choose an enlargement, check the final dimensions and save directly from the menu. Copy and Share appear where supported. Nearest-neighbor enlargement goes up to 16× with a limit of 4096 pixels per side. A successful replacement starts at 1×. If opening fails, the previous image and enlargement remain available.

**Style** shows two rows of three: Clean, Faithful and Smooth, then Adaptive and the two ordinary resizes, Nearest and Bilinear, for comparison. **Adaptive** starts from Smooth and gathers textured areas into calmer patches of color. On simple pictures the two look almost the same. Press 1–6 to pick a style. Identical images keep separate choices. A star marks the automatic recommendation. A short description below the picker says what the selected style does, what it suits and what to watch for. Its space is fixed to the longest description, so switching styles never moves the page. **Warnings** appears under it only when a style has something to report about your image or size. Facts about the file alone, such as ignored color settings, are in Details. **Details** explains why the recommended style was chosen. **Use recommended** resumes automatic selection.

**Bilinear** is an ordinary resize to the chosen size and fit, with soft edges and partial transparency kept ([D111](../docs/planning/prototype-algorithm-design.md#deviations)). It ignores the grid and is there to compare with. **Nearest** uses the target dimensions and fit, and ignores the grid too. Remove background works for every style ([D114](../docs/planning/prototype-algorithm-design.md#deviations)). The color limit applies to every style. A number makes alpha binary at 128 and caps the visible colors. Bilinear and Nearest keep their exact colors when they already fit within the limit. The color count, color strip and style previews all come from the pixels you save. Your settings remain available when switching back. Faithful recovers a grid or uses Smooth’s resize when no grid is available. Clean removes stray pixels, and on large opaque pictures it picks colors directly from the source. When shrinking a pixel grid, it can restore short breaks in thin lines where the source shows a continuous stroke. Smooth resamples the artwork.

**Nearest** copies source pixels and alpha using [Aseprite’s sampling convention](https://github.com/aseprite/aseprite/blob/main/src/doc/algorithm/resize_image.cpp#L24-L39). With corrections and grid overrides off, it is recommended for uniform whole-number enlargements of unambiguous, limited-color pixel art and for reversing an exact integer upscale. For example, a 512 × 512 image can return to 128 × 128 without loss if every aligned 4 × 4 block contains only one color and alpha value. Divisibility alone is insufficient. Other reductions are manual because sampling can miss thin details.

Scroll over a detail or pinch to zoom around it. Drag with the left, middle or right mouse button or with one finger to pan, even when the whole image fits. In Split, the left button and one finger move the split line, so pan with the middle or right button or two fingers. Outside Split, double-click or double-tap to zoom in or return to Fit. Fit uses all available space while preserving the aspect ratio. For equal-width pixels, use the whole-number zoom steps or click the zoom readout for 1×. Preview zoom never changes the PNG.

The **magnifier** shows the pixels under the mouse at about three times the preview's zoom (never less than twice), in whichever view is open. It is off until you turn it on. It never takes a click, and it hides while you pan, pinch, peek, scroll or drag the split line. Without a mouse it stays in the middle: it hides while your finger moves the picture and shows the new middle when you let go.

On a desktop, use **Hide settings** to give the artwork the full width. **Show settings** restores the inspector with edits intact. On a phone, tap **Size**, **Style**, **Colors** or **Tools** below the canvas. Done closes the controls while keeping the result visible. The PNG dimensions appear below Save on narrow screens, in its tooltip on wide ones, and under Save options with the enlargement. **Reset edits** restores the initial settings for the current image. It is an icon before Save that appears once there is something to reset. On a phone it is in **Tools**. To release an image, switch to an example or close the tab.

**Pixel grid** means the squares the source picture is drawn with, counted across and down over the whole picture, empty space included. It is separate from the size, which is the size of the PNG. Its header under Size says how many squares there are and opens their Width and Height. While they are open, the preview is split: the original under its grid lines on the left, the live result on the right, so you match lines to squares instead of counting. With **Crop empty space** on it opens in Before instead, because only that shows the whole picture. The zoom changes only when the squares would be too small to see. The lines are the engine's own and follow uneven squares. Closing it puts the view and the grid lines back, unless you changed them meanwhile. Keep shape is on by default, so one count is enough. **Half** and **Double** change both counts, for a grid found twice too fine or too coarse. **Each square** says the same as the counts, as the size of one square in pixels of the original. Type either one and the other follows. Fractions such as 4.5 are fine, and it stays empty when the squares are not square. **Also fits** lists other grids that fit the picture exactly, and choosing one loses nothing. **Grid lines** is one setting for every view, in the toolbar and next to the counts. Lines are drawn once a square is at least 6 pixels on screen. The engine receives `manualPeriod = [width / columns, height / rows]`. Another exact grid at its own size needs no override, because the engine reads it without loss. The recipe of every style includes the counts, and the engine option when one was used. Grid changes update automatically chosen dimensions and leave user-set dimensions intact. **Go back to** restores the detected grid, and **Stop using this grid** removes yours when none was detected.

**Crop empty space** cuts the transparent space around the drawing off the finished picture. It never enlarges the drawing or changes one of its pixels: a 58 × 58 result whose drawing covers 36 × 49 squares becomes a 36 × 49 PNG. Every style is cut where its own drawing ends, so sizes can differ by a pixel between styles: one may keep a dark outline row that another drops. The size shown belongs to the style you are looking at, and the drawing stays in place when you switch. Tools shows both sizes, and turning it off brings the earlier size back. A size you then type is kept exactly. If it is a whole multiple of the drawing's squares, the result is still a cut. Any other size converts the cropped part to it. The recipe records the whole-picture size and the cut under `crop`.

## Language

Open the **More** (…) menu in the toolbar and choose **Language**. The same menu holds **How it works**, the light and dark mode switch, a link to the source code and, on small screens, **Details**. **Automatic** follows the browser. Choosing a specific language keeps it for future visits. Switching languages preserves the current image, edits, zoom and PNG export settings.

Pixilate supports English, German, Spanish, French, Indonesian, Japanese, Korean, Brazilian Portuguese, Turkish and Simplified Chinese. English is the fallback. File names, recipe identifiers and raw diagnostic data keep their original values.

## Local processing

Svelte 5.57.2, Vite 8.3.4, strict TypeScript 6.0.3 and GlassKit 1.22.2 power the interface. A Web Worker imports the engine directly from `../prototype/src/lib` via the `$engine` alias. At 1×, Save and Share use the engine PNG byte for byte. The system clipboard may re-encode a copied image.

Local images and generated PNGs stay on the device. The app uses system fonts and starts with a dark canvas. When storage is available, the app saves the theme and explicit language choice in `localStorage`. Automatic clears the saved language. No account, analytics or generative processing is involved.

Pasting or dropping a direct Discord image link requests that image from `cdn.discordapp.com` or `media.discordapp.net` over HTTPS. The request omits credentials and referrer, rejects redirects and preserves signed parameters. Discord message links require access to the message and are ignored. If a [signed attachment link](https://docs.discord.com/developers/reference#signed-attachment-cdn-urls) has expired, copy a fresh image link or paste the pixels directly. When the browser provides both pixels and a link, the pixels take priority. Ordinary text paste stays available in the size and grid fields.

The production build injects a Content Security Policy through `vite.config.ts`. Scripts, styles and workers are same-origin. The connection policy adds only the two Discord origins above. Local blob and data images are permitted, along with the initial theme script by its build-time SHA-256 hash. Use Svelte's dynamic `style:` directives for runtime values. The policy blocks inline style attributes. Vite's development server uses injected styles and a hot-reload socket, so browser coverage runs against production builds.

## Commands

Use Node.js **24.22.1** and npm **11.19.1**. Install the prototype first so its codecs resolve.

```sh
cd prototype && npm ci
cd ../app && npm ci
npm run dev       # http://localhost:5210
npm run check     # Svelte, TypeScript, build and test configuration, and localization
npm run check:locales  # catalog keys, placeholder consistency and code usage
npm test          # settings, copy, geometry, job handling, sample previews and engine parity
npx playwright install chromium
npm run e2e:smoke # production desktop and touch flows, including decoded downloads
npm run build     # dist/
npm run preview   # http://localhost:5211
npm run example   # regenerate seeded PNG sources and native-size thumbnails
```

`npm run e2e` and `npm run e2e:smoke` run the same suite. The tests use generated fixtures and bundled samples. Set `PLAYWRIGHT_CHANNEL=msedge` to exercise an installed Edge. Use HTTPS or localhost on phones for clipboard support and SHA-256 fingerprints. Plain HTTP over a LAN can still convert images.

## Layout and assets

- `src/App.svelte` handles file lifetime, worker replies, editing state, keyboard shortcuts and export.
- `src/components/` contains the persistent header, preview, inspector controls and dialogs. The [language module](src/lib/i18n.ts) loads the selected catalog on demand. [Copy helpers](src/lib/copy.ts) turn engine data into localized explanations.
- [English](src/locales/en.json) is the source for the other nine catalogs in `src/locales/`. Keep named placeholders intact and include an `other` form for each plural group. Check label fit on a phone, especially the comparison controls and bottom dock.
- `src/lib/opts.ts` translates controls to engine options and recipes. `geometry.ts` maps views, colors and enlargement. `client.ts` and `jobs.ts` handle worker lifecycles and jobs.
- `scripts/make-example.mjs` contains the original cat, island and potion drawings. It applies seeded distortions, checks grid detection and writes `public/samples/`. The previews are the recommended engine outputs. The script also preserves the original `public/example.png`.
- The pixel mark is a custom SVG. Lighthouse and Mountain lake are static examples created with OpenAI ImageGen for this project. The lighthouse illustration was converted to a 144 × 96 Smooth result and enlarged 4× using the seeded bilinear fixture generator. The bundled thumbnail matches the recommended conversion of this 576 × 384 source byte for byte. The app runs the real conversion on load. The two illustrations are separate from the sprite generation script.

## Licence and third-party notices

Pixilate is licensed under the [MIT License](../LICENSE).

GlassKit 1.22.2 (`@jungherz-de/glasskit`, pinned exactly), MIT License, Copyright (c) 2026 Jungherz GmbH, <https://github.com/JUNGHERZ/GlassKit>. Only `glasskit.css` is used; the package has no install scripts and the stylesheet has no `@import` or remote `url()`. GlassKit is not affiliated with Pixilate.

[Whisper-i18n](https://github.com/Shilo/whisper-i18n) 3.1.1 (MIT) provides message lookup, plurals, language detection and persistence. The catalogs ship with Pixilate.

The SVG sprite in `src/lib/icons.svg` holds Lucide icon paths (ISC). The worker bundles fast-png, iobuffer, fflate (MIT) and jpeg-js (BSD-3-Clause) through the engine. The app also bundles the Svelte runtime and clsx (MIT). The full licence texts ship as `public/THIRD-PARTY-NOTICES.txt` (copied to `dist/`).

## Limits and remaining checks

- With Crop empty space on, a size close to the pixel grid but not equal to it can promise finer detail that Double then does not show.
- The engine caps input area at 16,777,216 pixels. PNG and JPEG use the pinned JavaScript decoders. Browser-decoded formats can vary across browsers. Animated inputs use a single still.
- Recipe export is available. Recipe import, offline installation, pre-conversion visible bounds, side-by-side view and difference overlays remain open.
- Pixels are fully solid or fully transparent, except in Bilinear and Nearest on Auto colors. Very small targets can lose details. Uncertain source grids may require manual sizing.
- Small portrait screens give the preview less space while a section is open. At short landscape sizes the inspector scrolls independently of the canvas.
- Physical-device keyboard, safe-area, clipboard, sharing, screen-reader and performance checks remain open. Browser emulation covers a subset of those interactions.

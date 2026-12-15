---
name: Pixilate
description: A single editor for converting images to exact-size pixel art.
colors:
  primary: "#68e4b5"
  primary-light: "#087658"
  on-primary: "#0d3026"
  on-primary-light: "#fff"
  primary-hover: "#80eec4"
  primary-hover-light: "#075f4a"
  ring: "#74e2bb"
  ring-light: "#086b50"
  accent-bg: "#253f37"
  accent-bg-light: "#d9f4e9"
  text: "#eef0f1"
  text-light: "#272c30"
  text-heading: "#fafbfb"
  text-heading-light: "#14191b"
  text-muted: "#abb0b7"
  text-muted-light: "#5c626a"
  surface-solid: "#202225"
  surface-solid-light: "#fff"
  stage-bg: "#151619"
  stage-bg-light: "#eef0f2"
  dot: "#303236"
  dot-light: "#d0d4d8"
  checker-a: "#343639"
  checker-a-light: "#fff"
  checker-b: "#2b2d30"
  checker-b-light: "#e5e8eb"
  field: "#191b1e"
  field-light: "#f6f7f8"
  button-bg: "#34373b"
  button-bg-light: "#eceff1"
  hover: "#414449"
  hover-light: "#dfe5e7"
  floating: "#242629"
  floating-light: "#fafbfc"
  seg-track: "#16181b"
  seg-track-light: "#eef0f2"
  seg-on: "#383b3f"
  seg-on-light: "#fff"
  switch: "#555a61"
  switch-light: "#838b94"
  border-subtle: "#ffffff14"
  border-subtle-light: "#151b241a"
  border-medium: "#ffffff25"
  border-medium-light: "#18262d30"
typography:
  brand:
    fontSize: "1.3125rem"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "-.035em"
  title:
    fontSize: "1rem"
    fontWeight: 640
    letterSpacing: "-.012em"
  body:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI Variable Text', 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
    fontSize: ".875rem"
    lineHeight: 1.4
  action:
    fontSize: ".875rem"
    fontWeight: 600
  label:
    fontSize: ".8125rem"
    fontWeight: 460
  dimension:
    fontSize: "1rem"
  caption:
    fontSize: ".75rem"
    fontWeight: 460
  technical:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
    fontSize: ".8125rem"
  note:
    fontSize: ".8125rem"
    lineHeight: 1.5
rounded:
  swatches: "5px"
  segment: "7px"
  control: "8px"
  track: "9px"
  toolbar: "12px"
  menu: "14px"
spacing:
  2xs: "4px"
  xs: "8px"
  sm: "12px"
  md: "16px"
  lg: "20px"
  xl: "24px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.action}"
    rounded: "{rounded.control}"
    padding: "0 15px"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
  save-options:
    backgroundColor: "{colors.button-bg}"
    textColor: "{colors.text}"
    typography: "{typography.action}"
    rounded: "{rounded.control}"
  view-switch:
    backgroundColor: "{colors.floating}"
    rounded: "{rounded.toolbar}"
    padding: "4px"
  segment-selected:
    backgroundColor: "{colors.seg-on}"
    textColor: "{colors.text-heading}"
    rounded: "{rounded.segment}"
  dimension:
    backgroundColor: "{colors.field}"
    textColor: "{colors.text}"
    typography: "{typography.dimension}"
    rounded: "{rounded.control}"
    height: "40px"
  chip-selected:
    backgroundColor: "{colors.accent-bg}"
    textColor: "{colors.ring}"
    rounded: "{rounded.segment}"
    padding: "4px 8px"
  style-thumbnail:
    backgroundColor: "{colors.seg-track}"
    rounded: "{rounded.segment}"
    aspectRatio: "1"
  colours:
    backgroundColor: "{colors.seg-track}"
    rounded: "{rounded.track}"
    padding: "3px"
  tool-switch:
    backgroundColor: "{colors.switch}"
    width: "36px"
    height: "21px"
  tool-switch-checked:
    backgroundColor: "{colors.primary}"
  dock-selected:
    backgroundColor: "{colors.accent-bg}"
    textColor: "{colors.ring}"
    rounded: "{rounded.track}"
---

# Design System: Pixilate

## Overview

**One editor, one canvas**

Pixilate opens directly on Lighthouse, an editable example. Choose another example from the document menu, or open, drop or paste an image into the same workspace. Conversion runs on the device.

- Fit the image below the toolbar, with comparison on the left and zoom on the right.
- Keep Open image on the left and Save PNG on the right.
- Use the same four settings sections beside or below the canvas.

## Colors

Dark is the default. Choose light with the theme button. The app remembers the choice when storage is available. Unsuffixed tokens describe dark mode. Each `-light` partner replaces the same role. In [app.css](src/app.css), `text`, `text-heading`, `text-muted`, `primary` and `on-primary` take the `--gl-color-` prefix. Borders use `--gl-`. All other color keys take `--`.

Use charcoal for the dotted stage and a lighter solid surface for the header and inspector. Light mode pairs a cool grey stage with white panels. Mint becomes deep green. Give the main action a solid fill, selected presets and dock buttons a tint, and selected segments a raised neutral fill.

**Keyboard focus.** Keep focus distinct from selection. Use the theme ring (3px with a 2px offset), tightening it inside segments (2px with a 1px offset). Honor system highlights in forced colors.

## Typography

Use the system sans serif for controls and copy. Reserve system monospace for hashes and technical data in Details. Pair the pixel mark with a compact bold wordmark. Give section titles more weight than field labels and keep explanations muted. Use tabular figures for dimensions and zoom, with thin spaces around ×.

## Layout

- **Header.** Centre the document name and Details between the file actions. On narrow screens, move help, language and theme into the document menu, shorten the actions to Open and Save, and show final dimensions under Save.
- **Right inspector.** At widths of at least 860px and heights of at least 560px, use 25vw bounded by 320–368px. Stack the four sections, without a footer. Reset edits is an icon before Save, hidden in its reserved place until there is something to reset. Tighten spacing as height falls and allow scrolling. The header toggle gives the canvas the inspector’s width over 200ms. Keep drafts mounted and hidden controls inert. Skip the transition for reduced motion. In short landscape (at least 560px wide, at most 559px tall, aspect ratio at least 3:2), use 40vw bounded by 270–326px.
- **Bottom dock.** Elsewhere, give Size, Style, Colors and Tools an equal share of the width, allowing a longer translated label to take extra space. Open one scrollable section above them. Done collapses it and returns focus. Start with Style open at heights of 700px or more. Show Details as a sheet in this layout and a centered dialog in the side layout. Respect safe areas and bring focused fields above the keyboard.
- **Tight spaces.** At 18rem wide or less, move the document menu to a second row and use two columns for dock buttons and presets. As the stage shrinks, drop the toolbar frames, then hide the bars during numeric entry if the stage is 220px tall or less.

## Elevation & Depth

Separate solid panels with fine rules. Lift the artwork, floating toolbars and popovers with soft shadows. Menus ease in over 160ms. Reduced motion removes animation and replaces the spinner with text.

## Shapes

Keep artwork corners square. Repeat stage dots every 20px and the transparency checker every 24px. Round fields and buttons slightly more than thumbnail and segment corners. Give the white split handle (34px) a wider drag target (44px).

## Components

GlassKit supplies the fields, badges, segments, switches, dock and dialogs. Use solid surfaces and enlarge touch targets (44px) for coarse pointers.

- **File actions.** Keep Open image neutral. Apply the primary color to Save PNG whenever an export is ready. Keep Save unavailable until the result matches the settings. Save at 1× by default. The arrow opens enlargement options and final dimensions. Keep Save PNG beside Copy inside this menu. Offer Copy and Share where supported.
- **Preview.** Show the Lighthouse thumbnail while the example loads. Before, After, Split and Loop share one frame, crop included. Loop covers the result with the original like a divider at the edge, so the picture never moves, and a small label names the side. Never make that label a live region: expose only the side on screen and announce it once at the start. Place it centred between the two toolbars or below them when it does not fit. Keep the magnifier one lens outside the scroll region that ignores the pointer and hides during every gesture, a one-finger pan included. Keep grid lines one setting for every view: the button stays lit even when the squares are too small to draw them. Hold to peek at the source. Keep the converted canvas unchanged in Split and clip the checker-backed original above it. Click or tap the image to position the divider, drag the line or use the arrow keys. Keep status text with the top controls and allow two rows on very narrow screens. Fit centres the entire image with an 8px inset in compact spaces and 12px on larger canvases. It may use a fractional scale. Wheel zoom follows the pointer. Pinches scale continuously around the midpoint. Drag with one finger or any of the three mouse buttons to pan. Outside Split, double-tap to zoom in or return to Fit. Zoom buttons use whole steps and the readout returns to 1×.
- **Size.** Link Width and Height by default. Give Size and Pixel grid the same form: a header whose whole line opens and closes what is below it, with a chevron, then Width and Height as rows with − and +. The counts carry no px, because they count squares. Only the header closes the presets. Show presets in three columns, every row full while no other grid fits (the third is Half, Double, Square; Also fits sizes follow it), and each error under its field. Reveal Fit, Fill and Stretch for a shape mismatch, never at the size of the pixel grid. Keep one live line below them that says how the size relates to the pixel grid, with one fix (Match grid) when they differ. End the Width row with Keep shape and the Height row of the grid with Grid lines. While the counts are open, show Split with the original under its grid lines, and restore the view on close. Give one row below the counts to Each square, the same fact as a size in pixels. Offer Half and Double for the counts, not Square, and Also fits beside them in the same two columns, an odd last button across both. Zoom in only when a square is under 6px. Never draw a focus ring around the preview; the split handle keeps its own. Outline the artwork with its dimensions while a size field has focus.
- **Words.** Use one word per idea: Size (the PNG), Pixel grid (the squares in the original), squares, pixels, Original and empty space. Avoid block, subject, padding, edge, art size and confidence percentages in the interface. Prefer showing over explaining: lines on the picture, an outline, or a before and after size.
- **Style.** Show six equal 8:5 tiles in two rows of three at every width, each filled by its picture: Clean, Faithful, Smooth, then Adaptive and the ordinary resizes Nearest and Bilinear. Preserve this order for shortcuts 1–6. Keep separate controls for identical results. Mark the selection with a ring and check. Keep a star on the recommendation. Offer Use recommended after manual selection. Magnify the same detail across tiles and put explanations in a full-width disclosure.
- **Colors.** Start on Auto. Offer limits of 4, 8, 16, 32 or 64. Pair the actual count with a read-only strip of up to 16 swatches when available.
- **Tools.** Right-align the Remove background and Crop empty space switches. Both start off. Cropping requires transparency or background removal. It only cuts: keep the zoom, so the drawing stays the same size on screen, and show the size before and after. Each style has its own cut and size. Hold all of them in one frame, so switching styles never moves or rescales the drawing. Never add explanations that push the panel.
- **Details.** Start with the PNG and its colors (up to 64 swatches, then +N, and Copy colors), then the steps from the original to it, then what is good to know. Keep measurements, the fingerprint and raw engine text in one Technical details disclosure.

## Do's and Don'ts

- **Do** keep the source and result aligned during comparison.
- **Do** preserve field drafts when the inspector moves.
- **Don't** insert a landing page before the editor.
- **Don't** let preview zoom change the saved dimensions.

# Pixilate

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Artists, game makers and casual users who need a usable sprite from a large generated picture, a raster image or handmade art. Some know the exact canvas dimensions. Others need help finding the original pixel grid.

## Product purpose

Open an image, choose or confirm its dimensions, inspect a recommended result and save a clean PNG. The requested width and height are the contract. Enlargement is a separate choice for sharing.

## Capabilities and constraints

The browser runs the conversion locally through a worker using the shared engine. No upload, generative processing or account is required. Grid detection can be uncertain. Explain the evidence and let the user choose. Always open at a size: the grid, even a faint one, or a starting size. Keep all five styles visible, including identical results. Nearest and Bilinear, set apart below a divider, give people a consistent comparison against the processed styles without discarding grid or tool settings. Background removal, cropping, color limits and manual grid correction are opt-in. Preserve the engine bytes and the separate recipe.

## Product principles

- Open directly in one editor with a clearly labelled, editable example. Keep Open and Save in fixed locations when the user replaces it.
- Keep the canvas visible while editing on desktop and phone. Group secondary actions in the image and save menus.
- Make the destination dimensions easy to inspect and edit.
- Keep the image still while comparing results.
- Keep optional corrections explicit and reversible.
- Only offer an export when the preview matches the current settings.

## Accessibility and evidence

The [product requirements](../docs/planning/product-requirements.md) set the WCAG 2.2 AA target, GlassKit requirement and owner decisions. [Workflow research](../docs/reviews/converter-ux-research.md) informs the interaction design. The [parity tests](test/parity.test.js) and [browser checks](e2e/conversion.spec.ts) check the output contract. Device and screen-reader verification remain separate obligations.

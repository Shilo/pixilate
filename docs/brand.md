# Pixilate brand assets

Use these files to link to Pixilate, feature it in a project, or write about it.

## Logos

All logos have transparent backgrounds. The previews follow your theme. Choose the `-light` file for a light background and the plain filename for a dark one.

| Preview | Best for | Download |
| --- | --- | --- |
| <picture><source media="(prefers-color-scheme: dark)" srcset="../app/public/brand/inline.svg"><img src="../app/public/brand/inline-light.svg" width="192" alt="Pixilate horizontal logo"></picture> | Navigation bars, article headers and tool lists | Dark background [SVG](https://shilo.github.io/pixilate/brand/inline.svg) · [PNG](https://shilo.github.io/pixilate/brand/inline.png)<br>Light background [SVG](https://shilo.github.io/pixilate/brand/inline-light.svg) · [PNG](https://shilo.github.io/pixilate/brand/inline-light.png) |
| <picture><source media="(prefers-color-scheme: dark)" srcset="../app/public/brand/stacked.svg"><img src="../app/public/brand/stacked-light.svg" width="140" alt="Pixilate stacked logo"></picture> | README headers, centered cards and posters | Dark background [SVG](https://shilo.github.io/pixilate/brand/stacked.svg) · [PNG](https://shilo.github.io/pixilate/brand/stacked.png)<br>Light background [SVG](https://shilo.github.io/pixilate/brand/stacked-light.svg) · [PNG](https://shilo.github.io/pixilate/brand/stacked-light.png) |
| <picture><source media="(prefers-color-scheme: dark)" srcset="../app/public/brand/inline-white.svg"><img src="../app/public/brand/inline-mono.svg" width="192" alt="One-color Pixilate logo"></picture> | Single-color printing and credits | White [SVG](https://shilo.github.io/pixilate/brand/inline-white.svg)<br>Black [SVG](https://shilo.github.io/pixilate/brand/inline-mono.svg) |

## Icons

The app icon has its own charcoal background. The mark, called the Pixelwing, is transparent.

| Preview | Best for | Download |
| --- | --- | --- |
| <img src="../app/public/brand/icon.svg" width="80" alt="Pixelwing on charcoal"> | Avatars, app shortcuts and links on busy backgrounds | [SVG](https://shilo.github.io/pixilate/brand/icon.svg) · [PNG 1024 px](https://shilo.github.io/pixilate/brand/icon.png) · [512 px](https://shilo.github.io/pixilate/icons/icon-512.png) · [192 px](https://shilo.github.io/pixilate/icons/icon-192.png) |
| <picture><source media="(prefers-color-scheme: dark)" srcset="../app/public/brand/mark.svg"><img src="../app/public/brand/mark-light.svg" width="64" alt="Pixelwing"></picture> | Compact headers on a solid background | Dark background [SVG](https://shilo.github.io/pixilate/brand/mark.svg)<br>Light background [SVG](https://shilo.github.io/pixilate/brand/mark-light.svg)<br>One color [SVG](https://shilo.github.io/pixilate/brand/monochrome.svg) |
| <img src="../app/public/icons/favicon-32.png" width="32" alt="Small Pixelwing"> | Browser tabs and bookmarks | [SVG](https://shilo.github.io/pixilate/brand/favicon.svg) · [ICO](https://shilo.github.io/pixilate/favicon.ico) · [PNG 16 px](https://shilo.github.io/pixilate/icons/favicon-16.png) · [32 px](https://shilo.github.io/pixilate/icons/favicon-32.png) · [48 px](https://shilo.github.io/pixilate/icons/favicon-48.png) |
| <img src="../app/public/icons/maskable-192.png" width="64" alt="Pixelwing with extra room for cropping"> | Home screens and launchers that crop the tile | [Apple touch icon, 180 px](https://shilo.github.io/pixilate/apple-touch-icon.png) · [Maskable, 192 px](https://shilo.github.io/pixilate/icons/maskable-192.png) · [512 px](https://shilo.github.io/pixilate/icons/maskable-512.png) |

## Social preview

The website and the GitHub repository share this 1280 × 640 image. [Download PNG](https://shilo.github.io/pixilate/og.png).

<img src="../app/public/og.png" alt="Pixilate and a pixel art lighthouse at sunset. Every pixel is a true pixel." width="640">

## Colors

| Name | Hex | Use |
| --- | --- | --- |
| Charcoal | `#17181B` | App icon background |
| Ivory | `#FFF9ED` | Smooth wing on dark surfaces |
| Amber | `#FFAD23` | Pixel wing on dark surfaces |
| White | `#FFFFFF` | Lettering on dark surfaces |
| Ink | `#16171C` | Smooth wing on light surfaces |
| Orange | `#E86A10` | Pixel wing on light surfaces |
| Graphite | `#141519` | Lettering on light surfaces |
| Midnight | `#0E1C2E` | Social preview background |

## Link to Pixilate

Save both horizontal SVGs in your site's `/brand/` folder. This link follows the reader's color preference. If your header stays dark in both themes, use `inline.svg` throughout.

```html
<a href="https://shilo.github.io/pixilate/">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="/brand/inline.svg">
    <img src="/brand/inline-light.svg" alt="Pixilate" width="180" height="47">
  </picture>
</a>
```

For a square link, save `icon.svg` in the same folder.

```html
<a href="https://shilo.github.io/pixilate/">
  <img src="/brand/icon.svg" alt="Pixilate" width="48" height="48">
</a>
```

## Usage guidelines

- Write **Pixilate** as one word with a capital P.
- Leave at least one large pixel step clear around the artwork, and keep the gap between the wings.
- Keep the proportions and colors intact. Don't stretch, rotate, recolor or add effects to the artwork.
- Use a plain background with enough contrast. Use the icon if the name would be too small.
- Don't use the artwork as your own mark or suggest that Pixilate endorses or sponsors your project.

Pixilate uses the [MIT license](../LICENSE). For questions about the artwork, [open an issue](https://github.com/Shilo/pixilate/issues/new).

---

## Maintaining the brand artwork

Pixelwing shows the conversion in one shape. A smooth left wing faces a stepped right wing across a narrow gap. The favicon uses the same rounded charcoal tile with ivory and amber wings in both browser themes. It widens that gap so the two wings stay distinct at 16 px.

The [SVG masters](../app/public/brand/) contain the outlined lettering and wing shapes. Edit both background variants together. Keep the full square canvas on the maskable exports so launchers can crop them without cutting into the wings.

From the repository root, install the locked app dependencies and rebuild the exports.

```sh
cd app
npm ci
npm run brand
```

[The export script](../app/scripts/brand.mjs) renders the SVGs with Sharp, packs the three PNG sizes into the ICO and copies the favicon to the prototype. Check the results at 16 px and on both themes before committing the generated files.

The same command rebuilds `public/og.png` from the horizontal logo and the [lighthouse sample](../app/public/samples/lighthouse-thumb.png). It enlarges each pixel eightfold, fades the sky into midnight blue with ordered dithering and adds the tagline. Use Segoe UI to match the checked-in lettering. Other systems may substitute a sans-serif font.

Keep the card opaque, under 1 MB and 1280 × 640. Leave the outer 5% on each edge free of essential content. When the artwork changes, update the image URL version in [index.html](../app/index.html) and upload the same PNG in GitHub's **Settings → General → Social preview**.

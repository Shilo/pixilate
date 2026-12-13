# Pixilate brand assets

Use these files when you link to [Pixilate](https://shilo.github.io/pixilate/), feature it in a collection, or write about turning images into pixel art.

## Logos

Both layouts have transparent backgrounds. The previews follow your GitHub theme. Choose the standard file for a dark background or the `-light` file for a light one.

| Preview | Best for | Download |
| --- | --- | --- |
| <picture><source media="(prefers-color-scheme: dark)" srcset="../app/public/brand/inline.svg"><img src="../app/public/brand/inline-light.svg" width="192" alt="Pixilate horizontal logo"></picture> | Navigation bars, article headers and tool lists | Dark background · [SVG](https://shilo.github.io/pixilate/brand/inline.svg) · [PNG](https://shilo.github.io/pixilate/brand/inline.png)<br>Light background · [SVG](https://shilo.github.io/pixilate/brand/inline-light.svg) · [PNG](https://shilo.github.io/pixilate/brand/inline-light.png) |
| <picture><source media="(prefers-color-scheme: dark)" srcset="../app/public/brand/stacked.svg"><img src="../app/public/brand/stacked-light.svg" width="140" alt="Pixilate stacked logo"></picture> | README headers, centered cards and posters | Dark background · [SVG](https://shilo.github.io/pixilate/brand/stacked.svg) · [PNG](https://shilo.github.io/pixilate/brand/stacked.png)<br>Light background · [SVG](https://shilo.github.io/pixilate/brand/stacked-light.svg) · [PNG](https://shilo.github.io/pixilate/brand/stacked-light.png) |
| <picture><source media="(prefers-color-scheme: dark)" srcset="../app/public/brand/inline-white.svg"><img src="../app/public/brand/inline-mono.svg" width="192" alt="One-color Pixilate logo"></picture> | Single-color printing and credits | [White SVG](https://shilo.github.io/pixilate/brand/inline-white.svg) · [Black SVG](https://shilo.github.io/pixilate/brand/inline-mono.svg) |

## Icons

| Preview | Best for | Download |
| --- | --- | --- |
| <img src="../app/public/brand/icon.svg" width="80" alt="Pixelwing on charcoal"> | Avatars, app shortcuts and links on busy backgrounds | [SVG](https://shilo.github.io/pixilate/brand/icon.svg) · [1024 px PNG](https://shilo.github.io/pixilate/brand/icon.png) · [512 px](https://shilo.github.io/pixilate/icons/icon-512.png) · [192 px](https://shilo.github.io/pixilate/icons/icon-192.png) |
| <picture><source media="(prefers-color-scheme: dark)" srcset="../app/public/brand/mark.svg"><img src="../app/public/brand/mark-light.svg" width="64" alt="Pixelwing"></picture> | Compact headers on a solid background | [Dark background](https://shilo.github.io/pixilate/brand/mark.svg) · [Light background](https://shilo.github.io/pixilate/brand/mark-light.svg) · [Monochrome](https://shilo.github.io/pixilate/brand/monochrome.svg) |
| <img src="../app/public/icons/favicon-32.png" width="32" alt="Small Pixelwing"> | Browser tabs and bookmarks | [SVG](https://shilo.github.io/pixilate/brand/favicon.svg) · [ICO](https://shilo.github.io/pixilate/favicon.ico) · [16 px PNG](https://shilo.github.io/pixilate/icons/favicon-16.png) · [32 px](https://shilo.github.io/pixilate/icons/favicon-32.png) · [48 px](https://shilo.github.io/pixilate/icons/favicon-48.png) |
| <img src="../app/public/icons/maskable-192.png" width="64" alt="Pixelwing with extra room for cropping"> | Home screens and launchers that crop the tile | [Apple touch, 180 px](https://shilo.github.io/pixilate/apple-touch-icon.png) · [Maskable, 192 px](https://shilo.github.io/pixilate/icons/maskable-192.png) · [512 px](https://shilo.github.io/pixilate/icons/maskable-512.png) |

## Social preview

<img src="../app/public/og.png" width="560" alt="Pixilate and a pixel art lighthouse at sunset. Every pixel is a true pixel.">

[Download the 1280 × 640 PNG](https://shilo.github.io/pixilate/og.png) for articles and link previews. The website and GitHub repository share this image.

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

Save the two horizontal SVGs in your site's `/brand/` folder. This example follows the visitor's system theme. If your page has its own theme switch, match the logo to the page background.

```html
<a href="https://shilo.github.io/pixilate/">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="/brand/inline.svg">
    <img src="/brand/inline-light.svg" width="180" alt="Pixilate">
  </picture>
</a>
```

For a compact link, save the icon in the same folder and use its built-in background.

```html
<a href="https://shilo.github.io/pixilate/">
  <img src="/brand/icon.svg" width="48" height="48" alt="Pixilate">
</a>
```

## Usage guidelines

- Write **Pixilate** as one word with a capital P.
- Leave at least one large pixel step of clear space on every side.
- Scale the artwork evenly. Keep the original colors, orientation and gap between the wings.
- Use a background that keeps both wings and the lettering readable. Choose the charcoal tile over photos.
- Avoid implying that Pixilate sponsors or endorses a product or publication.

## License and questions

The artwork ships under the project's [MIT License](../LICENSE). For questions about using it, [open an issue](https://github.com/Shilo/pixilate/issues/new).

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

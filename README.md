<h1 align="center">
  <a href="https://shilo.github.io/pixilate/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="app/public/brand/stacked.svg">
      <img src="app/public/brand/stacked-light.svg" width="224" alt="Pixilate">
    </picture>
  </a>
</h1>

**Every pixel is a true pixel.** A free web app that turns AI-generated or handmade images into real pixel art at the exact size you choose, with a clean palette and no generative AI needed.

**[Open Pixilate](https://shilo.github.io/pixilate/)** · [Run locally](#run-locally) · [Brand assets](docs/brand.md)

AI "pixel art" is usually a large image with drifting, blurred, noisy blocks (mixels) at the wrong size. Pixilate recovers the hidden pixel grid when there is one and falls back to a raster reduction when there is not. It outputs a PNG at exactly the width and height you ask for. Conversion is deterministic: the same image and settings give identical pixels. It runs entirely in your browser, and no image leaves your device. Background removal and cropping to the subject are optional and off by default.

## Repository

- [`app/`](app/README.md): the web app (Vite 8.3.4 + Svelte 5.57.2, TypeScript 6.0.3, GlassKit 1.22.2). Every push to `main` tests it, builds it and publishes it to GitHub Pages.
- [`prototype/`](prototype/README.md): the conversion engine, its plain test harness, tests and benchmarks.
- [`docs/`](docs/planning/product-requirements.md): requirements, plans, research and test results.

## Run locally

Requires Node.js **24.22.1** and npm **11.19.1** (pinned by `.nvmrc`, `packageManager` and CI).

```sh
cd prototype && npm ci && npm run check && npm test
cd ../app && npm ci && npm run dev   # http://localhost:5210
```

## Licence

[MIT](LICENSE) · [Terms & privacy](https://github.com/Shilo/Shilo/blob/main/TERMS.md). Third-party notices for the app are in [`app/public/THIRD-PARTY-NOTICES.txt`](app/public/THIRD-PARTY-NOTICES.txt).

# VWI Partnerkarte

A standalone map of all VWI Hochschulgruppen (39) and Regionalgruppen (22), with their logos. It is separate from `vwi/` and shares no code with it.

Live: https://subsample.github.io/LG-maps/vwi-partner/

## Why it is fast

All heavy work happens once, at build time, in Rust (`build/`):

- decoding the TopoJSON, projecting it (Lambert conformal conic for Germany), clipping it to the map frame and simplifying it,
- writing the geometry as compact, pre-projected SVG paths straight into `index.html`,
- packing all logos into one sprite, `logos.webp`.

The page itself is one HTML file (about 72 KB gzipped) plus one image. It loads no libraries, web fonts or CDN files and makes no other requests. The map is visible on first paint, before any script runs. Panning and zooming only change a CSS transform, so nothing is redrawn.

WebAssembly would not make it faster: for about 60 points, downloading and starting a WASM module costs more than the few lines of JavaScript that run here.

## Use

- `#hg` or `#rg` opens a view, `#en` the English version, e.g. `#rg-en`.
- `#<slug>` opens a group directly, e.g. `#hg-darmstadt` or `#hg-darmstadt-en`.
- When embedded, the plain mouse wheel and one-finger swipes scroll the host page; zoom with Ctrl/⌘ + wheel or two fingers. `?coop=0` turns this off.

```html
<iframe src="https://subsample.github.io/LG-maps/vwi-partner/" style="width:100%;height:80vh;min-height:560px;border:0" loading="lazy" title="VWI Partnerkarte"></iframe>
```

## Rebuild

Needs Rust (stable). From `build/`:

```sh
cargo run --release -- ../../logos/vwi
```

The argument is the folder with the logos, named `<slug>.webp` (see `logos/vwi/`). Groups without a file there get a "kein Logo" placeholder. To add an approved logo, put it into that folder and rebuild.

Data in `build/data/`:

- `hg.json`, `rg.json`: groups from vwi.org (December 2026), the same source as the `vwi/` map. HG Mannheim has no point on vwi.org; the map shows Hochschule Mannheim. The logos of HG Mannheim and HG Bukarest were checked by hand (they sit in `logos/pruefen/` in #6); copy them into the logo folder before a rebuild until they move to `logos/vwi/`.
- `regions.json`: the five student regions with colour and coordinator.
- `geo.json`: German outline, states, student regions, Regionalgruppen areas and neighbouring countries (GADM via deutschlandGeoJSON, Natural Earth). The areas are approximate, because vwi.org publishes no boundaries.

The build writes `index.html` and `logos.webp` into this folder.

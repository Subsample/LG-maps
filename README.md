# LG Maps

Interactive maps of student network groups, built as single self-contained HTML files.

| Map | Live | File |
| --- | --- | --- |
| ESTIEM Local Groups (Europe) | https://subsample.github.io/LG-maps/estiem/ | `estiem/index.html` |
| IAESTE member countries (world) and local committees (Germany) | https://subsample.github.io/LG-maps/iaeste/ | `iaeste/index.html` |
| VWI Hochschulgruppen and Regionalgruppen (Germany, plus Bucharest) | https://subsample.github.io/LG-maps/vwi/ | `vwi/index.html` |
| VWI Partnerkarte: standalone, fast map of all VWI groups with logos | https://subsample.github.io/LG-maps/vwi-partner/ | `vwi-partner/index.html` |
| Associations and the scientific network (Europe and world) | https://subsample.github.io/LG-maps/verbaende/ | `verbaende/index.html` |
| Potential network: overview of all layers, linking to the maps above | https://subsample.github.io/LG-maps/netzwerk/ | `netzwerk/index.html` |
| VDI Bezirksvereine (Germany) | https://subsample.github.io/LG-maps/vdi/ | `vdi/index.html` |
| Student investment clubs in the BVH (Germany and Austria) | https://subsample.github.io/LG-maps/boersen/ | `boersen/index.html` |
| My groups: every group I am active in or a member of | https://subsample.github.io/LG-maps/meine-gruppen/ | `meine-gruppen/index.html` |

Each map is one HTML file with its data and geometry built in. There is no backend. Only `vwi-partner/` has a build step (Rust, see [its README](vwi-partner/README.md)); its built files are committed.

Group logos sit in `logos/` and are loaded from there by the maps (`../logos/...`). If you host a map yourself, copy the `logos` folder next to the map folder; without it the maps still work and just show no logos. `logos/pruefen/` is a checklist page for reviewing the logos one by one.

## Embedding

Drop an iframe into the page, e.g. in an Elementor **HTML** widget:

```html
<iframe src="https://subsample.github.io/LG-maps/estiem/" style="width:100%;height:80vh;min-height:560px;border:0;border-radius:12px" loading="lazy" title="ESTIEM Local Groups Map"></iframe>
```

- `vwi/#en` opens the VWI map in English, `#de` in German. `#rg` opens the Regionalgruppen view, `#hg` the Hochschulgruppen view; they combine, e.g. `vwi/#rg-en`.
- The VWI map draws areas only roughly, because vwi.org publishes no boundaries:
  - Student regions (shown when you pick one or more regions, in the side panel or the top bar): every place belongs to the region of the nearest Hochschulgruppe, as the crow flies.
  - Regionalgruppen: districts and states assigned to a group by hand.
- All VWI map geometry sits in one shared topology, so borders line up exactly: German districts and states from GADM via [deutschlandGeoJSON](https://github.com/isellsoap/deutschlandGeoJSON) (highest detail level), neighbouring countries from Natural Earth 10m, with their border to Germany laid onto the German outline. Everything is simplified together.
- The top bar of the VWI map filters the Hochschulgruppen by student region and can highlight the groups that are also ESTIEM Local Groups.
  - The points show the place the VWI map gives for each group. RG România is placed at the centre of Bucharest.
- Bucharest lies outside the map; a pointer at the map's edge shows the distance and zooms out to it.
- The VWI's partner associations in Austria (WING) and Switzerland (VWI Schweiz) are named on the map, with links to their pages on vwi.org.
- `verbaende/#wi`, `#ingenieure`, `#wiwi` and `#wissenschaft` open the tabs of the associations map.
- `netzwerk/` holds a snapshot of the points of the other maps (as of 21.12.2026). After a bigger change to one of them, the overview needs a refresh. `netzwerk/#deutschland` and `#welt` open those views.
- `iaeste/#germany` opens the IAESTE map in the Germany view, `#world` in the world view.
- `vdi/#darmstadt` and `boersen/#darmstadt` open those maps on the group responsible for Darmstadt.
- `meine-gruppen/#darmstadt` opens the Darmstadt view.
- The VDI and BVH maps reuse the geometry of the VWI map (German states and neighbouring countries).
- When embedded, the plain mouse wheel and one-finger swipes scroll the host page. Zooming takes Ctrl/⌘ + scroll or two fingers. Add `?coop=0` to the URL to turn this off.

## Hosting it yourself

You are welcome to host a copy on your own server, for example on estiem.org. Copy the folder (or just its `index.html`) to any static web host and point the iframe at it. Keep the `LICENSE` file or the copyright notice with it.

The files load three things from external servers:

- d3 7.9.0 from cdnjs.cloudflare.com
- topojson-client 3.1.0 from cdn.jsdelivr.net
- fonts from Google Fonts (the VWI map uses Bitter and Carlito; on computers with Calibri installed, Calibri Light is used, as on vwi.org)

On a site that must not contact third-party servers (e.g. for GDPR reasons), download these files and change the `<script>` and `<link>` URLs at the top of the HTML to local copies.

## License

The code is under the [MIT License](LICENSE): copy, modify and host it freely, as long as the license notice stays with it.

Not covered by this license:

- **Names and logos.** The ESTIEM, IAESTE, VWI, VDI and BVH names and logos, and all group logos in `logos/` (including the IAESTE emblem shown in the IAESTE map and the VWI logo shown in the VWI map), belong to their organisations.
- **Third-party components.** These keep their own licenses:
  - d3 and topojson-client: ISC license.
  - World geometry: [Natural Earth](https://www.naturalearthdata.com/) (public domain), via the world-atlas package (ISC); the VWI map uses the 10m countries directly.
  - German state and district outlines: from [deutschlandGeoJSON](https://github.com/isellsoap/deutschlandGeoJSON) (Unlicense), based on GADM.
  - Fonts from Google Fonts: SIL Open Font License.

Group lists, links and contact details were taken from public pages (estiem.org, my.estiem.org, iaeste.org, iaeste.de) in November 2026, and for the VWI map from vwi.org in December 2026. The VDI list is from vdi.de, the BVH list and club logos from bvh.org, and the VWI group and association logos from the partner pages on vwi.org, all in December 2026. They change over time, so check them before relying on them.

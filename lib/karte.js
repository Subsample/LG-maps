/* Gemeinsamer Kern der Karten Netzwerk, Verbände, VDI und Börsenvereine. Braucht d3 und topojson-client.
   Das Land wird einmal gezeichnet und danach nur per transform bewegt. Die Punkte liegen in einer eigenen Ebene
   in Bildschirm-Pixeln, damit sie bei jedem Zoom gleich groß bleiben. */
const Karte = (() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const ZEICHEN = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ZEICHEN[c]);
  const norm = s => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ß/g, "ss").toLowerCase();
  const wenigBewegung = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const DARMSTADT = [8.6512, 49.8728];
  const STERN = d3.symbol(d3.symbolStar, 110)();

  const logoHTML = (datei, name) => datei ? `<div class="logo"><img src="../logos/${esc(datei)}" alt="Logo ${esc(name)}"></div>` : "";
  const linkHTML = (url, text) => url ? `<a href="${esc(url)}"${/^https?:/.test(url) ? ' target="_blank" rel="noopener"' : ""}>${esc(text)}</a>` : "";
  // Fehlende Logos verschwinden samt Rahmen (error-Ereignisse steigen nicht auf, daher capture)
  document.addEventListener("error", e => { if (e.target.tagName === "IMG") (e.target.closest(".logo") || e.target).remove(); }, true);

  /* Legt die Karte in `wrap` (enthält ein <svg>) an.
     land: GeoJSON-Features, grenzen: weitere Linien, ausschnitt: [[West, Süd], [Ost, Nord]] beim Start,
     maximal: größter erlaubter Ausschnitt, zoomMax: größter Zoom gegenüber dem Start,
     rand(breite, hoehe): freier Rand [oben, rechts, unten, links] in Pixeln,
     scrollt: true, wenn die Seite selbst scrollt (dann gelten die kooperativen Gesten immer),
     zeichne(): wird nach jeder Bewegung aufgerufen, leerKlick(): bei Klick neben die Punkte. */
  function erstelle({ wrap, land, grenzen = [], ausschnitt, maximal = ausschnitt, zoomMax = 24, rand = () => [16, 16, 16, 16], scrollt = false, zeichne, leerKlick }) {
    const svg = d3.select(wrap).select("svg");
    const gLand = svg.append("g"), gPunkte = svg.append("g");
    const ecken = ([[w, s], [o, n]]) => ({ type: "MultiPoint", coordinates: [[w, s], [o, s], [w, n], [o, n]] });
    const projektion = d3.geoMercator().fitSize([1000, 1000], ecken(ausschnitt));
    const pfad = d3.geoPath(projektion).digits(4);
    gLand.selectAll("path.land").data(land).join("path").attr("class", "land").attr("d", pfad);
    gLand.selectAll("path.grenze").data(grenzen).join("path").attr("class", "grenze").attr("d", pfad);

    let t = d3.zoomIdentity, breite = 0, hoehe = 0, aktuell = ausschnitt;
    const zoom = d3.zoom()
      .on("zoom", e => { t = e.transform; if (e.sourceEvent) aktuell = null; gLand.attr("transform", t); zeichne(); });
    svg.call(zoom).on("dblclick.zoom", null).on("click", () => leerKlick?.());

    function transformFuer(box) {
      const [[x0, y0], [x1, y1]] = d3.geoPath(projektion).bounds(ecken(box));
      const [o, r, u, l] = rand(breite, hoehe), b = Math.max(40, breite - l - r), h = Math.max(40, hoehe - o - u);
      const k = Math.min(b / Math.max(x1 - x0, 1e-6), h / Math.max(y1 - y0, 1e-6));
      return d3.zoomIdentity.translate(l + b / 2 - k * (x0 + x1) / 2, o + h / 2 - k * (y0 + y1) / 2).scale(k);
    }
    const bewege = (ziel, sanft) => (sanft && !wenigBewegung() ? svg.transition().duration(600) : svg.interrupt()).call(zoom.transform, ziel);
    const begrenzt = k => Math.min(zoom.scaleExtent()[1], Math.max(zoom.scaleExtent()[0], k));
    const mitteAuf = ([x, y], k) => {
      const [o, r, u, l] = rand(breite, hoehe);
      return d3.zoomIdentity.translate(l + (breite - l - r) / 2 - k * x, o + (hoehe - o - u) / 2 - k * y).scale(k);
    };

    function groesse() {
      const b = wrap.clientWidth, h = wrap.clientHeight;
      if (!b || !h || (b === breite && h === hoehe)) return;
      const mitte = breite && t.invert([breite / 2, hoehe / 2]);
      breite = b; hoehe = h;
      svg.attr("viewBox", `0 0 ${b} ${h}`);
      const start = transformFuer(ausschnitt).k;
      zoom.extent([[0, 0], [b, h]]).scaleExtent([Math.min(start, transformFuer(maximal).k) * .8, start * zoomMax]);
      const [[x0, y0], [x1, y1]] = d3.geoPath(projektion).bounds(ecken(maximal)), dx = (x1 - x0) * .4, dy = (y1 - y0) * .4;
      zoom.translateExtent([[x0 - dx, y0 - dy], [x1 + dx, y1 + dy]]);
      // Selbst verschobene Karten behalten beim Ändern der Fenstergröße Mitte und Zoom
      bewege(aktuell || !mitte ? transformFuer(aktuell || ausschnitt) : d3.zoomIdentity.translate(b / 2 - t.k * mitte[0], h / 2 - t.k * mitte[1]).scale(t.k));
    }

    const knoepfe = document.createElement("div");
    knoepfe.className = "zoom";
    knoepfe.innerHTML = '<button type="button" aria-label="Vergrößern">+</button><button type="button" aria-label="Verkleinern">−</button>';
    [1.7, 1 / 1.7].forEach((f, i) => knoepfe.children[i].addEventListener("click", () => { aktuell = null; svg.transition().duration(wenigBewegung() ? 0 : 250).call(zoom.scaleBy, f); }));
    wrap.append(knoepfe);
    gesten(wrap, svg, zoom, scrollt);

    const karte = {
      svg, ebene: gPunkte,
      get k() { return t.k; }, get breite() { return breite; }, get hoehe() { return hoehe; },
      get kMax() { return zoom.scaleExtent()[1]; },
      welt: (lon, lat) => projektion([lon, lat]),           // Koordinaten der Zeichenebene, unabhängig vom Zoom
      schirm: ([x, y]) => t.apply([x, y]),
      zeige(box, sanft = true) { aktuell = box; bewege(transformFuer(box), sanft); },
      fliege(punkt, k) { aktuell = null; bewege(mitteAuf(punkt, begrenzt(k)), true); },
      start() { groesse(); new ResizeObserver(groesse).observe(wrap); }
    };
    return karte;
  }

  /* Kooperative Gesten: Mausrad und ein Finger scrollen die Seite, die Karte reagiert auf Strg/⌘ + Mausrad und zwei Finger.
     Gilt eingebettet und auf Seiten, die selbst scrollen. ?coop=1 erzwingt es, ?coop=0 schaltet es ab. */
  function gesten(wrap, svg, zoom, scrollt) {
    const wahl = new URLSearchParams(location.search).get("coop");
    if (wahl === "0" || (wahl !== "1" && !scrollt && window.self === window.top)) return;
    wrap.classList.add("kooperativ");
    const taste = /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent) ? "⌘" : "Strg";
    const hinweis = document.createElement("div");
    hinweis.className = "hinweis"; hinweis.setAttribute("aria-hidden", "true");
    wrap.append(hinweis);
    let uhr;
    const zeige = text => { hinweis.textContent = text; hinweis.classList.add("an"); clearTimeout(uhr); uhr = setTimeout(() => hinweis.classList.remove("an"), 1300); };
    zoom.filter(e => {
      if (e.type === "wheel") { if (e.ctrlKey || e.metaKey) return true; zeige(`${taste} + Scrollen zum Zoomen`); return false; }
      if (e.type.startsWith("touch")) return e.touches.length >= 2;
      return !e.ctrlKey && !e.button;
    });
    // Strg + Mausrad in normalem Tempo; Trackpad-Pinch (kleine Werte) bleibt direkt
    zoom.wheelDelta(e => -e.deltaY * (e.deltaMode === 1 ? .05 : e.deltaMode ? 1 : .002) * (e.ctrlKey && Math.abs(e.deltaY) < 50 ? 10 : 1));
    let x0 = 0;
    svg.on("touchstart.hinweis", e => { x0 = e.touches[0].clientX; }, { passive: true })
      .on("touchmove.hinweis", e => { if (e.touches.length === 1 && Math.abs(e.touches[0].clientX - x0) > 30) zeige("Karte mit zwei Fingern bewegen"); }, { passive: true });
  }

  /* Fasst Punkte zusammen, die sich beim Zoom k überdecken würden. punkte: [{ xy }], radius(n): Radius eines Bündels.
     Ergebnis: [{ xy, punkte }]; zwei Bündel haben immer mindestens `luft` Pixel Abstand. */
  function buendle(punkte, k, radius, luft = 3) {
    let gruppen = punkte.map(p => ({ xy: p.xy, punkte: [p] }));
    for (let fertig = false; !fertig;) {
      fertig = true;
      const rest = [];
      for (const g of gruppen) {
        let ziel = null, nah = Infinity;
        for (const h of rest) {
          const d = Math.hypot(g.xy[0] - h.xy[0], g.xy[1] - h.xy[1]) * k;
          if (d < radius(g.punkte.length) + radius(h.punkte.length) + luft && d < nah) { nah = d; ziel = h; }
        }
        if (!ziel) { rest.push(g); continue; }
        const a = ziel.punkte.length, b = g.punkte.length;
        ziel.xy = [0, 1].map(i => (ziel.xy[i] * a + g.xy[i] * b) / (a + b));
        ziel.punkte = ziel.punkte.concat(g.punkte);
        fertig = false;
      }
      gruppen = rest;
    }
    return gruppen;
  }

  /* Schiebt Punkte beim Zoom k gerade so weit auseinander, dass sie sich nicht überdecken.
     punkte: [{ xy, r, fest }], r in Pixeln; feste Punkte bleiben am Ort. Ergebnis: Versatz [dx, dy] in Pixeln je Punkt. */
  function entzerre(punkte, k, luft = 1.5) {
    const knoten = punkte.map(p => ({ x: p.xy[0] * k, y: p.xy[1] * k, x0: p.xy[0] * k, y0: p.xy[1] * k, r: p.r, ...(p.fest && { fx: p.xy[0] * k, fy: p.xy[1] * k }) }));
    d3.forceSimulation(knoten).stop()
      .force("x", d3.forceX(n => n.x0).strength(.12)).force("y", d3.forceY(n => n.y0).strength(.12))
      .force("abstand", d3.forceCollide(n => n.r + luft).strength(1).iterations(3)).tick(90);
    return knoten.map(n => [n.x - n.x0, n.y - n.y0]);
  }

  /* Wählt Beschriftungen aus, die weder Punkte noch andere Namen überdecken. namen: [{ x, y, r, text, vorrang }] in Pixeln,
     hindernisse: [{ x, y, r }]. Ergebnis: [{ ...name, tx, ty, anker }] */
  function beschrifte(namen, hindernisse, breite, hoehe) {
    const kaesten = [], gewaehlt = [];
    const frei = (b, eigen) => b[0] >= 2 && b[2] <= breite - 2 && b[1] >= 2 && b[3] <= hoehe - 2
      && !kaesten.some(c => b[0] < c[2] && b[2] > c[0] && b[1] < c[3] && b[3] > c[1])
      && !hindernisse.some(h => (h.x !== eigen.x || h.y !== eigen.y) && Math.hypot(Math.max(b[0], Math.min(h.x, b[2])) - h.x, Math.max(b[1], Math.min(h.y, b[3])) - h.y) < h.r + 1);
    for (const n of [...namen].sort((a, b) => (b.vorrang || 0) - (a.vorrang || 0))) {
      if (n.x < -50 || n.y < -50 || n.x > breite + 50 || n.y > hoehe + 50) continue;
      const w = n.text.length * 6.7 + 4, d = n.r + 5;
      const lagen = [[d, 4, "start", 0], [-d, 4, "end", -w], [0, -d, "middle", -w / 2], [0, d + 9, "middle", -w / 2]];
      const kasten = ([dx, dy, , l]) => [n.x + dx + (l === -w / 2 ? l : l ? -w : 0), n.y + dy - 11, n.x + dx + (l === -w / 2 ? -l : l ? 0 : w), n.y + dy + 3];
      // Wichtige Namen erscheinen immer, notfalls dort, wo sie am wenigsten verdecken
      const verdeckt = l => { const b = kasten(l); return hindernisse.filter(h => h.x > b[0] - h.r && h.x < b[2] + h.r && h.y > b[1] - h.r && h.y < b[3] + h.r && (h.x !== n.x || h.y !== n.y)).length; };
      const lage = lagen.find(l => frei(kasten(l), n)) || (n.vorrang >= 9 ? lagen[d3.minIndex(lagen, verdeckt)] : null);
      if (!lage) continue;
      kaesten.push(kasten(lage));
      gewaehlt.push({ ...n, tx: n.x + lage[0], ty: n.y + lage[1], anker: lage[2] });
    }
    return gewaehlt;
  }
  const zeichneNamen = (ebene, namen) => ebene.selectAll("text.name").data(namen, d => d.id).join("text").attr("class", "name")
    .attr("x", d => d.tx).attr("y", d => d.ty).attr("text-anchor", d => d.anker).text(d => d.text);

  /* Macht eine SVG-Auswahl per Maus und Tastatur bedienbar */
  const klickbar = (auswahl, name, aktion) => auswahl.attr("role", "button").attr("tabindex", 0).attr("aria-label", name)
    .on("click", (e, d) => { e.stopPropagation(); aktion(d); })
    .on("keydown", (e, d) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); aktion(d); } });

  return { $, esc, norm, erstelle, buendle, entzerre, beschrifte, zeichneNamen, klickbar, logoHTML, linkHTML, wenigBewegung, DARMSTADT, STERN };
})();

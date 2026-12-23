/* Karte mit Vereinsliste, genutzt von VDI und Börsenvereinen. Jeder Verein: { name, kurz?, ort, land, lat, lon, logo?, darmstadt? } */
"use strict";
function vereinskarte({ vereine, einheit, sitz, ausschnitt, zahlen, links, hinweis }) {
  const { $, esc, norm } = Karte;
  const RAUTE = d3.symbol(d3.symbolDiamond, 210)(), AUSLAND = ["Österreich", "Schweiz"];
  const vergleiche = new Intl.Collator("de").compare;
  const schmal = matchMedia("(max-width: 760px)");
  let wahl = null, suche = "", stufe = null, sichtbar = vereine;

  const symbol = (klasse, pfad) => `<svg viewBox="-9 -9 18 18" class="${klasse}"><path d="${pfad}"/></svg>`;
  $("zahlen").innerHTML = zahlen.map(([n, text]) => `<div><dt>${esc(text)}</dt><dd>${n}</dd></div>`).join("");
  $("legende").innerHTML = `<span>${symbol("sitz", RAUTE)}${esc(sitz.name)}</span><span>${symbol("stern", Karte.STERN)}Darmstadt</span><span><i class="dot"></i>${esc(einheit)}</span>`;

  /* ---------- Karte ---------- */
  const flaechen = name => topojson.feature(GEO_DE, GEO_DE.objects[name]).features;
  const land = [...flaechen("countries"), ...flaechen("de")];
  const karte = Karte.erstelle({
    wrap: $("karte"),
    land,
    grenzen: [topojson.mesh(GEO_DE, GEO_DE.objects.de_states, (a, b) => a !== b)],
    ausschnitt, zoomMax: 20, rand: b => b < 560 ? [16, 12, 16, 12] : [20, 20, 20, 20], scrollt: schmal.matches, zeichne, leerKlick: () => waehle(null)
  });
  karte.svg.selectAll("path.land").classed("inland", d => d === land.at(-1));
  const gPunkte = karte.ebene.append("g"), gNamen = karte.ebene.append("g");
  const knoten = vereine.map((v, id) => ({ ...v, id, r: 6.5, xy: karte.welt(v.lon, v.lat), text: norm([v.name, v.kurz, v.ort, v.land].join(" ")) }));
  const zentrale = { ...sitz, id: "sitz", r: 12, fest: true, xy: karte.welt(sitz.lon, sitz.lat) };
  sichtbar = knoten;
  const gSitz = gPunkte.append("g").attr("class", "sitz");
  gSitz.append("path").attr("d", RAUTE);

  function zeichne() {
    const s = Math.round(Math.log2(karte.k) * 4);
    if (s !== stufe) {
      stufe = s;
      const alle = [zentrale, ...sichtbar], versatz = Karte.entzerre(alle, karte.k);
      alle.forEach((n, i) => { n.versatz = versatz[i]; });
      gPunkte.selectAll("g.punkt").data(sichtbar, d => d.id).join(enter => {
        const g = enter.append("g").attr("class", d => d.darmstadt ? "punkt da" : "punkt");
        g.append("circle").attr("class", "treffer").attr("r", 11);
        g.filter(d => !d.darmstadt).append("circle").attr("class", "kern").attr("r", d => d.r);
        g.filter(d => d.darmstadt).append("path").attr("class", "kern").attr("d", d3.symbol(d3.symbolStar, 170)());
        g.append("title").text(d => `${d.name}, ${d.ort}`);
        return g.call(Karte.klickbar, d => `${d.name}, ${d.ort}`, d => waehle(d));
      });
    }
    const ort = n => { const [x, y] = karte.schirm(n.xy); return { x: x + n.versatz[0], y: y + n.versatz[1], r: n.r, id: n.id, n }; };
    const orte = sichtbar.map(ort), haupt = ort(zentrale);
    gPunkte.selectAll("g.punkt").data(orte, d => d.id).attr("transform", d => `translate(${d.x},${d.y})`).datum(d => d.n).classed("gewaehlt", d => d === wahl);
    gSitz.attr("transform", `translate(${haupt.x},${haupt.y})`);
    const nah = karte.k >= karte.kMax / 20 * 1.8;
    const namen = orte.flatMap(o => o.n === wahl ? { ...o, text: o.n.kurz || o.n.name, vorrang: 10 }
      : o.n.darmstadt ? { ...o, text: o.n.kurz || o.n.ort, vorrang: 7 } : nah ? { ...o, text: o.n.kurz || o.n.ort } : []);
    Karte.zeichneNamen(gNamen, Karte.beschrifte([{ ...haupt, text: sitz.name, vorrang: 9 }, ...namen], [haupt, ...orte], karte.breite, karte.hoehe));
  }

  /* ---------- Liste und Infokarte ---------- */
  function zeigeListe() {
    const gruppen = d3.groups(sichtbar, v => v.land)
      .sort(([a], [b]) => AUSLAND.includes(a) - AUSLAND.includes(b) || vergleiche(a, b));
    $("liste").innerHTML = gruppen.map(([land, vs]) => `<h2>${esc(land)} (${vs.length})</h2>`
      + [...vs].sort((a, b) => vergleiche(a.ort, b.ort) || vergleiche(a.name, b.name)).map(v => `<button type="button" data-id="${v.id}"${v === wahl ? ' aria-current="true"' : ""}>
        ${v.logo ? `<span class="logo"><img src="../logos/${esc(v.logo)}" alt="" loading="lazy"></span>` : '<i class="dot"></i>'}
        <span>${v.darmstadt ? '<span class="da">★</span> ' : ""}${esc(v.name)}<small>${esc(v.ort)}</small></span></button>`).join("")).join("")
      || '<p class="leer">Nichts gefunden.</p>';
  }
  function waehle(v, fliege) {
    wahl = v;
    const card = $("card");
    card.hidden = !v;
    if (v) {
      card.innerHTML = `<button type="button" class="zu" aria-label="Schließen">×</button>${Karte.logoHTML(v.logo, v.name)}
        <h2>${esc(v.name)}</h2><div class="ort">${esc(v.ort === v.land ? v.ort : `${v.ort}, ${v.land}`)}</div>
        ${v.darmstadt && hinweis ? `<div class="art">${esc(hinweis)}</div>` : ""}
        <div class="links">${links(v).map(([text, url]) => Karte.linkHTML(url, `${text} ↗`)).join("")}</div>`;
      card.querySelector(".zu").onclick = () => waehle(null);
    }
    $("liste").querySelectorAll("button").forEach(b => b.toggleAttribute("aria-current", false) || (v && +b.dataset.id === v.id && b.setAttribute("aria-current", "true")));
    if (v && fliege) {
      if (schmal.matches) $("karte").scrollIntoView({ block: "start", behavior: Karte.wenigBewegung() ? "auto" : "smooth" });
      karte.fliege(v.xy, Math.max(karte.k, karte.kMax / 5));
    }
    zeichne();
  }
  $("liste").onclick = e => { const b = e.target.closest("button"); if (b) waehle(knoten[b.dataset.id], true); };
  $("suche").oninput = e => {
    suche = norm(e.target.value.trim());
    sichtbar = knoten.filter(v => v.text.includes(suche));
    stufe = null;
    if (wahl && !sichtbar.includes(wahl)) waehle(null);
    zeigeListe();
    zeichne();
  };
  addEventListener("keydown", e => { if (e.key === "Escape" && wahl) waehle(null); });
  const ausHash = () => { if (location.hash === "#darmstadt") waehle(knoten.find(v => v.darmstadt), true); };
  addEventListener("hashchange", ausHash);

  zeigeListe();
  karte.start();
  ausHash();
}

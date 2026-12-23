(() => {
"use strict";
const { $, esc } = Karte;
const AUSSCHNITTE = { europa: [[-11, 36.5], [36, 64.5]], welt: [[-168, -48], [178, 72]] };
const LOGOS = { vwi: "vwi.webp", estiem: "estiem.webp", wing: "wing.webp", vwich: "vwich.webp", vdi: "vdi.svg", ffbt: "ffbt.webp" };
const zahl = n => n.toLocaleString("de-DE");
const marke = d => d.est ? '<span class="marke">Schätzung</span>' : "";
const art = d => !d.v ? "ohne" : d.est ? "schaetzung" : d.gen ? "gesamt" : "belegt";
const flaeche = d3.scaleSqrt().range([4, 30]);

let tab = "wi", T = VERBAENDE.wi, wahl = null, typen = new Set(), punkte = [], stufe = null;

/* ---------- Karte ---------- */
const karte = Karte.erstelle({
  wrap: $("karte"), scrollt: true,
  land: topojson.feature(GEO_WELT, GEO_WELT.objects.laender).features,
  ausschnitt: AUSSCHNITTE.europa, maximal: AUSSCHNITTE.welt, zoomMax: 30,
  rand: b => b >= 900 ? [20, 380, 20, 20] : [16, 16, 16, 16], zeichne
});
$("karte").append($("card"));
const gPunkte = karte.ebene.append("g"), gNamen = karte.ebene.append("g");
// Schmale Bildschirme: Infokarte unter der Karte statt darüber
const platz = matchMedia("(min-width: 900px)");
const setzeCard = () => platz.matches ? $("karte").append($("card")) : $("karte").after($("card"));
platz.addEventListener("change", setzeCard);
setzeCard();

function zeichne() {
  const s = Math.round(Math.log2(karte.k) * 4);
  if (s !== stufe) {
    stufe = s;
    // Große Kreise dürfen sich berühren, ihre Mitten nicht: So bleibt jede Organisation antippbar
    const versatz = Karte.entzerre(punkte.map(p => ({ xy: p.xy, r: Math.min(p.r, 12) })), karte.k);
    punkte.forEach((p, i) => { p.versatz = versatz[i]; });
    gPunkte.selectAll("g.punkt").data(punkte, p => p.id).join(enter => {
      const g = enter.append("g").attr("class", p => `punkt typ-${p.d.k} ${art(p.d)}`);
      g.append("circle").attr("class", "treffer").attr("r", p => Math.max(13, p.r));
      g.append("circle").attr("class", "kern").attr("r", p => p.r);
      g.append("title").text(p => `${p.d.s}: ${p.d.m}`);
      return g.call(Karte.klickbar, p => `${p.d.n}, ${p.d.m}`, p => waehle(p.d));
    }).order();
  }
  const orte = punkte.map(p => { const [x, y] = karte.schirm(p.xy); return { id: p.id, d: p.d, x: x + p.versatz[0], y: y + p.versatz[1], r: p.r }; });
  gPunkte.selectAll("g.punkt").attr("transform", p => `translate(${karte.schirm(p.xy).map((c, j) => c + p.versatz[j])})`).classed("gewaehlt", p => p.d === wahl);
  Karte.zeichneNamen(gNamen, Karte.beschrifte(orte.map(o => ({ ...o, text: o.d.s, vorrang: o.d === wahl ? 10 : o.d.k === "A" ? 2 : 1 })), orte, karte.breite, karte.hoehe));
}
function setzePunkte() {
  flaeche.domain([0, d3.max(T.D, d => d.v || 0)]);
  // Große zuerst, damit kleine Kreise oben liegen
  punkte = T.D.filter(d => typen.has(d.k)).sort((a, b) => (b.v || 0) - (a.v || 0))
    .map(d => ({ d, id: `${tab}-${d.id}`, xy: karte.welt(d.lon, d.lat), r: d.v ? Math.max(6, flaeche(d.v)) : 6.5 }));
  stufe = null;
}
function zeige(name, sanft = true) {
  $("ausschnitt").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b.dataset.a === name));
  karte.zeige(AUSSCHNITTE[name], sanft);
}
$("ausschnitt").onclick = e => { const b = e.target.closest("button"); if (b) zeige(b.dataset.a); };

function waehle(d) {
  wahl = d;
  const typ = T.cat[d.k];
  $("card").className = `card typ-${d.k}`;
  $("card").scrollTop = 0;
  $("card").innerHTML = `${Karte.logoHTML(LOGOS[d.id] && `verbaende/${LOGOS[d.id]}`, d.s)}
    <div class="art"><i class="dot"></i>${esc(typ.n)} · ${esc(d.c)}</div><h2>${esc(d.n)}</h2>
    <div class="zahl">${esc(d.m)}${marke(d)}</div>${d.b ? `<div class="grundlage">${esc(d.b)}</div>` : ""}
    <dl>${d.st ? `<dt>Stand</dt><dd>${esc(d.st)}</dd>` : ""}<dt>Gegründet</dt><dd>${esc(d.y)}</dd></dl>
    <p>${esc(d.w)}</p>${d.net ? `<p><b>International vernetzt:</b> ${esc(d.net)}</p>` : ""}
    ${Karte.linkHTML(d.src, `Quelle: ${d.sn}`)}`;
  zeichne();
}

/* ---------- Reiter ---------- */
const zeigeTypen = () => $("typen").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", typen.has(b.dataset.k)));
$("typen").onclick = e => {
  const b = e.target.closest("button");
  if (!b) return;
  if (!typen.delete(b.dataset.k)) typen.add(b.dataset.k);
  zeigeTypen(); setzePunkte(); zeichne();
};

function balken(liste) {
  return liste.map(d => `<div class="balken typ-${d.k}"><div class="wer">${esc(d.s)}${marke(d)}<small>${esc(d.c)}, ${esc(d.st || "Stand k. A.")}</small></div>
    <div class="spur"><i${d.est ? ' class="geschaetzt"' : ""} style="width:${Math.max(1.2, d.v / liste[0].v * 100)}%"></i></div>
    <div class="wert">${d.est ? "≈ " : ""}${zahl(d.v)}</div></div>`).join("");
}
function zeigeReiter() {
  tab = Object.hasOwn(VERBAENDE, location.hash.slice(1)) ? location.hash.slice(1) : "wi";
  T = VERBAENDE[tab];
  typen = new Set(Object.keys(T.cat));
  document.querySelectorAll("nav a").forEach(a => { if (a.hash === `#${tab}`) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
  $("titel").textContent = T.h1;
  $("einleitung").textContent = T.intro.replace("{n}", T.D.length);
  $("zahlen").innerHTML = T.stats.map(([n, text]) => `<div><dt>${esc(text)}</dt><dd>${esc(n)}</dd></div>`).join("");
  $("typen").innerHTML = Object.entries(T.cat).map(([k, c]) => `<button type="button" data-k="${k}" class="typ-${k}"><i class="dot"></i>${esc(c.n)}</button>`).join("");
  zeigeTypen();

  $("balkentext").textContent = T.barintro;
  $("balken").innerHTML = T.groups.map(([titel, passt]) => {
    const liste = T.D.filter(passt).sort((a, b) => b.v - a.v);
    return liste.length ? `<h3>${esc(titel)}</h3>${balken(liste)}` : "";
  }).join("");
  $("tabelle").innerHTML = [...T.D].sort((a, b) => a.k.localeCompare(b.k) || (b.v || 0) - (a.v || 0)).map(d => `<tr>
    <td data-titel="Organisation"><button type="button" data-id="${esc(d.id)}" class="typ-${d.k}"><i class="dot"></i>${esc(d.n)}</button></td>
    <td data-titel="Land">${esc(d.c)}</td><td data-titel="Typ">${esc(T.cat[d.k].sh)}</td>
    <td data-titel="Mitglieder"><span>${esc(d.m)}${marke(d)}${d.st ? ` <small>(${esc(d.st)})</small>` : ""}</span></td>
    <td data-titel="Vernetzt">${esc(d.net)}</td><td data-titel="Quelle">${Karte.linkHTML(d.src, d.sn)}</td></tr>`).join("");
  $("fazittitel").textContent = T.insh;
  $("fazit").innerHTML = T.ins.map(([titel, text], i) => `<div class="typ-${"ACD"[i]}"><h3>${esc(titel)}</h3><p>${esc(text)}</p></div>`).join("");

  setzePunkte();
  waehle(T.D.find(d => d.id === T.sel));
  zeige("europa", false);
}
$("tabelle").onclick = e => {
  const b = e.target.closest("button");
  if (!b) return;
  const d = T.D.find(x => x.id === b.dataset.id);
  if (!typen.has(d.k)) { typen.add(d.k); zeigeTypen(); setzePunkte(); }
  const [[w, s], [o, n]] = AUSSCHNITTE.europa;
  zeige(d.lon < w || d.lon > o || d.lat < s || d.lat > n ? "welt" : "europa");
  waehle(d);
  $("karte").scrollIntoView({ behavior: Karte.wenigBewegung() ? "auto" : "smooth", block: "center" });
};
addEventListener("hashchange", () => { zeigeReiter(); scrollTo(0, 0); });

setzePunkte();
karte.start();
zeigeReiter();
})();

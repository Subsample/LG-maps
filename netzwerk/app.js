(() => {
"use strict";
const { $, esc } = Karte;

const EBENEN = [
  { id: "estiem", wer: "Studierende in Europa", titel: "ESTIEM Local Groups", einheit: "Local Groups", karte: "../estiem/#de", an: true,
    text: "Europäischer Studierendenverband für Wirtschaftsingenieure, 1990 in Darmstadt erdacht." },
  { id: "vwi", wer: "Studierende und Berufstätige", titel: "VWI Hochschul- & Regionalgruppen", einheit: "Gruppen", karte: "../vwi/#de", an: true,
    text: "Hochschulgruppen für Studierende, Regionalgruppen für Berufstätige.",
    teile: [["Hochschulgruppen", "../vwi/#hg-de"], ["Regionalgruppen", "../vwi/#rg-de"]] },
  { id: "verb", wer: "Berufsverbände weltweit", titel: "Verbände weltweit", einheit: "Verbände", karte: "../verbaende/#wi", an: true,
    text: "Wirtschaftsingenieur-, Ingenieur- und Ökonomenverbände in Europa und der Welt.",
    teile: [["WI", "../verbaende/#wi"], ["Ingenieure", "../verbaende/#ingenieure"], ["Wirtschaftswiss.", "../verbaende/#wiwi"]] },
  { id: "sci", wer: "Forschung und Lehre weltweit", titel: "Wissenschaftliches Netzwerk", einheit: "Gesellschaften", karte: "../verbaende/#wissenschaft", an: true,
    text: "Fakultätentag, Professoren-Netzwerke und Fachgesellschaften bis zu den Weltdachverbänden." },
  { id: "iaeste", wer: "Technik-Studierende weltweit", titel: "IAESTE", einheit: "Komitees", karte: "../iaeste/#world", an: false,
    text: "Praktikumsaustausch für Technik-Studierende, weltweit und mit Lokalkomitees in Deutschland.",
    teile: [["Welt", "../iaeste/#world"], ["Deutschland", "../iaeste/#germany"]] }
];
const AUSSCHNITTE = { deutschland: [[5.5, 47.2], [15.2, 55.1]], europa: [[-11, 35.5], [42, 66]], welt: [[-168, -48], [178, 72]] };
const PARTNER = ["WING", "VWI Schweiz", "ESTIEM", "VDI", "Fakultätentag WI", "EPIEM"];
const NAMEN_AB = 42;       // Pixel je Längengrad, ab denen Ortsnamen erscheinen
const GLEICHER_ORT = .15;  // Grad: So nah beieinander gilt als ein Ort

/* ---------- Seite um die Karte ---------- */
$("ebenen").innerHTML = EBENEN.map(l => `<article class="ebene c-${l.id}${l.an ? "" : " aus"}">
  <span class="wer">${esc(l.wer)}</span><h2>${esc(l.titel)}</h2>
  <div class="zahl"><b>${NETZ[l.id].length}</b>${esc(l.einheit)}</div>
  <p>${esc(l.text)}</p>
  ${l.teile ? `<div class="teile">${l.teile.map(([t, u]) => `<a href="${u}">${esc(t)}</a>`).join(" · ")}</div>` : ""}
  <a class="oeffnen" href="${l.karte}">Karte öffnen</a>
  <label><input type="checkbox" value="${l.id}"${l.an ? " checked" : ""}>auf der Karte</label></article>`).join("");
$("legende").innerHTML = EBENEN.map(l => `<span class="c-${l.id}"><i class="dot"></i>${esc(l.titel)}</span>`).join("")
  + `<span><svg width="22" height="22" viewBox="-11 -11 22 22"><circle r="9" fill="none" stroke="var(--mute)" stroke-width="3"/><text y="3.5" text-anchor="middle" font-size="10" font-weight="700" fill="currentColor">5</text></svg>mehrere Gruppen, Farben nach Anteil</span>
  <span><svg width="16" height="16" viewBox="-8 -8 16 16"><path class="stern" d="${Karte.STERN}"/></svg>Darmstadt</span>
  <span><svg width="22" height="10"><path class="verbindung" d="M1 8Q11 0 21 8"/></svg>Verbindung des VWI</span>`;
$("text-estiem").textContent = `${NETZ.hgMitEstiem} VWI-Hochschulgruppen sind zugleich ESTIEM Local Groups. ESTIEM selbst wurde 1990 in Darmstadt erdacht; heute gibt es ${NETZ.estiem.length} Local Groups.`;
$("stand").textContent = NETZ.stand;

/* ---------- Karte ---------- */
const radius = n => n === 1 ? 7 : Math.min(25, 11 + 1.7 * Math.sqrt(n));
const kuchen = d3.pie().value(d => d.n).sort(null), bogen = d3.arc();
let wahl = null, liste = null, stufe = null, buendel = [];

const karte = Karte.erstelle({
  wrap: $("karte"), scrollt: true,
  land: topojson.feature(GEO_WELT, GEO_WELT.objects.laender).features,
  grenzen: [topojson.feature(GEO_BUNDESLAENDER, GEO_BUNDESLAENDER.objects.bundeslaender)],
  ausschnitt: AUSSCHNITTE.europa, maximal: AUSSCHNITTE.welt, zoomMax: 60,
  rand: () => [24, 24, 24, 24], zeichne, leerKlick: () => waehle(null)
});
const gLinien = karte.ebene.append("g"), gPunkte = karte.ebene.append("g"), gNamen = karte.ebene.append("g");
const punkte = EBENEN.flatMap((l, i) => NETZ[l.id].map((d, j) => ({ ...d, ebene: l, rang: i, id: l.id + j, xy: karte.welt(d.lon, d.lat) })));
const heim = karte.welt(...Karte.DARMSTADT);
const grad = karte.welt(1, 0)[0] - karte.welt(0, 0)[0];
const vwiSitz = punkte.find(p => p.ebene.id === "verb" && p.kurz === "VWI");
const partner = PARTNER.map(s => punkte.find(p => p.kurz === s && (p.ebene.id === "verb" || p.ebene.id === "sci"))).filter(Boolean);

const spanne = (ps, i) => d3.extent(ps, p => i ? p.lat : p.lon);
const einOrt = ps => [0, 1].every(i => { const [a, b] = spanne(ps, i); return b - a < GLEICHER_ORT; });
const inDarmstadt = p => Math.abs(p.lon - Karte.DARMSTADT[0]) < .06 && Math.abs(p.lat - Karte.DARMSTADT[1]) < .06;
const ortsname = ps => (ps.find(p => p.ebene.id === "vwi" && p.karte.includes("#hg")) || ps.find(p => p.ebene.id === "estiem") || ps[0]).kurz;

// Neu bündeln nur bei merklich anderem Zoom, sonst springen die Punkte beim Zoomen
function buendleNeu() {
  const s = Math.round(Math.log2(karte.k) * 3);
  if (s === stufe) return;
  stufe = s;
  buendel = Karte.buendle(punkte.filter(p => p.ebene.an), 2 ** (s / 3), radius).map(b => {
    const ps = b.punkte.sort((a, c) => a.rang - c.rang);
    return { ...b, punkte: ps, id: ps.map(p => p.id).join(), r: radius(ps.length), heim: ps.some(inDarmstadt), einOrt: einOrt(ps),
      teile: d3.rollups(ps, g => g.length, p => p.ebene.id).map(([ebene, n]) => ({ ebene, n })) };
  });
  gPunkte.selectAll("g.punkt").data(buendel, b => b.id).join(enter => {
    const g = enter.append("g").attr("class", b => b.punkte.length > 1 ? "punkt buendel" : `punkt c-${b.punkte[0].ebene.id}`);
    g.append("circle").attr("class", "treffer").attr("r", b => Math.max(16, b.r));
    g.append("circle").attr("class", "kern").attr("r", b => b.r);
    const viele = g.filter(b => b.punkte.length > 1);
    viele.selectAll("path").data(b => kuchen(b.teile).map(a => ({ ...a, r: b.r }))).join("path")
      .attr("class", a => `c-${a.data.ebene}`).attr("d", a => bogen({ ...a, innerRadius: a.r - 5.5, outerRadius: a.r - 1.5, padAngle: a.endAngle - a.startAngle > 6.2 ? 0 : .12 }));
    viele.append("text").attr("dy", "4").text(b => b.punkte.length);
    g.filter(b => b.heim).append("path").attr("class", "stern").attr("d", Karte.STERN).attr("transform", b => `translate(${b.r * .8},${-b.r * .8})`);
    return g.call(Karte.klickbar, b => b.punkte.length > 1 ? `${b.punkte.length} Gruppen${b.einOrt ? " in " + ortsname(b.punkte) : ""}` : b.punkte[0].name, oeffne);
  });
}

function zeichne() {
  buendleNeu();
  const orte = buendel.map(b => { const [x, y] = karte.schirm(b.xy); return { b, id: b.id, x, y, r: b.r }; });
  const zu = new Map(orte.flatMap(o => o.b.punkte.map(p => [p, o])));
  gPunkte.selectAll("g.punkt").attr("transform", b => { const [x, y] = karte.schirm(b.xy); return `translate(${x},${y})`; })
    .classed("gewaehlt", b => b.punkte.includes(wahl) || b.punkte === liste);

  const ab = zu.get(vwiSitz) || (([x, y]) => ({ x, y }))(karte.schirm(vwiSitz.xy));
  const ziele = [...new Set(partner.map(p => zu.get(p)))].filter(z => z && z !== ab);
  gLinien.selectAll("path").data(ziele, z => z.id).join("path").attr("class", "verbindung").attr("d", z => {
    const dx = z.x - ab.x, dy = z.y - ab.y;
    return `M${ab.x},${ab.y}Q${ab.x + dx / 2 - dy * .16},${ab.y + dy / 2 + dx * .16} ${z.x},${z.y}`;
  });

  const nah = karte.k * grad >= NAMEN_AB;
  const namen = orte.flatMap(o => {
    if (o.b.punkte.includes(wahl)) return { ...o, text: wahl.kurz, vorrang: 10 };
    if (o.b.heim && (nah || o.b.einOrt)) return { ...o, text: "Darmstadt", vorrang: 8 };
    return nah && o.b.einOrt ? { ...o, text: ortsname(o.b.punkte), vorrang: o.b.punkte.length / 10 } : [];
  });
  const [hx, hy] = karte.schirm(heim), sternFrei = !orte.some(o => o.b.heim);
  gNamen.selectAll("path.stern").data(sternFrei ? [0] : []).join("path").attr("class", "stern").attr("d", Karte.STERN).attr("transform", `translate(${hx},${hy})`);
  if (sternFrei) namen.push({ id: "heim", x: hx, y: hy, r: 8, text: "Darmstadt", vorrang: 8 });
  Karte.zeichneNamen(gNamen, Karte.beschrifte(namen, orte, karte.breite, karte.hoehe));
}

/* ---------- Auswahl ---------- */
function oeffne(b) {
  const ps = b.punkte;
  if (ps.length === 1) return waehle(ps[0]);
  if (b.einOrt) return waehle(null, ps);
  waehle(null);
  // Den Ausschnitt so wählen, dass das Bündel sicher auseinanderfällt
  const [[w, o], [s, n]] = [spanne(ps, 0), spanne(ps, 1)];
  const kPassend = Math.min((karte.breite - 120) / ((o - w) * grad || 1e-6), (karte.hoehe - 120) / ((n - s) * grad * 1.6 || 1e-6));
  karte.fliege(karte.welt((w + o) / 2, (s + n) / 2), Math.max(karte.k * 1.7, kPassend));
}
function waehle(p, gruppe = null) {
  wahl = p; liste = gruppe;
  const card = $("card"), l = p?.ebene;
  card.hidden = !p && !gruppe;
  card.className = `card${l ? ` c-${l.id}` : ""}`;
  const zu = '<button type="button" class="zu" aria-label="Schließen">×</button>';
  if (p) {
    card.innerHTML = `${zu}${Karte.logoHTML(p.logo, p.name)}<div class="art"><i class="dot"></i>${esc(l.titel)}</div>
      <h3>${esc(p.name)}</h3><div class="ort">${esc(p.ort)}</div>
      <div class="links">${Karte.linkHTML(p.karte || l.karte, "In der Einzelkarte ansehen")}${Karte.linkHTML(p.web, `${p.webText || "Website"} ↗`)}</div>`;
  } else if (gruppe) {
    card.innerHTML = `${zu}<h3>${esc(ortsname(gruppe))}</h3><div class="ort">${gruppe.length} Gruppen an diesem Ort</div>
      <ul>${gruppe.map((q, i) => `<li><button type="button" data-i="${i}" class="c-${q.ebene.id}"><i class="dot"></i>${esc(q.name)}</button></li>`).join("")}</ul>`;
    card.querySelector("ul").onclick = e => { const b = e.target.closest("button"); if (b) waehle(gruppe[b.dataset.i]); };
  }
  if (p || gruppe) card.querySelector(".zu").onclick = () => waehle(null);
  zeichne();
}
document.addEventListener("keydown", e => { if (e.key === "Escape" && (wahl || liste)) waehle(null); });

$("ebenen").addEventListener("change", e => {
  const l = EBENEN.find(x => x.id === e.target.value);
  l.an = e.target.checked;
  e.target.closest(".ebene").classList.toggle("aus", !l.an);
  stufe = null;
  waehle(null);
});

function zeige(name, sanft) {
  $("ausschnitt").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b.dataset.a === name));
  karte.zeige(AUSSCHNITTE[name], sanft);
}
$("ausschnitt").onclick = e => { const b = e.target.closest("button"); if (b) zeige(b.dataset.a, true); };
const ausHash = () => ({ welt: "welt", world: "welt", deutschland: "deutschland", germany: "deutschland" })[location.hash.slice(1)] || "europa";
addEventListener("hashchange", () => zeige(ausHash(), true));

karte.start();
zeige(ausHash(), false);
})();

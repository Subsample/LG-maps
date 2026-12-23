// Baut netzwerk/daten.js aus den Einzelkarten neu. Nach einer Änderung an ESTIEM-, VWI-, IAESTE- oder Verbände-Karte ausführen:
//   node netzwerk/daten-bauen.mjs
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

// Liest `const NAME = <Literal>;` aus einer Karte. Das Literal endet am ersten Strichpunkt am Zeilenende.
function literal(file, name) {
  const m = read(file).match(new RegExp(`^const ${name}\\s*=\\s*([\\s\\S]*?);[ \\t]*$`, "m"));
  if (!m) throw new Error(`${file}: const ${name} nicht gefunden`);
  return vm.runInNewContext(`(${m[1]})`);
}
const logo = file => (fs.existsSync(path.join(root, "logos", file)) ? file : undefined);
const landName = new Intl.DisplayNames(["de"], { type: "region" });

const lgHg = literal("estiem/index.html", "LG_LOGO");
const portal = literal("estiem/index.html", "PORTAL");
const estiem = literal("estiem/index.html", "RAW").map(([name, land, , lat, lon]) => ({
  kurz: name, name: `ESTIEM LG ${name}`, ort: land, lat, lon,
  web: portal[name]?.[1] || undefined, logo: lgHg[name] && logo(`vwi/${lgHg[name]}.webp`)
}));

const hgs = literal("vwi/index.html", "GROUPS").map(d => ({
  kurz: d.city, name: d.name || `VWI Hochschulgruppe ${d.city}`, ort: d.estiem ? "Hochschulgruppe, zugleich ESTIEM LG" : "Hochschulgruppe", lat: d.lat, lon: d.lon,
  web: d.web || undefined, logo: logo(`vwi/${d.slug}.webp`), karte: "../vwi/#hg-de"
}));
const rgs = literal("vwi/index.html", "RGS").map(d => ({
  kurz: d.name, name: d.name, ort: "Regionalgruppe", lat: d.lat, lon: d.lon,
  web: d.li || undefined, logo: logo(`vwi/${d.slug}.webp`), karte: "../vwi/#rg-de"
}));

const T = vm.runInNewContext(`${read("verbaende/daten.js")};VERBAENDE`);
const verbandLogo = id => logo(`verbaende/${id}.webp`) || logo(`verbaende/${id}.svg`);
const org = (tab, d) => ({
  kurz: d.s, name: d.n, ort: `${T[tab].cat[d.k].sh} · ${d.c}`, lat: d.lat, lon: d.lon,
  web: d.src || undefined, webText: "Quelle", logo: verbandLogo(d.id), karte: `../verbaende/#${tab}`
});
const wissenschaft = T.wissenschaft.D.map(d => org("wissenschaft", d));
// Jede Organisation nur einmal: Was im Reiter „Wissenschaft“ steht, gehört zur Ebene Wissenschaft.
const gesehen = new Set(wissenschaft.map(d => d.kurz));
const verbaende = ["wi", "ingenieure", "wiwi"].flatMap(tab => T[tab].D.map(d => org(tab, d)))
  .filter(d => !gesehen.has(d.kurz) && gesehen.add(d.kurz));

// Nationale Komitees weltweit; für Deutschland stattdessen die einzelnen Lokalkomitees.
const iaeste = literal("iaeste/index.html", "COUNTRIES").filter(c => c.iso !== "DE").flatMap(c => c.c.map(x => ({
  kurz: x.city || landName.of(c.iso), name: x.inst, ort: landName.of(c.iso), lat: x.lat, lon: x.lon, web: x.web || x.prof, karte: "../iaeste/#world"
}))).concat(literal("iaeste/index.html", "LCS").map(d => ({
  kurz: d.city, name: d.name || d.uni, ort: "Deutschland", lat: d.lat, lon: d.lon, web: d.web || undefined, karte: "../iaeste/#germany"
})));

const ebenen = { estiem, vwi: [...hgs, ...rgs], verb: verbaende, sci: wissenschaft, iaeste };
for (const [name, liste] of Object.entries(ebenen)) {
  const kaputt = liste.find(d => !d.name || !Number.isFinite(d.lat) || !Number.isFinite(d.lon));
  if (kaputt) throw new Error(`${name}: Eintrag ohne Name oder Koordinaten: ${JSON.stringify(kaputt)}`);
}
const doppelt = literal("vwi/index.html", "GROUPS").filter(d => d.estiem).length;
const stand = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Berlin" }).format(new Date());
const zeilen = Object.entries(ebenen).map(([name, liste]) => ` ${name}: [\n${liste.map(d => "  " + JSON.stringify(d)).join(",\n")}\n ]`);
fs.writeFileSync(path.join(root, "netzwerk/daten.js"),
  `// Erzeugt von daten-bauen.mjs aus den Einzelkarten. Nicht von Hand ändern.\nconst NETZ = {\n stand: "${stand}", hgMitEstiem: ${doppelt},\n${zeilen.join(",\n")}\n};\n`);
console.log(Object.entries(ebenen).map(([n, l]) => `${n} ${l.length}`).join(", "));

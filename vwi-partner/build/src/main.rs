//! Baut die VWI-Partnerkarte (../index.html und ../logos.webp).
//!
//! Alles Rechenintensive passiert hier einmal beim Bauen und nicht im Browser:
//! TopoJSON dekodieren, projizieren, auf den Kartenausschnitt zuschneiden, als
//! kompakte SVG-Pfade schreiben und alle Logos in ein einziges Sprite packen.
//! Die Seite selbst lädt danach nur noch eine HTML-Datei und ein Bild, ohne
//! Bibliotheken, Web-Fonts oder CDN.
//!
//! Aufruf (im Ordner build/):  cargo run --release -- ../../logos/vwi

use serde_json::{json, Map, Value};
use std::collections::BTreeMap;
use std::f64::consts::PI;
use std::fs;
use std::path::{Path, PathBuf};

type Pt = (f64, f64);
type Ring = Vec<Pt>;

// ---------------------------------------------------------------- Projektion

/// Lambertsche winkeltreue Kegelprojektion, eingestellt auf Deutschland.
struct Lcc {
    n: f64,
    f: f64,
    rho0: f64,
    lon0: f64,
}

impl Lcc {
    fn new(lat1: f64, lat2: f64, lat0: f64, lon0: f64) -> Self {
        let r = |d: f64| d * PI / 180.0;
        let t = |p: f64| (PI / 4.0 + r(p) / 2.0).tan();
        let n = (r(lat1).cos() / r(lat2).cos()).ln() / (t(lat2) / t(lat1)).ln();
        let f = r(lat1).cos() * t(lat1).powf(n) / n;
        let rho0 = f / t(lat0).powf(n);
        Lcc { n, f, rho0, lon0: r(lon0) }
    }
    /// Gibt (x, y) mit y nach unten zurück, Einheit: Erdradien.
    fn project(&self, lon: f64, lat: f64) -> Pt {
        let la = lat * PI / 180.0;
        let lo = lon * PI / 180.0;
        let rho = self.f / (PI / 4.0 + la / 2.0).tan().powf(self.n);
        let th = self.n * (lo - self.lon0);
        (rho * th.sin(), -(self.rho0 - rho * th.cos()))
    }
}

// ---------------------------------------------------------------- TopoJSON

struct Topo {
    arcs: Vec<Vec<Pt>>, // in Längen-/Breitengrad
}

impl Topo {
    fn new(v: &Value) -> Self {
        let tr = &v["transform"];
        let (sx, sy) = (tr["scale"][0].as_f64().unwrap(), tr["scale"][1].as_f64().unwrap());
        let (tx, ty) = (tr["translate"][0].as_f64().unwrap(), tr["translate"][1].as_f64().unwrap());
        let arcs = v["arcs"]
            .as_array()
            .unwrap()
            .iter()
            .map(|arc| {
                let (mut x, mut y) = (0i64, 0i64);
                arc.as_array()
                    .unwrap()
                    .iter()
                    .map(|p| {
                        x += p[0].as_i64().unwrap();
                        y += p[1].as_i64().unwrap();
                        (x as f64 * sx + tx, y as f64 * sy + ty)
                    })
                    .collect()
            })
            .collect();
        Topo { arcs }
    }

    fn ring(&self, idx: &Value) -> Ring {
        let mut out: Ring = Vec::new();
        for a in idx.as_array().unwrap() {
            let i = a.as_i64().unwrap();
            let pts: Vec<Pt> = if i >= 0 {
                self.arcs[i as usize].clone()
            } else {
                let mut p = self.arcs[(!i) as usize].clone();
                p.reverse();
                p
            };
            let skip = if out.is_empty() { 0 } else { 1 };
            out.extend_from_slice(&pts[skip..]);
        }
        out
    }

    /// Alle Ringe einer Geometrie (Polygon oder MultiPolygon).
    fn rings(&self, g: &Value) -> Vec<Ring> {
        match g["type"].as_str().unwrap_or("") {
            "Polygon" => g["arcs"].as_array().unwrap().iter().map(|r| self.ring(r)).collect(),
            "MultiPolygon" => g["arcs"]
                .as_array()
                .unwrap()
                .iter()
                .flat_map(|poly| poly.as_array().unwrap().iter().map(|r| self.ring(r)))
                .collect(),
            _ => vec![],
        }
    }
}

// ---------------------------------------------------------------- Geometrie

/// Sutherland-Hodgman gegen ein Rechteck. Reicht für Flächenfüllungen am Kartenrand.
fn clip_ring(ring: &Ring, x0: f64, y0: f64, x1: f64, y1: f64) -> Ring {
    let mut out = ring.clone();
    let edges: [(&dyn Fn(Pt) -> bool, &dyn Fn(Pt, Pt) -> Pt); 4] = [
        (&|p: Pt| p.0 >= x0, &|a: Pt, b: Pt| { let t = (x0 - a.0) / (b.0 - a.0); (x0, a.1 + t * (b.1 - a.1)) }),
        (&|p: Pt| p.0 <= x1, &|a: Pt, b: Pt| { let t = (x1 - a.0) / (b.0 - a.0); (x1, a.1 + t * (b.1 - a.1)) }),
        (&|p: Pt| p.1 >= y0, &|a: Pt, b: Pt| { let t = (y0 - a.1) / (b.1 - a.1); (a.0 + t * (b.0 - a.0), y0) }),
        (&|p: Pt| p.1 <= y1, &|a: Pt, b: Pt| { let t = (y1 - a.1) / (b.1 - a.1); (a.0 + t * (b.0 - a.0), y1) }),
    ];
    for (inside, cut) in edges.iter() {
        if out.is_empty() {
            break;
        }
        let input = std::mem::take(&mut out);
        let mut prev = *input.last().unwrap();
        for &cur in &input {
            match (inside(cur), inside(prev)) {
                (true, true) => out.push(cur),
                (true, false) => { out.push(cut(prev, cur)); out.push(cur); }
                (false, true) => out.push(cut(prev, cur)),
                _ => {}
            }
            prev = cur;
        }
    }
    out
}

/// Douglas-Peucker in Kartenkoordinaten, damit keine unsichtbaren Details übertragen werden.
fn simplify(pts: &[(i32, i32)], eps: f64) -> Vec<(i32, i32)> {
    if pts.len() < 3 {
        return pts.to_vec();
    }
    let mut keep = vec![false; pts.len()];
    keep[0] = true;
    keep[pts.len() - 1] = true;
    let mut stack = vec![(0usize, pts.len() - 1)];
    while let Some((a, b)) = stack.pop() {
        let (ax, ay) = (pts[a].0 as f64, pts[a].1 as f64);
        let (bx, by) = (pts[b].0 as f64, pts[b].1 as f64);
        let (dx, dy) = (bx - ax, by - ay);
        let len = (dx * dx + dy * dy).sqrt();
        let (mut best, mut bi) = (0.0, 0);
        for i in a + 1..b {
            let (px, py) = (pts[i].0 as f64, pts[i].1 as f64);
            let d = if len == 0.0 {
                ((px - ax).powi(2) + (py - ay).powi(2)).sqrt()
            } else {
                ((px - ax) * dy - (py - ay) * dx).abs() / len
            };
            if d > best {
                best = d;
                bi = i;
            }
        }
        if best > eps {
            keep[bi] = true;
            stack.push((a, bi));
            stack.push((bi, b));
        }
    }
    pts.iter().zip(keep).filter(|(_, k)| *k).map(|(p, _)| *p).collect()
}

struct View {
    proj: Lcc,
    scale: f64,
    ox: f64,
    oy: f64,
    w: f64,
    h: f64,
}

impl View {
    fn xy(&self, lon: f64, lat: f64) -> Pt {
        let (x, y) = self.proj.project(lon, lat);
        ((x - self.ox) * self.scale, (y - self.oy) * self.scale)
    }

    /// Ringe projizieren, zuschneiden, runden und als relativen SVG-Pfad schreiben.
    /// Koordinaten in Zehntel-Einheiten (eine Nachkommastelle), damit Grenzen sauber anliegen.
    fn path(&self, rings: &[Ring], clip: bool) -> String {
        let pad = 30.0;
        let mut d = String::new();
        let (mut cx, mut cy) = (0i32, 0i32);
        for ring in rings {
            let pr: Ring = ring.iter().map(|&(lo, la)| self.xy(lo, la)).collect();
            // Großzügig zuschneiden, damit auf breiten Bildschirmen die Nachbarländer sichtbar bleiben
            let pr = if clip { clip_ring(&pr, -self.w * 0.8 - pad, -self.h * 0.15 - pad, self.w * 1.8 + pad, self.h * 1.15 + pad) } else { pr };
            if pr.len() < 3 {
                continue;
            }
            let mut q: Vec<(i32, i32)> = pr.iter().map(|&(x, y)| ((x * 10.0).round() as i32, (y * 10.0).round() as i32)).collect();
            q.dedup();
            let q = simplify(&q, 3.0);
            if q.len() < 3 {
                continue;
            }
            // Winzige Inseln weglassen
            let (mut minx, mut maxx, mut miny, mut maxy) = (i32::MAX, i32::MIN, i32::MAX, i32::MIN);
            for &(x, y) in &q {
                minx = minx.min(x); maxx = maxx.max(x); miny = miny.min(y); maxy = maxy.max(y);
            }
            if (maxx - minx) < 8 && (maxy - miny) < 8 {
                continue;
            }
            let fmt = |v: i32| -> String {
                let s = format!("{:.1}", v as f64 / 10.0);
                let s = s.trim_end_matches('0').trim_end_matches('.').to_string();
                let s = if s == "-0" { "0".to_string() } else { s };
                if let Some(r) = s.strip_prefix("0.") { format!(".{r}") }
                else if let Some(r) = s.strip_prefix("-0.") { format!("-.{r}") }
                else { s }
            };
            let pair = |a: i32, b: i32| -> String {
                let (sa, sb) = (fmt(a), fmt(b));
                if sb.starts_with('-') { format!("{sa}{sb}") } else { format!("{sa} {sb}") }
            };
            d.push('m');
            d.push_str(&pair(q[0].0 - cx, q[0].1 - cy));
            d.push('l');
            let mut first = true;
            for w in q.windows(2) {
                let s = pair(w[1].0 - w[0].0, w[1].1 - w[0].1);
                if !first && !s.starts_with('-') {
                    d.push(' ');
                }
                d.push_str(&s);
                first = false;
            }
            d.push('z');
            cx = q[0].0;
            cy = q[0].1;
        }
        d
    }
}

// ---------------------------------------------------------------- Logos

const CELL_W: u32 = 160;
const CELL_H: u32 = 80;
const COLS: u32 = 8;

/// Packt alle Logos in ein Raster aus 160×80-Zellen. Rückgabe: Slug → Zellnummer.
fn build_atlas(dir: &Path, slugs: &[String], out: &Path) -> BTreeMap<String, u32> {
    let mut found: Vec<(String, image::RgbaImage)> = Vec::new();
    for s in slugs {
        let p = dir.join(format!("{s}.webp"));
        if let Ok(img) = image::open(&p) {
            found.push((s.clone(), img.to_rgba8()));
        }
    }
    let rows = (found.len() as u32 + COLS - 1) / COLS;
    let mut atlas = image::RgbaImage::new(CELL_W * COLS, CELL_H * rows.max(1));
    let mut map = BTreeMap::new();
    for (i, (slug, img)) in found.iter().enumerate() {
        // Transparente Ränder abschneiden, dann einpassen
        let img = trim(img);
        let (pw, ph) = (CELL_W - 8, CELL_H - 8);
        let k = (pw as f64 / img.width() as f64).min(ph as f64 / img.height() as f64);
        let (nw, nh) = (((img.width() as f64 * k).round() as u32).max(1), ((img.height() as f64 * k).round() as u32).max(1));
        let small = image::imageops::resize(&img, nw, nh, image::imageops::FilterType::Lanczos3);
        let (col, row) = (i as u32 % COLS, i as u32 / COLS);
        let x = col * CELL_W + (CELL_W - nw) / 2;
        let y = row * CELL_H + (CELL_H - nh) / 2;
        image::imageops::overlay(&mut atlas, &small, x as i64, y as i64);
        map.insert(slug.clone(), i as u32);
    }
    let enc = webp::Encoder::from_rgba(atlas.as_raw(), atlas.width(), atlas.height());
    let data = enc.encode(88.0);
    fs::write(out, &*data).expect("logos.webp schreiben");
    eprintln!("logos.webp: {} Logos, {} KB", found.len(), data.len() / 1024);
    map
}

fn trim(img: &image::RgbaImage) -> image::RgbaImage {
    let (w, h) = img.dimensions();
    let (mut x0, mut y0, mut x1, mut y1) = (w, h, 0, 0);
    for (x, y, p) in img.enumerate_pixels() {
        if p[3] > 8 && !(p[0] > 242 && p[1] > 242 && p[2] > 242) {
            x0 = x0.min(x); y0 = y0.min(y); x1 = x1.max(x); y1 = y1.max(y);
        }
    }
    if x1 < x0 {
        return img.clone();
    }
    image::imageops::crop_imm(img, x0, y0, x1 - x0 + 1, y1 - y0 + 1).to_image()
}

// ---------------------------------------------------------------- main

fn read_json(p: &Path) -> Value {
    serde_json::from_str(&fs::read_to_string(p).unwrap_or_else(|e| panic!("{}: {e}", p.display()))).unwrap()
}

fn main() {
    let here = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let data = here.join("data");
    let outdir = here.parent().unwrap().to_path_buf();
    let logo_dir = std::env::args().nth(1).map(PathBuf::from).unwrap_or_else(|| here.join("../../logos/vwi"));

    let geo = read_json(&data.join("geo.json"));
    let mut hg = read_json(&data.join("hg.json"));
    let mut rg = read_json(&data.join("rg.json"));
    let regions = read_json(&data.join("regions.json"));
    let topo = Topo::new(&geo);

    // Ausschnitt: Deutschland mit etwas Rand
    let proj = Lcc::new(48.67, 53.67, 51.0, 10.45);
    let de_rings: Vec<Ring> = geo["objects"]["de"]["geometries"].as_array().unwrap().iter().flat_map(|g| topo.rings(g)).collect();
    let (mut x0, mut y0, mut x1, mut y1) = (f64::MAX, f64::MAX, f64::MIN, f64::MIN);
    for r in &de_rings {
        for &(lo, la) in r {
            let (x, y) = proj.project(lo, la);
            x0 = x0.min(x); y0 = y0.min(y); x1 = x1.max(x); y1 = y1.max(y);
        }
    }
    let h = 1000.0;
    let scale = h * 0.92 / (y1 - y0);
    let w = ((x1 - x0) * scale / 0.92 * 1.0).round();
    let view = View {
        proj,
        scale,
        ox: x0 - (w / scale - (x1 - x0)) / 2.0,
        oy: y0 - (h / scale - (y1 - y0)) / 2.0,
        w,
        h,
    };

    // Ebenen
    let obj = |name: &str| geo["objects"][name]["geometries"].as_array().unwrap().clone();
    let mut land = Vec::new();
    for g in obj("countries") {
        land.extend(topo.rings(&g));
    }
    let land_d = view.path(&land, true);
    let de_d = view.path(&de_rings, true);
    let states: Vec<Ring> = obj("de_states").iter().flat_map(|g| topo.rings(g)).collect();
    let states_d = view.path(&states, true);
    let mut svg = String::new();
    svg.push_str(&format!(
        r##"<svg id="map" viewBox="0 0 {w} {h}" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><defs><path id="dp" d="{de_d}"/><clipPath id="dc"><use href="#dp"/></clipPath></defs><path class="land" d="{land_d}"/><use href="#dp" class="de"/><g id="hgr" clip-path="url(#dc)">"##
    ));
    for g in obj("hgr") {
        let r = g["properties"]["r"].as_str().unwrap();
        svg.push_str(&format!(r#"<path data-r="{r}" style="--c:{}" d="{}"/>"#, regions[r]["color"].as_str().unwrap(), view.path(&topo.rings(&g), true)));
    }
    svg.push_str(r#"</g><g id="rga">"#);
    for g in obj("rga") {
        let s = g["properties"]["s"].as_str().unwrap();
        svg.push_str(&format!(r#"<path data-s="{s}" d="{}"/>"#, view.path(&topo.rings(&g), true)));
    }
    svg.push_str(&format!(r##"</g><path class="states" d="{states_d}"/><use href="#dp" class="deo"/></svg>"##));

    // Punkte projizieren; was außerhalb liegt (Bukarest), bekommt einen Hinweis am Rand
    let mut slugs = Vec::new();
    for (list, kind) in [(&mut hg, "hg"), (&mut rg, "rg")] {
        for d in list.as_array_mut().unwrap() {
            let o = d.as_object_mut().unwrap();
            let (lon, lat) = (o["lon"].as_f64().unwrap(), o["lat"].as_f64().unwrap());
            let (x, y) = view.xy(lon, lat);
            let inside = x >= 0.0 && x <= w && y >= 0.0 && y <= h;
            o.insert("k".into(), json!(kind));
            if inside {
                o.insert("x".into(), json!((x * 10.0).round() / 10.0));
                o.insert("y".into(), json!((y * 10.0).round() / 10.0));
            } else {
                // Richtung vom Kartenmittelpunkt, auf den Rand gesetzt
                let (cx, cy) = (w / 2.0, h / 2.0);
                let (dx, dy) = (x - cx, y - cy);
                let t = ((cx - 24.0) / dx.abs()).min((cy - 24.0) / dy.abs());
                o.insert("x".into(), json!(((cx + dx * t) * 10.0).round() / 10.0));
                o.insert("y".into(), json!(((cy + dy * t) * 10.0).round() / 10.0));
                o.insert("out".into(), json!(true));
            }
            o.remove("lat");
            o.remove("lon");
            slugs.push(o["slug"].as_str().unwrap().to_string());
        }
    }

    let atlas = build_atlas(&logo_dir, &slugs, &outdir.join("logos.webp"));
    for list in [&mut hg, &mut rg] {
        for d in list.as_array_mut().unwrap() {
            let s = d["slug"].as_str().unwrap().to_string();
            if let Some(i) = atlas.get(&s) {
                d.as_object_mut().unwrap().insert("logo".into(), json!(i));
            }
        }
    }
    let missing: Vec<&String> = slugs.iter().filter(|s| !atlas.contains_key(*s)).collect();
    eprintln!("ohne Logo: {missing:?}");

    let rows = (atlas.len() as u32 + COLS - 1) / COLS;
    let mut dat = Map::new();
    dat.insert("hg".into(), hg);
    dat.insert("rg".into(), rg);
    dat.insert("regions".into(), regions);
    dat.insert("atlas".into(), json!({"cols": COLS, "rows": rows, "w": CELL_W, "h": CELL_H}));
    let dat = serde_json::to_string(&Value::Object(dat)).unwrap().replace("</", "<\\/");

    let tpl = fs::read_to_string(here.join("template.html")).expect("template.html");
    let html = tpl.replace("/*SVG*/", &svg).replace("/*DATA*/", &dat).replace("/*W*/", &w.to_string());
    fs::write(outdir.join("index.html"), &html).unwrap();
    eprintln!("index.html: {} KB (Karte {} KB)", html.len() / 1024, svg.len() / 1024);
}

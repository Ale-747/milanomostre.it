/* Milano Mostre — filtri, date, mappa, salvate, calendario. Niente librerie: JavaScript semplice.
   Il confronto con la data di oggi si fa QUI, nel browser (fuso Europe/Rome): se il sito non si rigenera,
   le mostre finite spariscono dalle liste da sole. */
"use strict";

const MAPPA = "/mappa/";
const GIRO = new URLSearchParams(location.search).get("giro") === "1";     // letto subito: i filtri riscrivono l'indirizzo
const GIORNO = 86400000;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

// ───────── date ─────────
const oggi = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome" }).format(new Date());   // AAAA-MM-GG
const giorni = (a, b) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / GIORNO);
const MESI = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];
const breve = (iso) => { const [, m, d] = iso.split("-"); return `${Number(d)} ${MESI[Number(m) - 1]}`; };
const OGGI = oggi();

function stato(dal, al) {
  if (al && al < OGGI) return { k: "conclusa", t: "Conclusa" };
  if (dal && dal > OGGI) return { k: "apre", t: `Dal ${breve(dal)}` };
  if (al) {
    const n = giorni(OGGI, al);
    if (n === 0) return { k: "chiude", t: "Ultimo giorno" };
    if (n === 1) return { k: "chiude", t: "Chiude domani" };
    if (n <= 7) return { k: "chiude", t: `Chiude tra ${n} giorni` };
  }
  if (dal && giorni(dal, OGGI) <= 7) return { k: "nuova", t: "Nuova" };
  return { k: "", t: "" };
}

function mettiBadge(el, dal, al) {
  const s = stato(dal, al);
  el.className = "badge" + (s.k ? " " + s.k : "");
  el.textContent = s.t;
}

// ───────── salvate (localStorage ms_salvate) ─────────
const CHIAVE_SALVATE = "ms_salvate", CHIAVE_TOUR = "ms_tour";
function leggiSalvate() {
  try { return new Set(JSON.parse(localStorage.getItem(CHIAVE_SALVATE) || "[]")); } catch { return new Set(); }
}
function scriviSalvate(s) {
  try { localStorage.setItem(CHIAVE_SALVATE, JSON.stringify([...s])); } catch { /* spazio finito o blocco: pazienza */ }
}
let SALVATE = leggiSalvate();
function disegnaSalvate() {
  $$("[data-salva]").forEach((b) => {
    const on = SALVATE.has(b.dataset.salva);
    b.setAttribute("aria-pressed", on);
    b.textContent = b.classList.contains("salva-g") ? (on ? "★ Salvata" : "☆ Salva") : (on ? "★" : "☆");
    b.setAttribute("aria-label", on ? "Togli dalle salvate" : "Salva questa mostra");
  });
  const n = $("#n-salvate");
  if (n) n.textContent = SALVATE.size ? `(${SALVATE.size})` : "";
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-salva]");
  if (!b) return;
  e.preventDefault();
  const k = b.dataset.salva;
  SALVATE.has(k) ? SALVATE.delete(k) : SALVATE.add(k);
  scriviSalvate(SALVATE);
  disegnaSalvate();
  if (FILTRI.salvate) applica();
});

// ───────── elenco con filtri ─────────
const FILTRI = { q: "", quando: "ora", cat: "", zona: "", tipo: "", gratis: false, salvate: false, nov: false, vicino: false, ord: "chiusura", vista: "lista" };
let POS = null;                           // la posizione resta qui, nella pagina: non parte mai da nessuna parte
const FISSA = !!$("[data-fisso]");        // pagine di categoria/zona/…: niente filtri, solo le finite nascoste
const CARDS = $$(".m");

function norm(s) {
  return (s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}

function passa(c) {
  const dal = c.dataset.dal, al = c.dataset.al;
  if (al && al < OGGI) return false;
  if (FISSA) return true;
  const iniziata = !dal || dal <= OGGI;
  const q = FILTRI.quando;
  if (q === "ora" && !iniziata) return false;
  if (q === "chiusura" && !(iniziata && al && giorni(OGGI, al) <= 7)) return false;
  if (q === "arrivo" && iniziata) return false;
  if (FILTRI.cat && c.dataset.cat !== FILTRI.cat) return false;
  if (FILTRI.zona && c.dataset.zona !== FILTRI.zona) return false;
  if (FILTRI.tipo && c.dataset.tipo !== FILTRI.tipo) return false;
  if (FILTRI.gratis && !(c.dataset.ing === "gratis" || c.dataset.ing === "di_norma_gratis")) return false;
  if (FILTRI.salvate && !SALVATE.has(c.dataset.slug)) return false;
  if (FILTRI.nov && !(iniziata && dal && giorni(dal, OGGI) <= 14)) return false;
  if (FILTRI.q) {
    const t = " " + c.dataset.t + " ";
    if (!norm(FILTRI.q).split(" ").every((p) => t.includes(p))) return false;
  }
  return true;
}

function gruppo(c, per) {
  const al = c.dataset.al, dal = c.dataset.dal;
  if (per === "chiusura") {
    if (!al) return "Senza data di chiusura";
    const n = giorni(OGGI, al);
    return n <= 7 ? "Chiudono entro una settimana" : n <= 31 ? "Chiudono entro un mese" : n <= 92 ? "Chiudono entro tre mesi" : "Chiudono più avanti";
  }
  if (!dal) return "Senza data di apertura";
  const [a, m] = dal.split("-");
  return per === "apertura-asc" ? `Aprono a ${MESI_LUNGHI[Number(m) - 1]} ${a}` : (dal <= OGGI ? "Aperte da poco" : `Aprono a ${MESI_LUNGHI[Number(m) - 1]} ${a}`);
}
const MESI_LUNGHI = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];

function distanzaKm(a, b) {
  const r = Math.PI / 180, dLa = (b.la - a.la) * r, dLn = (b.ln - a.ln) * r;
  const x = Math.sin(dLa / 2) ** 2 + Math.cos(a.la * r) * Math.cos(b.la * r) * Math.sin(dLn / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(x));
}
const kmTesto = (k) => (k < 1 ? `${Math.round(k * 10) * 100} m` : `${k.toFixed(1).replace(".", ",")} km`);

function ordina(visibili) {
  const el = $("#elenco");
  if (!el) return;
  $$(".gruppo", el).forEach((h) => h.remove());
  const vic = FILTRI.vicino && POS && LUOGHI;
  const per = FILTRI.quando === "arrivo" && FILTRI.ord === "chiusura" ? "apertura-asc" : FILTRI.ord;
  const dist = (c) => { const l = LUOGHI?.[c.dataset.luogo]; return l ? distanzaKm(POS, l) : 999; };
  const chiave = vic ? (c) => dist(c) : {
    chiusura: (c) => c.dataset.al || "9999",
    "apertura-asc": (c) => c.dataset.dal || "9999",
    apertura: (c) => String.fromCharCode(0) + (c.dataset.dal ? invertita(c.dataset.dal) : "~"),
    az: (c) => c.querySelector("h3 a").textContent.toLowerCase(),
  }[per];
  const ord = [...visibili].sort((a, b) => (chiave(a) < chiave(b) ? -1 : chiave(a) > chiave(b) ? 1 : 0));
  let ultimo = null;
  ord.forEach((c) => {
    if (!vic && per !== "az") {
      const g = gruppo(c, per);
      if (g !== ultimo) { const h = document.createElement("h2"); h.className = "gruppo serif"; h.textContent = g; el.append(h); ultimo = g; }
    }
    el.append(c);
    const sede = $(".m-sede", c);
    if (sede) { $(".m-km", sede)?.remove(); if (vic) sede.insertAdjacentHTML("beforeend", `<span class="m-km">${kmTesto(dist(c))}</span>`); }
  });
}
const invertita = (iso) => iso.replace(/\d/g, (d) => String(9 - Number(d)));   // per ordinare le date al contrario come testo

function leggiUrl() {
  const p = new URLSearchParams(location.search);
  FILTRI.q = p.get("q") || "";
  FILTRI.quando = ["ora", "chiusura", "arrivo", "tutte"].includes(p.get("quando")) ? p.get("quando") : "ora";
  FILTRI.cat = p.get("cat") || "";
  FILTRI.zona = p.get("zona") || "";
  FILTRI.tipo = p.get("tipo") || "";
  FILTRI.gratis = p.get("gratis") === "1";
  FILTRI.salvate = p.get("salvate") === "1";
  FILTRI.nov = p.get("nov") === "1";
  FILTRI.ord = ["chiusura", "apertura", "az"].includes(p.get("ord")) ? p.get("ord") : "chiusura";
  FILTRI.vista = p.get("vista") === "mappa" ? "mappa" : "lista";
}

function scriviUrl() {
  const p = new URLSearchParams();
  if (FILTRI.q) p.set("q", FILTRI.q);
  if (FILTRI.quando !== "ora") p.set("quando", FILTRI.quando);
  if (FILTRI.cat) p.set("cat", FILTRI.cat);
  if (FILTRI.zona) p.set("zona", FILTRI.zona);
  if (FILTRI.tipo) p.set("tipo", FILTRI.tipo);
  if (FILTRI.gratis) p.set("gratis", "1");
  if (FILTRI.salvate) p.set("salvate", "1");
  if (FILTRI.nov) p.set("nov", "1");
  if (FILTRI.ord !== "chiusura") p.set("ord", FILTRI.ord);
  if (FILTRI.vista === "mappa") p.set("vista", "mappa");
  const s = p.toString();
  history.replaceState(null, "", location.pathname + (s ? "?" + s : ""));
}

function disegnaControlli() {
  $$(".q[data-quando]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.quando === FILTRI.quando));
  $$(".tessera").forEach((b) => b.setAttribute("aria-pressed", b.dataset.cat === FILTRI.cat));
  const nv = $("[data-nov]"); if (nv) nv.setAttribute("aria-pressed", FILTRI.nov);
  const vi = $("#b-vicino"); if (vi) vi.setAttribute("aria-pressed", FILTRI.vicino);
  const g = $("[data-gratis]"); if (g) g.setAttribute("aria-pressed", FILTRI.gratis);
  const s = $("[data-solo-salvati]"); if (s) s.setAttribute("aria-pressed", FILTRI.salvate);
  const c = $("#cerca"); if (c && c.value !== FILTRI.q) c.value = FILTRI.q;
  const z = $("#f-zona"); if (z) z.value = FILTRI.zona;
  const t = $("#f-tipo"); if (t) t.value = FILTRI.tipo;
  const o = $("#f-ord"); if (o) o.value = FILTRI.ord;
  $$("[data-vista]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.vista === FILTRI.vista));
  const nf = [FILTRI.zona, FILTRI.tipo, FILTRI.ord !== "chiusura"].filter(Boolean).length;
  const bf = $("#n-filtri"); if (bf) bf.textContent = nf ? `(${nf})` : "";
  if (nf && $("#pannello")?.hidden) apriPannello(true);
}

let VISIBILI = [];
function applica() {
  VISIBILI = CARDS.filter(passa);
  const set = new Set(VISIBILI);
  CARDS.forEach((c) => { c.hidden = !set.has(c); });
  ordina(VISIBILI);
  const n = VISIBILI.length;
  const conta = $("#conta");
  if (conta) {
    const luoghi = new Set(VISIBILI.map((c) => c.dataset.luogo)).size;
    conta.innerHTML = `<b>${n}</b> ${n === 1 ? "mostra" : "mostre"}` + (luoghi > 1 ? ` · <b>${luoghi}</b> luoghi` : "");
  }
  aggiornaTessere();
  const vuoto = $("#vuoto");
  if (vuoto) vuoto.hidden = n > 0;
  const nAperte = $("#n-aperte");
  if (nAperte) nAperte.textContent = CARDS.filter((c) => (!c.dataset.dal || c.dataset.dal <= OGGI) && !(c.dataset.al && c.dataset.al < OGGI)).length;
  if (!FISSA) { scriviUrl(); disegnaControlli(); aggiornaVista(); }
}

// i numeri sulle tessere seguono gli altri filtri (non quello di categoria)
function aggiornaTessere() {
  if (!$(".tessera")) return;
  const tieni = FILTRI.cat; FILTRI.cat = "";
  const per = {};
  CARDS.filter(passa).forEach((c) => { per[c.dataset.cat] = (per[c.dataset.cat] ?? 0) + 1; });
  FILTRI.cat = tieni;
  $$("[data-n-cat]").forEach((e) => { e.textContent = per[e.dataset.nCat] ?? 0; });
}

function apriPannello(si) {
  const p = $("#pannello"), b = $("#b-filtri");
  if (!p) return;
  p.hidden = !si; b.setAttribute("aria-expanded", si);
}

function vicinoAMe() {
  if (FILTRI.vicino) { FILTRI.vicino = false; applica(); return; }
  const b = $("#b-vicino");
  if (!navigator.geolocation) { b.textContent = "Posizione non disponibile"; return; }
  b.textContent = "Cerco la tua posizione…";
  Promise.all([caricaLuoghi(), new Promise((ok, no) => navigator.geolocation.getCurrentPosition(ok, no, { timeout: 12000, maximumAge: 300000 }))])
    .then(([, p]) => { POS = { la: p.coords.latitude, ln: p.coords.longitude }; FILTRI.vicino = true; })
    .catch(() => { b.textContent = "Posizione non concessa"; setTimeout(() => { b.innerHTML = VICINO_HTML; }, 2500); })
    .finally(() => { if (FILTRI.vicino) b.innerHTML = VICINO_HTML; applica(); });
}
let VICINO_HTML = "";
function caricaLuoghi() {
  if (LUOGHI) return Promise.resolve();
  return fetch("/dati/mappa.json", { cache: "no-cache" }).then((r) => r.json()).then((l) => { LUOGHI = l; });
}

function iniziaFiltri() {
  CARDS.forEach((c) => mettiBadge($(".badge", c), c.dataset.dal, c.dataset.al));
  if (FISSA || !$("#barra")) { applica(); return; }
  leggiUrl();
  $$(".q[data-quando]").forEach((b) => b.addEventListener("click", () => { FILTRI.quando = b.dataset.quando; applica(); }));
  $$(".tessera").forEach((b) => b.addEventListener("click", () => { FILTRI.cat = FILTRI.cat === b.dataset.cat ? "" : b.dataset.cat; applica(); }));
  $("[data-nov]").addEventListener("click", () => { FILTRI.nov = !FILTRI.nov; applica(); });
  VICINO_HTML = $("#b-vicino").innerHTML;
  $("#b-vicino").addEventListener("click", vicinoAMe);
  $("#b-filtri").addEventListener("click", () => apriPannello($("#pannello").hidden));
  $("#azzera-pannello").addEventListener("click", () => { Object.assign(FILTRI, { q: "", quando: "ora", cat: "", zona: "", tipo: "", gratis: false, salvate: false, nov: false, vicino: false, ord: "chiusura" }); apriPannello(false); applica(); });
  $("[data-gratis]").addEventListener("click", () => { FILTRI.gratis = !FILTRI.gratis; applica(); });
  $("[data-solo-salvati]").addEventListener("click", () => { FILTRI.salvate = !FILTRI.salvate; applica(); });
  let t;
  $("#cerca").addEventListener("input", (e) => { clearTimeout(t); t = setTimeout(() => { FILTRI.q = e.target.value; applica(); }, 120); });
  $("#f-zona").addEventListener("change", (e) => { FILTRI.zona = e.target.value; applica(); });
  $("#f-tipo").addEventListener("change", (e) => { FILTRI.tipo = e.target.value; applica(); });
  $("#f-ord").addEventListener("change", (e) => { FILTRI.ord = e.target.value; applica(); });
  $$("[data-vista]").forEach((b) => b.addEventListener("click", () => { FILTRI.vista = b.dataset.vista; applica(); }));
  const az = $("#azzera");
  if (az) az.addEventListener("click", () => { Object.assign(FILTRI, { q: "", quando: "tutte", cat: "", zona: "", tipo: "", gratis: false, salvate: false, nov: false, vicino: false }); applica(); });
  addEventListener("popstate", () => { leggiUrl(); applica(); });
  applica();
}

// ───────── mappa (MapLibre + PMTiles, tutto servito dal sito) ─────────
let CARICAMENTO_MAPPA = null, MAPPA_OBJ = null, POPUP = null, LUOGHI = null, ML = null;
const RIQUADRO = [[9.04, 45.38], [9.29, 45.55]];     // lo stesso di milano.pmtiles (limite della mappa)
const VISTA = [[9.12, 45.435], [9.25, 45.505]];       // dove stanno quasi tutte le mostre: il centro di Milano

function caricaScript(src) {
  return new Promise((ok, ko) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => ko(new Error(src)); document.head.append(s); });
}
function caricaMappa() {
  if (!CARICAMENTO_MAPPA) {
    CARICAMENTO_MAPPA = Promise.all([
      import(MAPPA + "maplibre-gl.mjs"), caricaScript(MAPPA + "pmtiles.js"), caricaScript(MAPPA + "basemaps.js"),
      fetch("/dati/mappa.json", { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error("mappa.json"); return r.json(); }),
    ]).then(([ml, , , luoghi]) => { ml.addProtocol("pmtiles", new window.pmtiles.Protocol().tile); ML = ml; LUOGHI = luoghi; return ml; });
    CARICAMENTO_MAPPA.catch(() => { CARICAMENTO_MAPPA = null; });
  }
  return CARICAMENTO_MAPPA;
}
const ICONE = { contemporanea: "🎨", moderna: "🖼️", antica: "🏺", fotografia: "📷", design: "🪑", moda: "👗", storia: "🏛️", altro: "✨" };
function stileMappa() {
  const tema = "light", base = location.origin + MAPPA;
  return {
    version: 8, glyphs: base + "font/{fontstack}/{range}.pbf", sprite: base + "sprite/" + tema,
    sources: { protomaps: { type: "vector", url: "pmtiles://" + base + "milano.pmtiles",
      attribution: '<a href="https://www.openstreetmap.org/copyright" rel="noopener">© OpenStreetMap</a> · <a href="https://protomaps.com" rel="noopener">Protomaps</a>' } },
    layers: window.basemaps.layers("protomaps", window.basemaps.namedFlavor(tema), { lang: "it" }).map((l) =>
      l.layout?.["text-font"] ? { ...l, layout: { ...l.layout, "text-font": ["Noto Sans Regular"] } } : l),
  };
}

function puntiVisibili() {
  const per = new Map();
  VISIBILI.forEach((c) => { const k = c.dataset.luogo; if (!per.has(k)) per.set(k, []); per.get(k).push(c); });
  return per;
}
const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const css = (v, d) => getComputedStyle(document.documentElement).getPropertyValue(v).trim() || d;

// «Portami lì»: sugli iPhone apre Apple Mappe, altrove Google Maps (che il telefono gira sull'app che c'è).
const IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
function linkMappe(dest) {
  return IOS ? `https://maps.apple.com/?daddr=${encodeURIComponent(dest)}&dirflg=d`
             : `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(dest)}`;
}
function iniziaPortami() {
  if (!IOS) return;
  document.querySelectorAll("a.portami[data-dest]").forEach((a) => { a.href = linkMappe(a.dataset.dest); });
}

/* Le icone dei punti: l'emoji della categoria in un disco, disegnata su un canvas
   (MapLibre non sa scrivere emoji a colori nei suoi testi). */
function iconeMappa(m) {
  const blu = css("--blu", "#2B3FD6"), fondo = css("--carta", "#FBF9F4");
  const R = 2, lato = 40 * R;
  Object.entries(ICONE).forEach(([k, emoji]) => {
    const id = "cat-" + k;
    if (m.hasImage(id)) return;
    const c = document.createElement("canvas");
    c.width = c.height = lato;
    const x = c.getContext("2d");
    const centro = lato / 2, raggio = lato / 2 - 4 * R;
    x.beginPath(); x.arc(centro, centro, raggio, 0, Math.PI * 2);
    x.fillStyle = fondo; x.shadowColor = "rgba(0,0,0,.35)"; x.shadowBlur = 6 * R; x.fill(); x.shadowBlur = 0;
    x.lineWidth = 3 * R; x.strokeStyle = blu; x.stroke();
    x.font = `${20 * R}px "Noto Color Emoji","Apple Color Emoji","Segoe UI Emoji",sans-serif`;
    x.textAlign = "center"; x.textBaseline = "middle";
    x.fillText(emoji, centro, centro + 1.5 * R);
    m.addImage(id, x.getImageData(0, 0, lato, lato), { pixelRatio: R });
  });
}

function geoPunti() {
  const features = [];
  for (const [slug, cards] of puntiVisibili()) {
    const l = LUOGHI[slug];
    if (!l) continue;
    const conta = {};
    cards.forEach((c) => { conta[c.dataset.cat] = (conta[c.dataset.cat] ?? 0) + 1; });
    const cat = Object.entries(conta).sort((a, b) => b[1] - a[1])[0][0];     // la categoria che prevale
    features.push({ type: "Feature", geometry: { type: "Point", coordinates: [l.ln, l.la] },
      properties: { slug, n: cards.length, cat: ICONE[cat] ? cat : "altro" } });
  }
  return { type: "FeatureCollection", features };
}

function disegnaPunti() {
  if (!MAPPA_OBJ || !LUOGHI || !MAPPA_OBJ.getSource("mostre")) return;
  MAPPA_OBJ.getSource("mostre").setData(geoPunti());
  POPUP?.remove();
}

function aggiungiLivelli(m) {
  const blu = css("--blu", "#2B3FD6"), fondo = css("--carta", "#FBF9F4"), su = css("--scuro-su-blu", "#fff");
  iconeMappa(m);
  m.addSource("mostre", { type: "geojson", data: geoPunti(), cluster: true, clusterRadius: 34, clusterMaxZoom: 13,
    clusterProperties: { tot: ["+", ["get", "n"]] } });
  const singolo = ["!", ["has", "point_count"]];
  m.addLayer({ id: "gruppi", type: "circle", source: "mostre", filter: ["has", "point_count"],
    paint: { "circle-color": blu, "circle-radius": ["step", ["get", "tot"], 18, 10, 22, 30, 27, 80, 32],
             "circle-stroke-width": 4, "circle-stroke-color": fondo } });
  m.addLayer({ id: "gruppi-num", type: "symbol", source: "mostre", filter: ["has", "point_count"],
    layout: { "text-field": ["to-string", ["get", "tot"]], "text-font": ["Noto Sans Medium"], "text-size": 14, "text-allow-overlap": true },
    paint: { "text-color": su } });
  m.addLayer({ id: "punti", type: "symbol", source: "mostre", filter: singolo,
    layout: { "icon-image": ["concat", "cat-", ["get", "cat"]], "icon-allow-overlap": true,
              "icon-size": ["step", ["get", "n"], 1, 2, 1.1, 5, 1.2] } });
  m.addLayer({ id: "punti-conta", type: "circle", source: "mostre", filter: ["all", singolo, [">", ["get", "n"], 1]],
    paint: { "circle-radius": 9, "circle-color": blu, "circle-translate": [14, -14], "circle-stroke-width": 2, "circle-stroke-color": fondo } });
  m.addLayer({ id: "punti-numeri", type: "symbol", source: "mostre", filter: ["all", singolo, [">", ["get", "n"], 1]],
    layout: { "text-field": ["to-string", ["get", "n"]], "text-font": ["Noto Sans Medium"], "text-size": 11, "text-allow-overlap": true },
    paint: { "text-color": su, "text-translate": [14, -14] } });

  m.on("click", async (ev) => {
    const g = m.queryRenderedFeatures(ev.point, { layers: ["gruppi"] })[0];
    if (g) {
      const z = await m.getSource("mostre").getClusterExpansionZoom(g.properties.cluster_id);
      m.easeTo({ center: g.geometry.coordinates, zoom: Math.min(z + 0.3, 16), duration: 450 });
      return;
    }
    const f = m.queryRenderedFeatures(ev.point, { layers: ["punti"] })[0];
    if (f) apriPopup(f); else POPUP?.remove();
  });
  ["gruppi", "punti"].forEach((id) => {
    m.on("mouseenter", id, () => { m.getCanvas().style.cursor = "pointer"; });
    m.on("mouseleave", id, () => { m.getCanvas().style.cursor = ""; });
  });
}

function apriPopup(f) {
  const slug = f.properties.slug, l = LUOGHI[slug], cards = puntiVisibili().get(slug) ?? [];
  const voci = cards.slice(0, 5).map((c) =>
    `<a class="pp-m" href="/mostra/${esc(c.dataset.slug)}/"><i>${ICONE[c.dataset.cat] ?? "✨"}</i> ${esc(c.querySelector("h3 a").textContent)}</a>`).join("")
    + (cards.length > 5 ? `<a class="pp-m" href="/luogo/${esc(slug)}/">+ altre ${cards.length - 5}…</a>` : "");
  const dest = `${l.la},${l.ln}`;
  POPUP?.remove();
  POPUP = new ML.Popup({ offset: 24, closeButton: true, maxWidth: "280px" }).setLngLat(f.geometry.coordinates).setHTML(
    `<strong>${esc(l.n)}</strong>${voci}<div class="pp-az"><a class="bott portami" target="_blank" rel="noopener nofollow" href="${esc(linkMappe(dest))}">Portami lì ↗</a>`
    + `<a href="/luogo/${esc(slug)}/">Il luogo →</a></div>`).addTo(MAPPA_OBJ);
}

async function apriMappa() {
  const box = $("#mappa-box");
  try {
    const ml = await caricaMappa();
    if (!MAPPA_OBJ) {
      MAPPA_OBJ = new ml.Map({ container: "mappa", style: stileMappa(), bounds: VISTA, fitBoundsOptions: { padding: 24 },
        maxBounds: RIQUADRO, minZoom: 10.5, maxZoom: 17, cooperativeGestures: !matchMedia("(pointer:coarse)").matches, attributionControl: { compact: true } });
      MAPPA_OBJ.addControl(new ml.NavigationControl({ showCompass: false }), "top-right");
      MAPPA_OBJ.once("load", () => aggiungiLivelli(MAPPA_OBJ));
    } else {
      MAPPA_OBJ.resize();
      disegnaPunti();
    }
  } catch (e) {
    box.insertAdjacentHTML("afterbegin", '<p class="vuoto">La mappa non si è caricata. <button class="link" type="button" id="riprova-mappa">Riprova</button></p>');
    $("#riprova-mappa")?.addEventListener("click", () => { $("#mappa-box .vuoto")?.remove(); apriMappa(); });
  }
}

function aggiornaVista() {
  const lista = $("#elenco"), box = $("#mappa-box");
  if (!box) return;
  const m = FILTRI.vista === "mappa";
  lista.hidden = m; box.hidden = !m;
  const vuoto = $("#vuoto"); if (vuoto && m) vuoto.hidden = true;
  if (m) apriMappa();
}

// ───────── calendario e condivisione (card e pagina di una mostra) ─────────
function scaricaIcs({ slug, dal, al, titolo, sede, indirizzo }) {
  const f = (iso) => iso.replace(/-/g, "");
  const fine = al ? new Date(Date.parse(al + "T12:00:00Z") + GIORNO).toISOString().slice(0, 10) : dal;   // la fine è esclusiva
  const t = (x) => String(x).replace(/([,;\\])/g, "\\$1").replace(/\n/g, "\\n");
  const corpo = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Milano Mostre//IT", "BEGIN:VEVENT",
    `UID:${slug}@milanomostre.it`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`,
    `DTSTART;VALUE=DATE:${f(dal)}`, `DTEND;VALUE=DATE:${f(fine)}`, `SUMMARY:${t(titolo)}`,
    `LOCATION:${t(sede + (indirizzo ? ", " + indirizzo : ""))}`, `URL:${location.origin}/mostra/${slug}/`, "END:VEVENT", "END:VCALENDAR"].join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([corpo], { type: "text/calendar" }));
  a.download = slug + ".ics";
  document.body.append(a); a.click(); a.remove();
}
async function condividi(d, bottone) {
  const url = `${location.origin}/mostra/${d.slug}/?ref=condividi`;
  try {
    if (navigator.share) await navigator.share({ title: d.titolo, text: `${d.titolo} — ${d.sede}`, url });
    else {
      await navigator.clipboard.writeText(url);
      const prima = bottone.textContent; bottone.textContent = "Link copiato"; setTimeout(() => (bottone.textContent = prima), 2000);
    }
  } catch { /* annullato */ }
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-az], #b-ics, #b-condividi");
  if (!b) return;
  const el = b.closest(".m, .scheda[data-slug]");
  if (!el) return;
  const d = { ...el.dataset };
  const az = b.dataset.az || (b.id === "b-ics" ? "cal" : "cond");
  if (az === "cal") { if (d.dal) scaricaIcs(d); } else condividi(d, b);
});

function iniziaScheda() {
  const s = $(".scheda[data-slug][data-titolo]");
  if (!s) return;
  mettiBadge($(".badge", s), s.dataset.dal, s.dataset.al);
  const ics = $("#b-ics");
  if (ics && !s.dataset.dal) ics.hidden = true;
}
// nelle card, senza data di apertura il calendario non ha niente da segnare
$$(".m[data-dal='']").forEach((c) => { const b = $("[data-az=cal]", c); if (b) b.hidden = true; });

// ───────── privacy: cancella i dati salvati ─────────
function iniziaPrivacy() {
  const b = $("#b-cancella");
  if (!b) return;
  b.addEventListener("click", () => {
    try { localStorage.removeItem(CHIAVE_SALVATE); localStorage.removeItem(CHIAVE_TOUR); } catch { /* niente */ }
    SALVATE = new Set();
    $("#esito-cancella").textContent = "Fatto: non c'è più niente salvato.";
  });
}

// ───────── installabile ─────────
if ("serviceWorker" in navigator && location.protocol === "https:") {
  addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
}

// ───────── il giro di benvenuto (TOUR): ogni modifica a una funzione della pagina aggiorna questa lista ─────────
const TOUR = [
  { t: "Benvenuto su Milano Mostre", x: "Tutte le mostre di Milano in una pagina sola: musei, fondazioni, gallerie e spazi indipendenti, ognuna con la sua fonte. Ti mostriamo come usarla: trenta secondi." },
  { s: "#cerca", t: "Cerca", x: "Scrivi un artista, un titolo, un luogo o una zona: l'elenco si accorcia mentre scrivi." },
  { s: ".riga-quando", t: "Quando", x: "«Aperte ora» è la vista normale. «In chiusura» sono le mostre che finiscono entro sette giorni, «In arrivo» quelle che non sono ancora aperte." },
  { s: ".tessere", t: "Generi", x: "Arte contemporanea, fotografia, design, storia… Tocca un genere per vedere solo quelle mostre; i numeri seguono gli altri filtri." },
  { s: ".riga-az", t: "Filtri", x: "«Filtri» apre zona, tipo di luogo e ordine. «Vicino a me» ordina per distanza (la posizione resta sul tuo telefono). «Novità» sono le mostre aperte da poco. «Ingresso libero» e «Salvate» fanno quello che dicono." },
  { s: "[data-vista=mappa]", t: "Mappa", x: "Ogni luogo è un punto con l'icona del suo genere. Toccalo per vedere le mostre e, con «Portami lì», aprire l'app di mappe del telefono." },
  { s: ".m:not([hidden]) .m-az", t: "Salva, calendario, condividi", x: "Salva le mostre che ti interessano, aggiungile al calendario o mandale a chi viene con te. Toccando il titolo si apre la scheda, con la fonte ufficiale." },
  { t: "Fatto", x: "Il giro lo trovi sempre in fondo alla pagina, su «Come si usa». Buone mostre!" },
];
let PASSO = 0, TOUR_ATTIVO = false;
function chiudiTour(visto = true) {
  TOUR_ATTIVO = false;
  $("#tour")?.remove();
  $$(".tour-evid").forEach((e) => e.classList.remove("tour-evid"));
  if (visto) try { localStorage.setItem(CHIAVE_TOUR, "1"); } catch { /* niente */ }
}
function passoTour(n) {
  PASSO = n;
  $$(".tour-evid").forEach((e) => e.classList.remove("tour-evid"));
  const p = TOUR[n];
  const bersaglio = p.s ? $(p.s) : null;
  if (bersaglio) { bersaglio.classList.add("tour-evid"); bersaglio.scrollIntoView({ block: "center", behavior: "smooth" }); }
  const ultimo = n === TOUR.length - 1;
  let box = $("#tour");
  if (!box) { box = document.createElement("div"); box.id = "tour"; box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "false"); box.setAttribute("aria-labelledby", "tour-t"); document.body.append(box); }
  box.className = bersaglio ? "tour-basso" : "tour-centro";
  box.innerHTML = `<p class="tour-n">${n + 1} / ${TOUR.length}</p><h2 class="serif" id="tour-t">${esc(p.t)}</h2><p>${esc(p.x)}</p>
    <div class="tour-az">${ultimo ? "<span></span>" : '<button type="button" class="link" data-tour-salta>Salta il giro</button>'}<button type="button" class="bott primario" data-tour-avanti>${n === 0 ? "Inizia" : ultimo ? "Chiudi" : "Avanti"}</button></div>`;
  $("[data-tour-avanti]").focus({ preventScroll: true });
}
function avviaTour() {
  if (!$("#barra")) { location.href = "/?giro=1"; return; }
  FILTRI.vista === "mappa" && $("[data-vista=lista]")?.click();
  TOUR_ATTIVO = true; passoTour(0);
}
document.addEventListener("click", (e) => {
  if (e.target.closest("[data-tour]")) { e.preventDefault(); avviaTour(); return; }
  if (!TOUR_ATTIVO) return;
  if (e.target.closest("[data-tour-salta]")) chiudiTour();
  else if (e.target.closest("[data-tour-avanti]")) { PASSO + 1 >= TOUR.length ? chiudiTour() : passoTour(PASSO + 1); }
});
document.addEventListener("keydown", (e) => { if (TOUR_ATTIVO && e.key === "Escape") chiudiTour(); });
function iniziaTour() {
  if (!$("#barra")) return;
  const forzato = GIRO;
  let visto = false;
  try { visto = localStorage.getItem(CHIAVE_TOUR) === "1"; } catch { /* niente */ }
  if (forzato || (!visto && !navigator.webdriver)) setTimeout(avviaTour, 700);
}

iniziaFiltri();
iniziaPortami();
iniziaScheda();
iniziaPrivacy();
disegnaSalvate();
iniziaTour();

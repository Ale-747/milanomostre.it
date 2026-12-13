/* Milano Mostre — filtri, date, mappa, salvate, calendario. Niente librerie: JavaScript semplice.
   Il confronto con la data di oggi si fa QUI, nel browser (fuso Europe/Rome): se il sito non si rigenera,
   le mostre finite spariscono dalle liste da sole. */
"use strict";

const MAPPA = "/mappa/";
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
const CHIAVE_SALVATE = "ms_salvate";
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
const FILTRI = { q: "", quando: "ora", cat: "", zona: "", tipo: "", gratis: false, salvate: false, ord: "chiusura", vista: "lista" };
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
  if (FILTRI.q) {
    const t = " " + c.dataset.t + " ";
    if (!norm(FILTRI.q).split(" ").every((p) => t.includes(p))) return false;
  }
  return true;
}

function ordina(visibili) {
  const el = $("#elenco");
  if (!el) return;
  const per = FILTRI.quando === "arrivo" && FILTRI.ord === "chiusura" ? "apertura-asc" : FILTRI.ord;
  const chiave = {
    chiusura: (c) => c.dataset.al || "9999",
    "apertura-asc": (c) => c.dataset.dal || "9999",
    apertura: (c) => String.fromCharCode(0) + (c.dataset.dal ? invertita(c.dataset.dal) : "~"),
    az: (c) => c.querySelector("h3").textContent.toLowerCase(),
  }[per];
  [...visibili].sort((a, b) => (chiave(a) < chiave(b) ? -1 : chiave(a) > chiave(b) ? 1 : 0)).forEach((c) => el.append(c));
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
  if (FILTRI.ord !== "chiusura") p.set("ord", FILTRI.ord);
  if (FILTRI.vista === "mappa") p.set("vista", "mappa");
  const s = p.toString();
  history.replaceState(null, "", location.pathname + (s ? "?" + s : ""));
}

function disegnaControlli() {
  $$(".q[data-quando]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.quando === FILTRI.quando));
  $$(".riga-cat .chip").forEach((b) => b.setAttribute("aria-pressed", b.dataset.cat === FILTRI.cat));
  const g = $("[data-gratis]"); if (g) g.setAttribute("aria-pressed", FILTRI.gratis);
  const s = $("[data-solo-salvati]"); if (s) s.setAttribute("aria-pressed", FILTRI.salvate);
  const c = $("#cerca"); if (c && c.value !== FILTRI.q) c.value = FILTRI.q;
  const z = $("#f-zona"); if (z) z.value = FILTRI.zona;
  const t = $("#f-tipo"); if (t) t.value = FILTRI.tipo;
  const o = $("#f-ord"); if (o) o.value = FILTRI.ord;
  $$("[data-vista]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.vista === FILTRI.vista));
  const altri = $("#altri"); if (altri && (FILTRI.zona || FILTRI.tipo || FILTRI.ord !== "chiusura")) altri.open = true;
}

let VISIBILI = [];
function applica() {
  VISIBILI = CARDS.filter(passa);
  const set = new Set(VISIBILI);
  CARDS.forEach((c) => { c.hidden = !set.has(c); });
  ordina(VISIBILI);
  const n = VISIBILI.length;
  const conta = $("#conta");
  if (conta) conta.textContent = FISSA ? `${n} ${n === 1 ? "mostra" : "mostre"}` : `${n} ${n === 1 ? "mostra" : "mostre"}`;
  const vuoto = $("#vuoto");
  if (vuoto) vuoto.hidden = n > 0;
  const nAperte = $("#n-aperte");
  if (nAperte) nAperte.textContent = CARDS.filter((c) => (!c.dataset.dal || c.dataset.dal <= OGGI) && !(c.dataset.al && c.dataset.al < OGGI)).length;
  if (!FISSA) { scriviUrl(); disegnaControlli(); aggiornaVista(); }
}

function iniziaFiltri() {
  CARDS.forEach((c) => mettiBadge($(".badge", c), c.dataset.dal, c.dataset.al));
  if (FISSA || !$("#barra")) { applica(); return; }
  leggiUrl();
  $$(".q[data-quando]").forEach((b) => b.addEventListener("click", () => { FILTRI.quando = b.dataset.quando; applica(); }));
  $$(".riga-cat .chip").forEach((b) => b.addEventListener("click", () => { FILTRI.cat = FILTRI.cat === b.dataset.cat ? "" : b.dataset.cat; applica(); }));
  $("[data-gratis]").addEventListener("click", () => { FILTRI.gratis = !FILTRI.gratis; applica(); });
  $("[data-solo-salvati]").addEventListener("click", () => { FILTRI.salvate = !FILTRI.salvate; applica(); });
  let t;
  $("#cerca").addEventListener("input", (e) => { clearTimeout(t); t = setTimeout(() => { FILTRI.q = e.target.value; applica(); }, 120); });
  $("#f-zona").addEventListener("change", (e) => { FILTRI.zona = e.target.value; applica(); });
  $("#f-tipo").addEventListener("change", (e) => { FILTRI.tipo = e.target.value; applica(); });
  $("#f-ord").addEventListener("change", (e) => { FILTRI.ord = e.target.value; applica(); });
  $$("[data-vista]").forEach((b) => b.addEventListener("click", () => { FILTRI.vista = b.dataset.vista; applica(); }));
  const az = $("#azzera");
  if (az) az.addEventListener("click", () => { Object.assign(FILTRI, { q: "", quando: "tutte", cat: "", zona: "", tipo: "", gratis: false, salvate: false }); applica(); });
  addEventListener("popstate", () => { leggiUrl(); applica(); });
  applica();
}

// ───────── mappa (MapLibre + PMTiles, tutto servito dal sito) ─────────
let CARICAMENTO_MAPPA = null, MAPPA_OBJ = null, MARKERS = [], LUOGHI = null, ML = null;
const RIQUADRO = [[9.04, 45.39], [9.29, 45.55]];     // lo stesso di milano.pmtiles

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
const chiaro = () => matchMedia("(prefers-color-scheme: light)").matches;
function stileMappa() {
  const tema = chiaro() ? "light" : "dark", base = location.origin + MAPPA;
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

function disegnaPunti() {
  if (!MAPPA_OBJ || !LUOGHI) return;
  MARKERS.forEach((m) => m.remove());
  MARKERS = [];
  const per = puntiVisibili();
  for (const [slug, cards] of per) {
    const l = LUOGHI[slug];
    if (!l) continue;
    const el = document.createElement("button");
    el.type = "button"; el.className = "pin"; el.textContent = cards.length;
    el.setAttribute("aria-label", `${l.n}: ${cards.length} ${cards.length === 1 ? "mostra" : "mostre"}`);
    const voci = cards.slice(0, 6).map((c) => `<a href="/mostra/${esc(c.dataset.slug)}/">${esc(c.querySelector("h3").textContent)}</a>`).join("")
      + (cards.length > 6 ? `<a href="/luogo/${esc(slug)}/">+ altre ${cards.length - 6}…</a>` : "");
    const popup = new ML.Popup({ offset: 22, closeButton: true }).setHTML(`<strong>${esc(l.n)}</strong>${voci}<a href="/luogo/${esc(slug)}/">Tutte le mostre del luogo →</a>`);
    MARKERS.push(new ML.Marker({ element: el }).setLngLat([l.ln, l.la]).setPopup(popup).addTo(MAPPA_OBJ));
  }
}

async function apriMappa() {
  const box = $("#mappa-box");
  try {
    const ml = await caricaMappa();
    if (!MAPPA_OBJ) {
      MAPPA_OBJ = new ml.Map({ container: "mappa", style: stileMappa(), bounds: RIQUADRO, fitBoundsOptions: { padding: 20 },
        maxBounds: [[8.9, 45.3], [9.4, 45.65]], minZoom: 9, maxZoom: 17, cooperativeGestures: !matchMedia("(pointer:coarse)").matches, attributionControl: { compact: true } });
      MAPPA_OBJ.addControl(new ml.NavigationControl({ showCompass: false }), "top-right");
      MAPPA_OBJ.once("load", disegnaPunti);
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

// ───────── pagina di una mostra: calendario e condivisione ─────────
function iniziaScheda() {
  const s = $(".scheda[data-slug][data-titolo]");
  if (!s) return;
  const { dal, al, titolo, sede, indirizzo } = s.dataset;
  mettiBadge($(".badge", s), dal, al);
  const ics = $("#b-ics");
  if (ics) {
    if (!dal) ics.hidden = true;
    ics.addEventListener("click", () => {
      const f = (iso) => iso.replace(/-/g, "");
      const fine = al ? new Date(Date.parse(al + "T12:00:00Z") + GIORNO).toISOString().slice(0, 10) : dal;   // la fine è esclusiva
      const t = (x) => String(x).replace(/([,;\\])/g, "\\$1").replace(/\n/g, "\\n");
      const corpo = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Milano Mostre//IT", "BEGIN:VEVENT",
        `UID:${s.dataset.slug}@milanomostre.it`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`,
        `DTSTART;VALUE=DATE:${f(dal)}`, `DTEND;VALUE=DATE:${f(fine)}`, `SUMMARY:${t(titolo)}`,
        `LOCATION:${t(sede + (indirizzo ? ", " + indirizzo : ""))}`, `URL:${location.href.split("?")[0]}`, "END:VEVENT", "END:VCALENDAR"].join("\r\n");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([corpo], { type: "text/calendar" }));
      a.download = s.dataset.slug + ".ics";
      document.body.append(a); a.click(); a.remove();
    });
  }
  const sh = $("#b-condividi");
  if (sh) sh.addEventListener("click", async () => {
    const url = location.origin + location.pathname + "?ref=condividi";
    try {
      if (navigator.share) await navigator.share({ title: titolo, text: `${titolo} — ${sede}`, url });
      else { await navigator.clipboard.writeText(url); sh.textContent = "Link copiato"; setTimeout(() => (sh.textContent = "Condividi"), 2000); }
    } catch { /* annullato */ }
  });
}

// ───────── privacy: cancella i dati salvati ─────────
function iniziaPrivacy() {
  const b = $("#b-cancella");
  if (!b) return;
  b.addEventListener("click", () => {
    try { localStorage.removeItem(CHIAVE_SALVATE); } catch { /* niente */ }
    SALVATE = new Set();
    $("#esito-cancella").textContent = "Fatto: non c'è più niente salvato.";
  });
}

// ───────── installabile ─────────
if ("serviceWorker" in navigator && location.protocol === "https:") {
  addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
}

iniziaFiltri();
iniziaScheda();
iniziaPrivacy();
disegnaSalvate();

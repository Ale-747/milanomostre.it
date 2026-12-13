/* Milano Mostre — la pagina unica (13/12/2026: stessa struttura di eventibergamo.it, per le mostre).

   Legge /dati/corrente.json — tutte le mostre aperte e in arrivo, con categorie, zone e parole chiave —
   e decide qui, nel browser, cos'è "oggi": il sito si riallinea da solo anche se nessuno lo rigenera
   (una mostra finita non resta in elenco). Le stesse schede sono già nell'HTML scritto da genera.py
   (per Google e per chi non ha JavaScript): questo script le riscrive e ci mette sopra filtri,
   ricerca, mappa, profilo, Salva/Calendario/Condividi, Scorri e il giro di benvenuto.

   Sulle altre pagine (mostra, luogo, categoria, zona, privacy…) fa solo le piccole cose: Salva,
   Calendario e Condividi della scheda, «Portami lì» su Apple Mappe sugli iPhone, il bollo "ultimo
   giorno", il bottone che cancella i dati in /privacy/. */

const ROMA = "Europe/Rome";
const $ = (sel) => document.querySelector(sel);
const MAPPA = "/mappa/";

function oggiRoma() {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: ROMA }).format(new Date());
}
function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
/* Per cercare: minuscolo, senza accenti e senza punteggiatura. */
function norm(s) {
  return String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}
/* Il contatore (GoatCounter, senza cookie): conta solo le pagine viste. Se un giorno si contano
   anche le azioni, passano da qui, con nomi fissi e mai quello che scrivi. */
function conta() { /* per ora niente: solo pagine viste (vedi /privacy/) */ }

const GIORNI_IT = ["domenica", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato"];
const MESI_IT = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
const MESI_B = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];

function dataUTC(iso) { const [a, m, g] = iso.split("-").map(Number); return new Date(Date.UTC(a, m - 1, g)); }
function piuGiorni(iso, n) { const x = dataUTC(iso); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }
function traGiorni(da, a) { return Math.round((dataUTC(a) - dataUTC(da)) / 86400000); }
function nomeGiorno(iso) { return GIORNI_IT[dataUTC(iso).getUTCDay()]; }
function giornoMese(iso) { const x = dataUTC(iso); return `${x.getUTCDate()} ${MESI_IT[x.getUTCMonth()]}`; }
function breve(iso, anno = false) {
  const x = dataUTC(iso);
  return `${x.getUTCDate()} ${MESI_B[x.getUTCMonth()]}${anno ? " " + x.getUTCFullYear() : ""}`;
}

/* ------------------------------------------------------------------ quando

   I filtri di data. Una mostra è "aperta" in un giorno se quel giorno sta tra `dal` e `al`
   (senza `dal` è già aperta; senza `al` non ha una chiusura nota). «Weekend» è sabato e
   domenica di questa settimana; «Ultimi giorni» le aperte che chiudono entro sette giorni. */

const QUANDO = [
  ["ora", "Aperte ora"], ["weekend", "Weekend"], ["chiusura", "Ultimi giorni"], ["arrivo", "In arrivo"], ["tutte", "Tutte"],
];
const GIORNI_BOTTONI = 14;      // quanti giorni, da oggi, nella riga «quando»
const SETTIMANA = 7;

function weekend(oggi) {
  const wd = dataUTC(oggi).getUTCDay();
  const sab = wd === 0 ? piuGiorni(oggi, -1) : piuGiorni(oggi, 6 - wd);
  return [sab, piuGiorni(sab, 1)].filter((d) => d >= oggi);
}
const apertaIl = (m, d) => (!m.dal || m.dal <= d) && (!m.al || m.al >= d);
function passaQuando(m, q, oggi) {
  if (q === "tutte") return !m.al || m.al >= oggi;
  if (q === "arrivo") return !!m.dal && m.dal > oggi;
  if (q === "chiusura") return apertaIl(m, oggi) && !!m.al && m.al <= piuGiorni(oggi, SETTIMANA - 1);
  if (q === "weekend") return weekend(oggi).some((d) => apertaIl(m, d));
  if (/^\d{4}-\d\d-\d\d$/.test(q)) return apertaIl(m, q);
  return apertaIl(m, oggi);                                   // "ora"
}

/* Le gallerie, i musei… (il tipo del luogo, da fonti/luoghi.json): nel pannello Filtri come le fasce di eventibergamo. */
const TIPI = [["museo", "Musei"], ["fondazione", "Fondazioni ed enti"], ["galleria", "Gallerie"], ["spazio", "Altri spazi"]];

/* Il prezzo sulla scheda: «gratis» solo se la fonte lo dice; le gallerie private senza altre notizie
   sono «di norma gratis» (genera.py, ingresso()). Il prezzo non si stima mai. */
function badgePrezzo(m) {
  if (m.ing === "gratis") return { testo: "gratis", cls: "prezzo" };
  if (m.ing === "di_norma_gratis") return { testo: "di norma gratis", cls: "prezzo norma", titolo: "Le gallerie private sono di norma a ingresso libero: controlla la fonte" };
  if (m.ing === "pagamento") return { testo: m.pz || "biglietto", cls: "prezzo pay" };
  return { testo: "n.d.", cls: "prezzo nd", titolo: "Prezzo non pubblicato dalle fonti" };
}
const liberaOk = (m) => m.ing === "gratis" || m.ing === "di_norma_gratis";

/* Quanto manca alla chiusura (o all'apertura): la riga piccola sopra le date. */
function stato(m, oggi) {
  if (m.dal && m.dal > oggi) {
    const n = traGiorni(oggi, m.dal);
    return { cls: "arriva", testo: n === 1 ? "apre domani" : n <= 7 ? `apre ${nomeGiorno(m.dal)}` : `apre il ${breve(m.dal)}` };
  }
  if (!m.al) return null;
  const n = traGiorni(oggi, m.al);
  if (n < 0) return { cls: "finita", testo: "conclusa" };
  if (n === 0) return { cls: "urgente", testo: "ultimo giorno" };
  if (n === 1) return { cls: "urgente", testo: "chiude domani" };
  if (n < SETTIMANA) return { cls: "presto", testo: `chiude tra ${n} giorni` };
  return null;
}
/* La colonna grande a sinistra (dove eventibergamo mette l'ora): fino a quando, o da quando. */
function ore(m, oggi) {
  if (m.dal && m.dal > oggi) return `<div class="ora"><small class="pre">dal</small>${esc(breve(m.dal))}</div>`;
  if (m.al) return `<div class="ora"><small class="pre">fino al</small>${esc(breve(m.al))}</div>`;
  return '<div class="ora"><small class="pre">aperta</small>—</div>';
}
function periodo(m) {
  if (m.dal && m.al) return `${breve(m.dal, m.dal.slice(0, 4) !== m.al.slice(0, 4))} – ${breve(m.al, true)}`;
  if (m.al) return `fino al ${breve(m.al, true)}`;
  if (m.dal) return `dal ${breve(m.dal, true)}`;
  return "";
}
/* La riga piccola sotto il luogo: l'altra data, quella che la colonna grande non dice. */
function altraData(m, oggi) {
  const t = m.dal && m.dal > oggi ? (m.al ? `fino al ${breve(m.al, true)}` : "") : m.dal ? `aperta dal ${breve(m.dal, m.dal.slice(0, 4) !== oggi.slice(0, 4))}` : "";
  return t ? `<div class="periodo">${esc(t)}</div>` : "";
}
const zonaHtml = (m) => (m.zn ? `<span class="zona" data-z="${esc(m.z)}">${esc(m.zn)}</span>` : "");

/* ------------------------------------------------------------------ righe

   Il titolo è un link che copre tutta la scheda (stile.css, `.vai::after`) e porta alla pagina
   della mostra (/mostra/<slug>/), dove c'è il bottone «Vai alla fonte». Le parole chiave restano
   bottoni sopra il link: toccate, accendono il filtro. Stesso markup di riga() in genera.py. */
function riga(m, i) {
  const { oggi } = STATO;
  const p = badgePrezzo(m);
  const salvata = SALVATE.has(m.s);
  const st = stato(m, oggi);
  const nuova = eNuova(m);
  const luogo = `<a href="/luogo/${esc(m.l)}/">${esc(m.sede)}</a>`;
  const kw = m.kw?.length
    ? `<div class="kw">${m.kw.map((k) => `<button type="button" data-kw="${esc(k)}" aria-pressed="false">${esc(k)}</button>`).join("")}</div>` : "";
  const cat = STATO.cat[m.c];
  const testo = norm([m.t, m.sede, m.zn, m.c, cat?.etichetta, cat?.breve, liberaOk(m) ? "gratis ingresso libero" : "", ...(m.kw ?? []), m.d].join(" "));
  return `<li data-i="${i}" data-k="${esc(m.s)}" data-cat="${esc(m.c)}" data-zona="${esc(m.z ?? "")}" data-tipo="${esc(m.tipo ?? "")}"${
      liberaOk(m) ? ' data-gratis="1"' : ""}${nuova ? ' data-nuovo="1"' : ""}${m.kw?.length ? ` data-kw="${esc(m.kw.join("|"))}"` : ""} data-t="${esc(testo)}">
      ${ore(m, oggi)}
      <div class="corpo">
        ${st ? `<div class="stato ${st.cls}">${esc(st.testo)}</div>` : ""}
        <div class="nome"><i>${esc(cat?.icona ?? "✨")}</i><a class="vai" href="/mostra/${esc(m.s)}/">${esc(m.t)}</a>${nuova ? '<span class="nuovo">nuova</span>' : ""}</div>
        <div class="dove">${luogo} ${zonaHtml(m)}</div>
        ${altraData(m, oggi)}${kw}
      </div>
      <div class="${p.cls}"${p.titolo ? ` title="${esc(p.titolo)}"` : ""}>${esc(p.testo)}</div>
      <div class="gesti">
        <button type="button" class="gesto" data-gesto="salva" aria-pressed="${salvata}">${salvata ? "★ Salvata" : "☆ Salva"}</button>
        <button type="button" class="gesto" data-gesto="calendario">${ICONA_CAL}Calendario</button>
        <button type="button" class="gesto" data-gesto="condividi">${ICONA_COND}<span>Condividi</span></button>
      </div>
    </li>`;
}

/* Le sezioni della lista (dove eventibergamo ha i giorni): prima le ultime settimane di vita, poi
   le mostre per mese di chiusura, poi quelle che devono ancora aprire, per mese di apertura. Le
   sezioni sono sempre le stesse: i filtri (anche «quando») nascondono, non ridisegnano. */
function sezioni(mostre, oggi) {
  const fineSett = piuGiorni(oggi, SETTIMANA - 1);
  const gruppi = new Map();
  const metti = (k, titolo, ordine, m) => {
    if (!gruppi.has(k)) gruppi.set(k, { k, titolo, ordine, voci: [] });
    gruppi.get(k).voci.push(m);
  };
  const annoOggi = oggi.slice(0, 4);
  const mese = (iso) => `${MESI_IT[+iso.slice(5, 7) - 1]}${iso.slice(0, 4) !== annoOggi ? " " + iso.slice(0, 4) : ""}`;
  mostre.forEach((m) => {
    if (m.al && m.al < oggi) return;
    if (m.dal && m.dal > oggi) metti(`a-${m.dal.slice(0, 7)}`, `Aprono a ${mese(m.dal)}`, `2-${m.dal}`, m);
    else if (m.al && m.al <= fineSett) metti("ultimi", "Ultimi giorni", "0", m);
    else if (m.al) metti(`c-${m.al.slice(0, 7)}`, `Fino a ${mese(m.al)}`, `1-${m.al.slice(0, 7)}`, m);
    else metti("senza", "Senza data di chiusura", "1-9999", m);
  });
  const ordinaVoci = (k) => (k.startsWith("a-")
    ? (a, b) => a.dal.localeCompare(b.dal) || a.t.localeCompare(b.t, "it")
    : (a, b) => (a.al ?? "9999").localeCompare(b.al ?? "9999") || a.t.localeCompare(b.t, "it"));
  return [...gruppi.values()].sort((a, b) => a.ordine.localeCompare(b.ordine))
    .map((g) => ({ ...g, voci: g.voci.sort(ordinaVoci(g.k)) }));
}

/* ------------------------------------------------------------------ profilo

   Chi visita può dire una volta cosa gli interessa e ritrovarlo già acceso ogni volta che torna.
   Nessun account e nessun server: un cookie tecnico su questo dispositivo (`ms_profilo`), scritto
   solo a un click («Salva» o «No grazie»), mai all'arrivo: per questo non serve il banner.
   Il profilo preseleziona tutti i filtri tranne le parole chiave: quando, categorie, zona, tipo
   di luogo, ingresso libero. */
const COOKIE = "ms_profilo";
const UN_ANNO = 60 * 60 * 24 * 365;

function leggiProfilo() {
  try {
    const r = document.cookie.split("; ").find((c) => c.startsWith(COOKIE + "="));
    if (!r) return null;
    const p = JSON.parse(decodeURIComponent(r.slice(COOKIE.length + 1)));
    const arr = (x) => (Array.isArray(x) ? x.map(String) : []);
    return { cat: arr(p.cat), zona: arr(p.zona), tipo: arr(p.tipo).filter((k) => TIPI.some(([t]) => t === k)),
             gratis: !!p.gratis, quando: QUANDO.some(([k]) => k === p.quando) ? p.quando : "", no: !!p.no };
  } catch { return null; }
}
function scriviProfilo(p) {
  const sicuro = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${COOKIE}=${encodeURIComponent(JSON.stringify(p))}; Max-Age=${UN_ANNO}; Path=/; SameSite=Lax${sicuro}`;
  STATO.profilo = leggiProfilo();
}
function cancellaProfilo() {
  document.cookie = `${COOKIE}=; Max-Age=0; Path=/; SameSite=Lax`;
  STATO.profilo = null;
}
function profiloAttivo() { return STATO.profilo && !STATO.profilo.no ? STATO.profilo : null; }
function applicaProfilo(f, p) {
  f.cat = new Set(p.cat);
  f.zona = new Set(p.zona);
  f.tipo = new Set(p.tipo);
  f.gratis = p.gratis;
  if (p.quando) f.quando = p.quando;
}

function apriProfilo() {
  let dlg = $("dialog.profilo");
  if (!dlg) {
    dlg = document.createElement("dialog");
    dlg.className = "profilo";
    dlg.setAttribute("aria-labelledby", "profilo-titolo");
    document.body.append(dlg);
    dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
  }
  const p = profiloAttivo(), f = STATO.f;
  const sc = p ? { cat: new Set(p.cat), zona: new Set(p.zona), tipo: new Set(p.tipo), gratis: p.gratis, quando: p.quando || "ora" }
               : { cat: new Set(f.cat), zona: new Set(f.zona), tipo: new Set(f.tipo), gratis: f.gratis,
                   quando: QUANDO.some(([k]) => k === f.quando) ? f.quando : "ora" };
  const bott = (gruppo, val, testo, on, icona = "") =>
    `<button type="button" class="chip${on ? " sel" : ""}" data-gruppo="${gruppo}" data-val="${esc(val)}"
      aria-pressed="${on}">${icona ? `<i>${esc(icona)}</i>` : ""}${esc(testo)}</button>`;
  dlg.innerHTML = `
    <div class="occhiello"><span id="profilo-titolo">Il tuo profilo</span></div>
    <h2>Cosa ti interessa?</h2>
    <p class="aiuto">Scegli i filtri che vuoi trovare già accesi quando entri. Niente scelto vuol dire tutto.</p>
    <h3>Quando</h3><div class="chips">${QUANDO.map(([k, t]) => bott("quando", k, t, sc.quando === k)).join("")}</div>
    <h3>Categorie</h3><div class="chips">${STATO.dati.categorie.map((c) => bott("cat", c.chiave, c.etichetta, sc.cat.has(c.chiave), c.icona)).join("")}</div>
    <h3>Zona</h3><p class="aiuto">Anche più d'una; nessuna vuol dire tutta Milano.</p><div class="chips">${STATO.dati.zone.map((z) => bott("zona", z.chiave, z.nome, sc.zona.has(z.chiave))).join("")}</div>
    <h3>Luogo</h3><p class="aiuto">Anche più d'uno; nessuno vuol dire ogni luogo.</p><div class="chips">${TIPI.map(([k, t]) => bott("tipo", k, t, sc.tipo.has(k))).join("")}</div>
    <h3>Ingresso</h3><div class="chips">${bott("gratis", "1", "Gratis o di norma gratis", sc.gratis)}</div>
    <div class="azioni">
      <button type="button" class="bott pieno" data-azione="salva">Salva</button>
      <button type="button" class="bott" data-azione="chiudi">Annulla</button>
    </div>
    <p class="privacy">Le scelte restano in un cookie tecnico su questo dispositivo, per un anno.
      Niente account, e non le legge nessuno: se cancelli i cookie si riparte da zero.
      <a href="/privacy/">Privacy e cookie</a>.
      ${p ? '<button type="button" class="link" data-azione="cancella">Cancella il profilo</button>' : ""}</p>`;
  const segna = (gruppo) => dlg.querySelectorAll(`.chip[data-gruppo="${gruppo}"]`).forEach((b) => {
    const v = b.dataset.val;
    const on = ["cat", "zona", "tipo"].includes(gruppo) ? sc[gruppo].has(v) : gruppo === "gratis" ? sc.gratis : sc[gruppo] === v;
    b.classList.toggle("sel", on);
    b.setAttribute("aria-pressed", on);
  });
  dlg.querySelectorAll(".chip[data-gruppo]").forEach((b) => b.addEventListener("click", () => {
    const g = b.dataset.gruppo, v = b.dataset.val;
    if (["cat", "zona", "tipo"].includes(g)) { if (sc[g].has(v)) sc[g].delete(v); else sc[g].add(v); }
    else if (g === "gratis") sc.gratis = !sc.gratis;
    else sc[g] = v;
    segna(g);
  }));
  dlg.querySelector('[data-azione="salva"]').addEventListener("click", () => {
    scriviProfilo({ cat: [...sc.cat], zona: [...sc.zona], tipo: [...sc.tipo], gratis: sc.gratis, quando: sc.quando === "ora" ? "" : sc.quando });
    f.kw = new Set();
    applicaProfilo(f, profiloAttivo());
    dlg.close();
    render();
  });
  dlg.querySelector('[data-azione="chiudi"]').addEventListener("click", () => dlg.close());
  dlg.querySelector('[data-azione="cancella"]')?.addEventListener("click", () => { cancellaProfilo(); dlg.close(); render(); });
  dlg.showModal();
}

function invito() {
  if (STATO.profilo) return "";
  return `<div class="invito">
      <button type="button" class="invito-apri" data-azione="profilo"><b>Fatti il tuo filtro</b>
        <span>salva le tue scelte</span><i aria-hidden="true">→</i></button>
      <button type="button" class="invito-no" data-azione="no-profilo" aria-label="No grazie">×</button>
    </div>`;
}

/* ------------------------------------------------------------------ stato e indirizzo */

let STATO = null;

const TITOLI = {
  ora: ["Mostre", "a Milano"], weekend: ["Weekend", "in mostra"], chiusura: ["Ultimi giorni", "a Milano"],
  arrivo: ["In arrivo", "a Milano"], tutte: ["Tutte le mostre", "di Milano"],
};

function filtriVuoti(quando) {
  return { quando, q: "", cat: new Set(), zona: new Set(), tipo: new Set(), gratis: false, kw: new Set(),
           salvate: false, vicino: false, nuove: false };
}
function leggiIndirizzo(f) {
  const u = new URLSearchParams(location.search);
  const lista = (k) => (u.get(k) ? u.get(k).split(",").filter(Boolean) : []);
  if (u.get("quando")) f.quando = u.get("quando");
  if (u.get("q")) f.q = u.get("q");
  if (u.has("cat")) f.cat = new Set(lista("cat"));
  f.zona = new Set(lista("zona"));
  f.tipo = new Set(lista("tipo"));
  f.gratis = u.get("gratis") === "1";
  f.kw = new Set(lista("kw"));
  return ["cat", "zona", "tipo", "gratis", "kw", "q", "quando"].some((k) => u.has(k));
}
function scriviIndirizzo() {
  const f = STATO.f, u = new URLSearchParams();
  if (f.quando !== STATO.quandoPagina) u.set("quando", f.quando);
  if (f.q) u.set("q", f.q);
  if (f.cat.size) u.set("cat", [...f.cat].join(","));
  if (f.zona.size) u.set("zona", [...f.zona].join(","));
  if (f.tipo.size) u.set("tipo", [...f.tipo].join(","));
  if (f.gratis) u.set("gratis", "1");
  if (f.kw.size) u.set("kw", [...f.kw].join(","));
  const s = u.toString();
  history.replaceState(history.state, "", location.pathname + (s ? "?" + s : "") + location.hash);
}

/* ------------------------------------------------------------------ render */

/* Le porte sotto il titolo (come le pagine di stagione di eventibergamo): le pagine che contano. */
function porte() {
  const voci = STATO.dati.porte ?? [];
  if (!voci.length) return "";
  return `<nav class="tabs speciali" aria-label="Le pagine">${voci.map((p) => `<a class="tab" href="${esc(p.url)}">${esc(p.nome)}</a>`).join("")}</nav>`;
}

const FILE_LATERALI = ["#app .quando-riga", "#app .mappa-quando", "#app .tessere", "#app .tag", "#app .ascorri"];
function ricordaScorrimento() { return FILE_LATERALI.map((sel) => [...document.querySelectorAll(sel)].map((el) => el.scrollLeft)); }
function rimettiScorrimento(prima) {
  FILE_LATERALI.forEach((sel, i) => document.querySelectorAll(sel).forEach((el, j) => { if (prima[i]?.[j]) el.scrollLeft = prima[i][j]; }));
}
function vistaAncorata() {
  if (document.body.classList.contains("mappa-piena")) return null;
  const el = STATO?.mappaAperta ? $("#mappa-blocco") : null;
  return el && !el.hidden ? { sel: "#mappa-blocco", top: el.getBoundingClientRect().top } : null;
}
function rimettiAncora(a) {
  const el = a && $(a.sel);
  if (!el || el.hidden) return;
  const d = el.getBoundingClientRect().top - a.top;
  if (Math.abs(d) > 1) scrollBy({ top: d, behavior: "instant" });
}

/* Una fila che scorre di lato (le categorie): frecce ai lati e bordi sfumati se non ci sta tutta,
   e la prima volta della sessione un piccolo scorrimento avanti e indietro. */
function frecceScorri(fila) {
  const box = fila?.parentElement;
  if (!box?.classList.contains("scorri-box")) return;
  const sx = box.querySelector(".freccia.sx"), dx = box.querySelector(".freccia.dx");
  const aggiorna = () => {
    const max = fila.scrollWidth - fila.clientWidth;
    const prima = fila.scrollLeft > 4, dopo = fila.scrollLeft < max - 4;
    sx.hidden = !prima; dx.hidden = !dopo;
    box.classList.toggle("ha-prima", prima);
    box.classList.toggle("ha-dopo", dopo);
  };
  const passo = () => Math.max(160, fila.clientWidth * 0.7);
  [sx, dx].forEach((b) => b.addEventListener("click", () => fila.scrollBy({ left: passo() * Number(b.dataset.scorri), behavior: "smooth" })));
  fila.addEventListener("scroll", aggiorna, { passive: true });
  addEventListener("resize", aggiorna, { passive: true });
  aggiorna();
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches && fila.scrollWidth > fila.clientWidth + 4 && !sessionStorage.getItem("ms_scorri_visto")) {
    sessionStorage.setItem("ms_scorri_visto", "1");
    setTimeout(() => { fila.scrollBy({ left: 70, behavior: "smooth" }); setTimeout(() => fila.scrollBy({ left: -70, behavior: "smooth" }), 650); }, 900);
  }
}

function render() {
  const ancora = vistaAncorata();
  chiudiScheda();
  const cornice = STATO.mappa ? document.querySelector("#mappa-blocco .mappa-cornice") : null;
  if (cornice) STATO.reinquadra = true;
  const scorrimento = ricordaScorrimento();
  const { dati, oggi, f } = STATO;
  const mostre = dati.mostre.filter((m) => !m.al || m.al >= oggi);

  // Le categorie delle tessere: solo quelle che hanno mostre, dalla più presente.
  const nCat = new Map();
  mostre.forEach((m) => nCat.set(m.c, (nCat.get(m.c) ?? 0) + 1));
  const cats = dati.categorie.filter((c) => nCat.has(c.chiave)).sort((a, b) => nCat.get(b.chiave) - nCat.get(a.chiave));
  f.cat = new Set([...f.cat].filter((c) => nCat.has(c)));

  const kwConta = new Map();
  mostre.forEach((m) => (m.kw ?? []).forEach((k) => kwConta.set(k, (kwConta.get(k) ?? 0) + 1)));
  const kw = [...kwConta.keys()].sort((a, b) => kwConta.get(b) - kwConta.get(a) || a.localeCompare(b, "it"));

  STATO.righe = [];
  const html = sezioni(mostre, oggi).map((g) => {
    const righe = g.voci.map((m) => riga(m, STATO.righe.push(m) - 1)).join("");
    return `<section class="giorno${g.k === "ultimi" ? " oggi" : ""}" id="s-${esc(g.k)}" data-sez="${esc(g.k)}">
        <h2>${esc(g.titolo)}${g.k === "ultimi" ? '<span class="oggi-bollo">entro 7 giorni</span>' : ""}</h2>
        <ul class="lista">${righe}</ul>
      </section>`;
  }).join("");

  const giorno = /^\d{4}-/.test(f.quando);
  const titolo = TITOLI[f.quando] ?? [f.quando === oggi ? "Oggi" : nomeGiorno(f.quando), giornoMese(f.quando)];
  const nQuando = mostre.filter((m) => passaQuando(m, f.quando, oggi)).length;
  const luoghi = new Set(mostre.filter((m) => passaQuando(m, f.quando, oggi)).map((m) => m.l)).size;

  const rapidi = QUANDO.map(([k, t]) => `<button type="button" class="pill${f.quando === k ? " sel" : ""}"
      data-quando="${k}" aria-pressed="${f.quando === k}">${t}</button>`).join("");
  const giorniBtn = Array.from({ length: GIORNI_BOTTONI }, (_, i) => piuGiorni(oggi, i)).map((d) => {
    const x = dataUTC(d);
    return `<button type="button" class="dì${f.quando === d ? " sel" : ""}" data-quando="${d}" aria-pressed="${f.quando === d}">
        <small>${esc(nomeGiorno(d).slice(0, 3))}</small><b>${x.getUTCDate()}</b><small>${esc(MESI_B[x.getUTCMonth()])}</small></button>`;
  }).join("");
  const tessere = cats.map((c) => `<button type="button" class="tessera${f.cat.has(c.chiave) ? " sel" : ""}"
      data-cat="${esc(c.chiave)}" aria-pressed="${f.cat.has(c.chiave)}"><i>${esc(c.icona)}</i>
      <span>${esc(c.breve ?? c.etichetta)}</span><em>${nCat.get(c.chiave)}</em></button>`).join("");
  const tag = kw.map((k) => `<button type="button" data-kw="${esc(k)}" aria-pressed="false">#${esc(k)}</button>`).join("");

  $("#app").innerHTML = `
    <header class="testata">
      <div class="marchio"><a href="/"><span class="punto"></span><b>Milano <span>Mostre</span></b></a>
        <button type="button" class="bott apri-profilo" data-azione="profilo">${profiloAttivo() ? "Il tuo profilo" : "Profilo"}</button></div>
      <h1>${esc(titolo[0])} <em>${esc(titolo[1])}</em></h1>
      <p class="sottotitolo">${nQuando} ${nQuando === 1 ? "mostra" : "mostre"} in ${luoghi} ${luoghi === 1 ? "luogo" : "luoghi"}: musei, fondazioni, gallerie e spazi. Tocca una mostra per i dettagli e la fonte.</p>
      ${porte()}
      ${invito()}
    </header>
    ${bloccoChiudono()}
    ${giorno ? "" : bloccoAperte()}

    <div class="barra" id="barra">
      <div class="cerca">
        <label for="cerca" class="vh">Cerca</label>
        <input type="search" id="cerca" value="${esc(f.q)}" autocomplete="off" placeholder="Cerca mostre, artisti, luoghi…" enterkeyhint="search">
      </div>
      <div class="quando-riga" id="filtro-quando" role="group" aria-label="Quando">${rapidi}<span class="sep"></span>${giorniBtn}</div>
      <div class="vista" role="group" aria-label="Come vedere le mostre">
        <button type="button" class="${STATO.mappaAperta ? "" : "sel"}" data-vista="lista" aria-pressed="${!STATO.mappaAperta}"><span class="vi" aria-hidden="true">☰ </span>Lista</button>
        <button type="button" class="${STATO.mappaAperta ? "sel" : ""}" data-vista="mappa" aria-pressed="${!!STATO.mappaAperta}"><span class="vi" aria-hidden="true">⌖ </span>Mappa</button>
      </div>
    </div>

    <section class="filtri" aria-label="Filtri">
      <div class="scorri-box"><div class="tessere" id="filtro-cat" role="group" aria-label="Categoria">${tessere}</div>
        <button type="button" class="freccia sx" data-scorri="-1" aria-label="Categorie precedenti" hidden>‹</button>
        <button type="button" class="freccia dx" data-scorri="1" aria-label="Altre categorie" hidden>›</button></div>
      <div class="esito">
        <button type="button" class="bott-filtri" id="apri-filtri" aria-controls="pannello-filtri">
          <span class="icona-filtri" aria-hidden="true"></span>Filtri<b id="n-filtri" hidden></b></button>
        <button type="button" class="bott-filtri" id="solo-salvate" aria-pressed="false" hidden>★ Salvate <b></b></button>
        <button type="button" class="bott-filtri" id="vicino" aria-pressed="${f.vicino}">${ICONA_POS}<span>Vicino a me</span></button>
        <button type="button" class="bott-filtri" id="nuove" aria-pressed="false" hidden>✦ Novità</button>
        <button type="button" class="bott-filtri" id="scorri">↔ Scorri</button>
        <button type="button" class="bott-filtri" id="immagine" hidden>Crea l'immagine</button>
        <p id="conteggio" aria-live="polite"></p>
        <button type="button" class="link" data-azione="azzera" hidden>Azzera i filtri</button>
      </div>
      <dialog class="pannello" id="pannello-filtri" aria-labelledby="pannello-titolo">
        <div class="pannello-testa"><h2 id="pannello-titolo">Filtri</h2>
          <button type="button" class="chiudi-pannello" data-azione="chiudi-filtri" aria-label="Chiudi">×</button></div>
        <div class="pannello-corpo">
          <div class="riga-opzioni" id="filtro-extra">
            <h3>Zona</h3>
            ${dati.zone.map((z) => `<button type="button" class="pill" data-zona="${esc(z.chiave)}" aria-pressed="false">${esc(z.nome)}</button>`).join("")}
            <h3>Luogo</h3>
            ${TIPI.map(([k, t]) => `<button type="button" class="pill" data-tipo="${k}" aria-pressed="false">${t}</button>`).join("")}
            <h3>Ingresso</h3>
            <button type="button" class="pill${f.gratis ? " sel" : ""}" data-gratis="1" aria-pressed="${f.gratis}"
              title="Gratis secondo la fonte, o galleria privata (di norma a ingresso libero)">Gratis o di norma gratis</button>
          </div>
          ${tag ? `<h3>Com'è la mostra</h3>
          <div class="tag kw${STATO.kwAperte ? " aperte" : ""}" id="filtro-parole" role="group" aria-label="Parole chiave">${tag}</div>
          <button type="button" class="link mostra-kw" id="mostra-kw" aria-controls="filtro-parole" aria-expanded="${!!STATO.kwAperte}" hidden></button>` : ""}
        </div>
        <div class="pannello-piede">
          <button type="button" class="link" data-azione="azzera-pannello">Azzera</button>
          <button type="button" class="bott pieno" data-azione="chiudi-filtri" id="mostra-esito">Mostra</button>
        </div>
      </dialog>
    </section>
    ${bloccoMappa()}
    <p class="vuoto" id="vuoto" hidden></p>
    ${html}
    ${piede(dati)}
  `;

  if (cornice) document.querySelector("#mappa-blocco .mappa-cornice").replaceWith(cornice);
  window.msSegnaAspetto?.();
  collega();
  applicaFiltri();
  rimettiScorrimento(scorrimento);
  if (STATO.mappaAperta) apriMappa();
  rimettiAncora(ancora);
}

function collega() {
  const f = STATO.f;
  document.querySelectorAll('#app [data-azione="profilo"]').forEach((b) => b.addEventListener("click", apriProfilo));
  document.querySelector('#app [data-azione="no-profilo"]')?.addEventListener("click", () => {
    scriviProfilo({ no: 1 });
    document.querySelector("#app .invito")?.remove();
  });
  document.querySelector('#app [data-azione="tour"]')?.addEventListener("click", avviaTour);
  collegaInstalla();
  document.querySelector('#app [data-azione="chiudi-mappa"]')?.addEventListener("click", () => chiudiMappa());
  document.querySelector('#app [data-azione="filtri-mappa"]')?.addEventListener("click", () => { $("#pannello-filtri").showModal(); aggiornaMostraKw(); });
  document.querySelectorAll("#app [data-vista]").forEach((b) => b.addEventListener("click", () => {
    if (b.dataset.vista === "mappa") {
      apriMappa();
      if (!TELEFONO()) $("#mappa-blocco").scrollIntoView({ block: "start" });
    } else chiudiMappa();
  }));
  let attesa = null;
  $("#cerca").addEventListener("input", (e) => {
    clearTimeout(attesa);
    attesa = setTimeout(() => { f.q = e.target.value.trim(); applicaFiltri(); }, 150);
  });
  document.querySelectorAll("#app button[data-quando]").forEach((b) => b.addEventListener("click", () => {
    f.quando = b.dataset.quando;
    render();
  }));
  frecceScorri($("#filtro-cat"));
  document.querySelectorAll("#app .tessera[data-cat]").forEach((b) => b.addEventListener("click", () => {
    const v = b.dataset.cat;
    if (f.cat.has(v)) f.cat.delete(v); else f.cat.add(v);
    applicaFiltri();
  }));
  for (const k of ["zona", "tipo"]) {
    document.querySelectorAll(`#app .filtri [data-${k}]`).forEach((b) => b.addEventListener("click", () => {
      const v = b.dataset[k];
      if (f[k].has(v)) f[k].delete(v); else f[k].add(v);
      applicaFiltri();
    }));
  }
  $("#vicino")?.addEventListener("click", alternaVicino);
  $("#scorri")?.addEventListener("click", apriScorri);
  $("#immagine")?.addEventListener("click", immagineSalvate);
  $("#nuove")?.addEventListener("click", () => {
    if (!NOVITA.attivo) {
      attivaNovita(); aggiornaNovita();
      avviso("Fatto: dalla prossima visita trovi segnate le mostre aggiunte nel frattempo.");
      return;
    }
    f.nuove = !f.nuove;
    applicaFiltri();
  });
  document.querySelector('#app [data-azione="spegni-novita"]')?.addEventListener("click", () => {
    spegniNovita(); f.nuove = false; render(); avviso("Novità spente: il sito non ricorda più le tue visite.");
  });
  $("#solo-salvate")?.addEventListener("click", () => {
    f.salvate = !f.salvate;
    applicaFiltri();
    if (f.salvate) $("#app .filtri").scrollIntoView({ block: "start" });
  });
  document.querySelector("#app .filtri [data-gratis]")?.addEventListener("click", () => { f.gratis = !f.gratis; applicaFiltri(); });
  // Parole chiave: se ne possono accendere più d'una, e passa una mostra che ne ha almeno una.
  document.querySelectorAll("#app .kw button").forEach((b) => b.addEventListener("click", () => {
    const k = b.dataset.kw, accesa = !f.kw.has(k);
    if (accesa) f.kw.add(k); else f.kw.delete(k);
    applicaFiltri();
    if (accesa && !b.closest("#filtro-parole")) {
      avviso(`Filtro acceso: «${k}». Lo spegni da Filtri o ritoccando la parola.`);
    }
  }));
  $("#mostra-kw")?.addEventListener("click", () => {
    STATO.kwAperte = !STATO.kwAperte;
    $("#filtro-parole").classList.toggle("aperte", STATO.kwAperte);
    aggiornaMostraKw();
  });
  const pannello = $("#pannello-filtri");
  $("#apri-filtri").addEventListener("click", () => { pannello.showModal(); aggiornaMostraKw(); });
  pannello.addEventListener("click", (e) => { if (e.target === pannello) pannello.close(); });
  pannello.querySelectorAll('[data-azione="chiudi-filtri"]').forEach((b) => b.addEventListener("click", () => pannello.close()));
  pannello.querySelector('[data-azione="azzera-pannello"]').addEventListener("click", () => {
    Object.assign(f, { zona: new Set(), tipo: new Set(), gratis: false, kw: new Set() });
    applicaFiltri();
  });
  document.querySelector('#app [data-azione="azzera"]').addEventListener("click", () => {
    STATO.f = filtriVuoti(STATO.quandoPagina);
    render();
  });
}

/* ------------------------------------------------------------------ salva, calendario, condividi

   Sotto ogni mostra. «Salva» mette la stella: le salvate stanno solo su questo dispositivo
   (localStorage `ms_salvate`, gli slug; le mostre finite si tolgono da sole) e «★ Salvate» accanto
   a «Filtri» mostra solo loro. «Calendario» scarica un file .ics; «Condividi» usa la condivisione
   del telefono con il link alla pagina della mostra. Niente esce dal browser. */
const CHIAVE_SALVATE = "ms_salvate", CHIAVE_TOUR = "ms_tour";
const ICONA_CAL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>';
const ICONA_COND = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 3v13M7 8l5-5 5 5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/></svg>';
const SALVATE = (() => { try { return new Set(JSON.parse(localStorage.getItem(CHIAVE_SALVATE) || "[]")); } catch { return new Set(); } })();
function scriviSalvate() {
  try {
    if (SALVATE.size) localStorage.setItem(CHIAVE_SALVATE, JSON.stringify([...SALVATE]));
    else localStorage.removeItem(CHIAVE_SALVATE);
  } catch { /* navigazione privata: la stella vale finché la pagina è aperta */ }
}
function aggiornaSalvate() {
  const b = $("#solo-salvate");
  if (!b) return;
  const n = STATO.righe.filter((m) => SALVATE.has(m.s)).length;
  if (!n) STATO.f.salvate = false;
  b.hidden = !n;
  b.querySelector("b").textContent = n;
  b.classList.toggle("acceso", STATO.f.salvate);
  b.setAttribute("aria-pressed", STATO.f.salvate);
}

const icsData = (d) => d.toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
const icsTesto = (t) => String(t ?? "").replace(/[\\;,]/g, (c) => "\\" + c).replace(/\n/g, "\\n");
/* Una mostra nel calendario: un appuntamento di un giorno intero, dal primo giorno in cui la puoi vedere
   (oggi, se è già aperta) all'ultimo. Un promemoria vero, non tre mesi di barra piena: si segna
   l'ultimo giorno se chiude, se no il primo. */
function fileCalendario(m) {
  const oggi = oggiRoma();
  const url = `${location.origin}/mostra/${m.s}/`;
  const giorno = m.al && (!m.dal || m.dal <= oggi) ? m.al : (m.dal ?? oggi);
  const dopo = piuGiorni(giorno, 1);
  const testo = m.al && giorno === m.al ? `Ultimo giorno: ${m.t}` : m.dal && giorno === m.dal ? `Apre: ${m.t}` : m.t;
  const righe = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//milanomostre.it//IT", "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT", `UID:${m.s}@milanomostre.it`, `DTSTAMP:${icsData(new Date())}`,
    `DTSTART;VALUE=DATE:${giorno.replace(/-/g, "")}`, `DTEND;VALUE=DATE:${dopo.replace(/-/g, "")}`,
    `SUMMARY:${icsTesto(testo)}`, `LOCATION:${icsTesto([m.sede, m.ind, "Milano"].filter(Boolean).join(", "))}`,
    `DESCRIPTION:${icsTesto(`${m.t} — ${periodo(m)}\nSu Milano Mostre: ${url}`)}`, `URL:${url}`, "END:VEVENT", "END:VCALENDAR"];
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([righe.join("\r\n") + "\r\n"], { type: "text/calendar;charset=utf-8" }));
  a.download = `${m.s}.ics`;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function condividi(m, b) {
  const url = `${location.origin}/mostra/${m.s}/?ref=condividi`;
  const testo = `${m.t} — ${m.sede}, ${periodo(m)}`;
  if (navigator.share) { try { await navigator.share({ title: m.t, text: testo, url }); } catch { /* annullato */ } return; }
  try {
    await navigator.clipboard.writeText(`${testo}\n${url}`);
    const t = b.querySelector("span") ?? b;
    const prima = t.textContent;
    t.textContent = "Link copiato";
    setTimeout(() => { t.textContent = prima; }, 2000);
  } catch { /* niente: il link è nella barra degli indirizzi della pagina della mostra */ }
}
function segnaSalva(b, on) {
  b.setAttribute("aria-pressed", on);
  b.textContent = on ? "★ Salvata" : "☆ Salva";
}

document.addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-gesto]");
  if (!b) return;
  // La mostra: dalla riga della lista (home) o dalla scheda della pagina mostra.
  const li = b.closest("li[data-i]");
  const m = li && STATO ? STATO.righe[+li.dataset.i] : DATI_PAGINA;
  if (!m) return;
  if (b.dataset.gesto === "salva") {
    if (SALVATE.has(m.s)) SALVATE.delete(m.s); else SALVATE.add(m.s);
    scriviSalvate();
    segnaSalva(b, SALVATE.has(m.s));
    if (STATO) { if (STATO.f.salvate) applicaFiltri(); else aggiornaSalvate(); }
  } else if (b.dataset.gesto === "calendario") fileCalendario(m);
  else if (b.dataset.gesto === "condividi") condividi(m, b);
});

/* ------------------------------------------------------------------ vicino a me

   «Vicino a me» chiede la posizione al telefono e mette, dentro ogni sezione, prima le mostre più
   vicine, con la distanza in linea d'aria. La posizione resta nella pagina: non si salva e non si
   manda a nessuno (le coordinate dei luoghi arrivano da /dati/mappa.json, uguali per tutti). */
const ICONA_POS = '<svg class="icona-pos" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>';
function km(a, b) {
  const r = Math.PI / 180, dLa = (b[0] - a[0]) * r, dLo = (b[1] - a[1]) * r;
  const x = Math.sin(dLa / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLo / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(x));
}
function ordinaVicino() {
  const io = STATO.posizione;
  document.querySelectorAll("#app section.giorno ul.lista").forEach((ul) => {
    const righe = [...ul.querySelectorAll(":scope > li[data-i]")];
    righe.forEach((li) => {
      const l = STATO.luoghi?.[STATO.righe[+li.dataset.i].l];
      const d = l ? km(io, [l.la, l.ln]) : Infinity;
      li.dataset.km = d;
      let b = li.querySelector(".km");
      if (!b && l) { b = document.createElement("span"); b.className = "km"; li.querySelector(".dove")?.prepend(b); }
      if (b) b.textContent = d < 0.4 ? "qui vicino" : `${d < 10 ? d.toFixed(1).replace(".", ",") : Math.round(d)} km`;
    });
    righe.sort((a, b) => a.dataset.km - b.dataset.km || a.dataset.i - b.dataset.i).forEach((li) => ul.append(li));
  });
}
function ordineNormale() {
  document.querySelectorAll("#app section.giorno ul.lista").forEach((ul) => {
    const righe = [...ul.querySelectorAll(":scope > li[data-i]")];
    righe.forEach((li) => { li.querySelector(".km")?.remove(); delete li.dataset.km; });
    righe.sort((a, b) => a.dataset.i - b.dataset.i).forEach((li) => ul.append(li));
  });
}
async function alternaVicino() {
  const f = STATO.f, b = $("#vicino"), t = b.querySelector("span");
  if (f.vicino) { f.vicino = false; ordineNormale(); applicaFiltri(); return; }
  if (!navigator.geolocation) { t.textContent = "Posizione non disponibile"; return; }
  t.textContent = "Cerco dove sei…";
  try {
    const [pos, luoghi] = await Promise.all([
      new Promise((ok, no) => navigator.geolocation.getCurrentPosition(ok, no, { enableHighAccuracy: false, timeout: 12000, maximumAge: 600000 })),
      STATO.luoghi ?? fetch("/dati/mappa.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : {})),
    ]);
    STATO.luoghi = STATO.luoghi ?? luoghi;
    STATO.posizione = [pos.coords.latitude, pos.coords.longitude];
    f.vicino = true;
    t.textContent = "Vicino a me";
    applicaFiltri();
  } catch (err) {
    t.textContent = err?.code === 1 ? "Posizione negata" : "Posizione non trovata";
    setTimeout(() => { t.textContent = "Vicino a me"; }, 2500);
  }
}

/* ------------------------------------------------------------------ filtri

   I filtri non rifanno il render: nascondono (rifarlo rimanderebbe la pagina in cima a ogni
   tocco). Tutti i filtri si sommano (E), dentro uno stesso filtro le scelte si sommano (O):
   «Fotografia» + «Design» = foto o design; + «Brera» = in quella zona. */
function aggiornaMostraKw() {
  const r = $("#filtro-parole"), b = $("#mostra-kw");
  if (!r || !b) return;
  const n = r.querySelectorAll("button[data-kw]:not([hidden])").length;
  const aperte = !!STATO.kwAperte;
  b.textContent = aperte ? "Mostra meno" : `Mostra tutte (${n})`;
  b.setAttribute("aria-expanded", aperte);
  b.hidden = !aperte && r.scrollWidth <= r.clientWidth + 2 && r.scrollHeight <= r.clientHeight + 2;
}
function applicaFiltri() {
  const ancora = vistaAncorata();
  applicaFiltriDentro();
  rimettiAncora(ancora);
}
function applicaFiltriDentro() {
  const { f, oggi } = STATO;
  if (f.vicino && STATO.posizione) ordinaVicino();
  $("#vicino")?.classList.toggle("acceso", !!f.vicino);
  $("#vicino")?.setAttribute("aria-pressed", !!f.vicino);
  const q = norm(f.q).split(" ").filter(Boolean);
  const testoOk = (t) => q.every((p) => parolaOk(p, t));
  const kwOk = (d) => f.kw.size === 0 || (d.kw ?? "").split("|").some((k) => f.kw.has(k));
  // Con «Salvate» o «Novità» contano tutte le mostre ancora da vedere, non solo il «quando» scelto.
  const quando = f.salvate || f.nuove ? "tutte" : f.quando;
  let n = 0;
  const kwVisti = new Set(), perCat = new Map(), luoghi = new Set();
  document.querySelectorAll("#app section.giorno[data-sez]").forEach((sez) => {
    let ns = 0;
    sez.querySelectorAll("ul.lista > li[data-i]").forEach((li) => {
      const d = li.dataset, m = STATO.righe[+d.i];
      const resto = passaQuando(m, quando, oggi)
        && (f.zona.size === 0 || f.zona.has(d.zona)) && (f.tipo.size === 0 || f.tipo.has(d.tipo))
        && (!f.gratis || d.gratis) && testoOk(d.t);
      if (resto && kwOk(d)) perCat.set(d.cat, (perCat.get(d.cat) ?? 0) + 1);
      const base = resto && (f.cat.size === 0 || f.cat.has(d.cat));
      if (base && d.kw) d.kw.split("|").forEach((k) => kwVisti.add(k));
      const mostra = base && kwOk(d) && (!f.salvate || SALVATE.has(m.s)) && (!f.nuove || d.nuovo);
      li.hidden = !mostra;
      if (mostra) { ns += 1; luoghi.add(m.l); }
      li.classList.toggle("primo", mostra && ns === 1);
    });
    sez.hidden = ns === 0;
    n += ns;
  });

  f.kw = new Set([...f.kw].filter((k) => kwVisti.has(k)));
  document.querySelectorAll("#app .kw button").forEach((b) => {
    const on = f.kw.has(b.dataset.kw);
    b.classList.toggle("sel", on);
    b.setAttribute("aria-pressed", on);
  });
  document.querySelectorAll("#filtro-parole button[data-kw]").forEach((b) => { b.hidden = !kwVisti.has(b.dataset.kw) && !f.kw.has(b.dataset.kw); });
  aggiornaMostraKw();

  const accendi = (attr, on) => document.querySelectorAll(`#app .filtri [data-${attr}]`).forEach((b) => {
    const s = on(b.dataset[attr]);
    b.classList.toggle("sel", s);
    b.setAttribute("aria-pressed", s);
  });
  accendi("cat", (v) => f.cat.has(v));
  document.querySelectorAll("#filtro-cat .tessera[data-cat]").forEach((b) => {
    const c = perCat.get(b.dataset.cat) ?? 0;
    b.querySelector("em").textContent = c;
    b.classList.toggle("zero", c === 0 && !f.cat.has(b.dataset.cat));
  });
  accendi("zona", (v) => f.zona.has(v));
  accendi("tipo", (v) => f.tipo.has(v));
  accendi("gratis", () => f.gratis);

  const nAttivi = f.cat.size + f.zona.size + f.tipo.size + f.gratis + f.kw.size + f.salvate + !!f.nuove;
  aggiornaSalvate();
  aggiornaNovita();
  const im = $("#immagine");
  if (im) im.hidden = !f.salvate;
  $("#conteggio").innerHTML = `<b>${n}</b> ${n === 1 ? "mostra" : "mostre"} · <b>${luoghi.size}</b> ${luoghi.size === 1 ? "luogo" : "luoghi"}`;
  const nPannello = f.zona.size + f.tipo.size + f.gratis + f.kw.size;
  $("#n-filtri").hidden = !nPannello;
  $("#n-filtri").textContent = nPannello;
  document.querySelectorAll(".mappa-testa .n-filtri").forEach((b) => { b.hidden = !nPannello; b.textContent = nPannello; });
  document.querySelector(".mappa-testa .bott-filtri")?.classList.toggle("acceso", nPannello > 0);
  if (document.body.classList.contains("mappa-piena")) centraQuando();
  $("#apri-filtri").classList.toggle("acceso", nPannello > 0);
  $("#mostra-esito").textContent = n ? `Mostra ${n} ${n === 1 ? "risultato" : "risultati"}` : "Nessun risultato";
  $('#app [data-azione="azzera"]').hidden = !(nAttivi || f.q || f.quando !== STATO.quandoPagina);
  // Le file in cima (chiudono a breve, appena aperte) con ricerca o filtri accesi si nascondono: lì conta la lista.
  document.querySelectorAll("#app .adesso").forEach((x) => { x.hidden = !x.querySelector(".acarta") || !!(nAttivi || f.q); });

  const vuoto = $("#vuoto");
  vuoto.hidden = n > 0;
  if (!n) {
    vuoto.innerHTML = 'Nessuna mostra con questi filtri. <button type="button" class="link" data-azione="azzera2">Azzerali</button>.';
    vuoto.querySelector('[data-azione="azzera2"]').addEventListener("click", () => { STATO.f = filtriVuoti(STATO.quandoPagina); render(); });
  }
  scriviIndirizzo();
  aggiornaMappa();
}

function piede(dati) {
  return `<footer class="piede">
    <div class="occhiello"><span>Seguici</span></div>
    <div class="contatti"><a href="${esc(dati.instagram)}" rel="noopener">@milanomostre</a></div>
    <p class="minuto">Tocca una mostra per aprire la sua pagina, con il link alla fonte ufficiale. «Di norma gratis» vuol dire
      galleria privata, che di solito non fa pagare; <strong>n.d.</strong> che le fonti non pubblicano il prezzo. Date e orari
      possono cambiare: controlla sempre la fonte prima di andare.</p>
    <p class="minuto"><button type="button" class="link" data-azione="tour">Come funziona il sito</button> ·
      <a href="/guida/">La guida della settimana</a> · <a href="/archivio/">Archivio</a> · <a href="/privacy/">Privacy e cookie</a></p>
    <p class="minuto piede-link"><a href="/in-chiusura/">Ultimi giorni</a> · <a href="/in-arrivo/">In arrivo</a> · <a href="/gratis/">Gratis</a> ·
      <a href="/luoghi/">Luoghi e zone</a>${(dati.categorie_pagine ?? []).map((c) => ` · <a href="/categoria/${esc(c.chiave)}/">${esc(c.etichetta)}</a>`).join("")}</p>
    <p class="minuto aspetto">Aspetto: <button type="button" class="link" data-aspetto="g" aria-pressed="false">Testo più grande</button> ·
      <button type="button" class="link" data-aspetto="c" aria-pressed="false">Alto contrasto</button>${
      NOVITA.attivo ? ' · <button type="button" class="link" data-azione="spegni-novita">Spegni le novità</button>' : ""}</p>
    ${bloccoInstalla()}
  </footer>`;
}

/* ------------------------------------------------------------------ app installabile */

let PROPOSTA = null;
const INSTALLATO = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const IPHONE = /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;
function bloccoInstalla() {
  if (INSTALLATO()) return "";
  return `<p class="minuto installa">
      <button type="button" class="link" data-azione="installa" ${PROPOSTA ? "" : "hidden"}>Installa l'app sul telefono</button>
      ${IPHONE ? `<span class="installa-iphone">Su iPhone: tocca <b>Condividi</b> e poi <b>Aggiungi alla schermata Home</b>, e lo apri come un'app.</span>` : ""}
    </p>`;
}
function collegaInstalla() {
  document.querySelectorAll('[data-azione="installa"]').forEach((b) => {
    b.hidden = !PROPOSTA;
    b.onclick = async () => {
      if (!PROPOSTA) return;
      PROPOSTA.prompt();
      await PROPOSTA.userChoice.catch(() => null);
      PROPOSTA = null;
      collegaInstalla();
    };
  });
}
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); PROPOSTA = e; collegaInstalla(); });
window.addEventListener("appinstalled", () => { PROPOSTA = null; collegaInstalla(); });
if ("serviceWorker" in navigator && location.protocol === "https:") {
  window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
}

/* ------------------------------------------------------------------ le due file in cima

   Come «Adesso e tra poco» di eventibergamo: una fila da sfogliare di lato con le mostre che
   chiudono entro tre giorni (il punto acceso = oggi è l'ultimo giorno), e una con quelle appena
   inaugurate o che aprono entro una settimana. Con ricerca o filtri accesi si nascondono. */
function carte(voci, detto) {
  return voci.map((m) => {
    const st = detto(m);
    return `<a class="acarta${st.live ? " live" : ""}" href="/mostra/${esc(m.s)}/">
      <small>${st.live ? '<span class="punto-live" aria-hidden="true"></span>' : ""}${esc(st.testo)}</small>
      <b><i>${esc(STATO.cat[m.c]?.icona ?? "✨")}</i> ${esc(m.t)}</b>
      <span>${esc(m.sede)}</span></a>`;
  }).join("");
}
function bloccoChiudono() {
  const { oggi, f } = STATO;
  if (!["ora", "tutte", "weekend"].includes(f.quando)) return "";
  const lim = piuGiorni(oggi, 3);
  const voci = STATO.dati.mostre.filter((m) => apertaIl(m, oggi) && m.al && m.al <= lim)
    .sort((a, b) => a.al.localeCompare(b.al) || a.t.localeCompare(b.t, "it")).slice(0, 16);
  if (!voci.length) return "";
  return `<section class="adesso" id="adesso" aria-labelledby="adesso-t"><h2 id="adesso-t">Chiudono a breve</h2>
    <div class="ascorri">${carte(voci, (m) => {
      const n = traGiorni(oggi, m.al);
      return { live: n === 0, testo: n === 0 ? "ultimo giorno, oggi" : n === 1 ? "chiude domani" : `chiude ${nomeGiorno(m.al)}` };
    })}</div></section>`;
}
function bloccoAperte() {
  const { oggi, f } = STATO;
  if (!["ora", "tutte", "arrivo"].includes(f.quando)) return "";
  const da = piuGiorni(oggi, -10), a = piuGiorni(oggi, 7);
  const voci = STATO.dati.mostre.filter((m) => m.dal && m.dal >= da && m.dal <= a && (!m.al || m.al >= oggi))
    .sort((x, y) => Math.abs(traGiorni(oggi, x.dal)) - Math.abs(traGiorni(oggi, y.dal)) || x.t.localeCompare(y.t, "it")).slice(0, 16);
  if (voci.length < 3) return "";
  return `<section class="adesso aperte" id="aperte" aria-labelledby="aperte-t"><h2 id="aperte-t">Appena aperte e in arrivo</h2>
    <div class="ascorri">${carte(voci, (m) => {
      const n = traGiorni(oggi, m.dal);
      return { live: false, testo: n > 0 ? (n === 1 ? "apre domani" : `apre ${nomeGiorno(m.dal)} ${breve(m.dal)}`) : n === 0 ? "apre oggi" : `aperta dal ${breve(m.dal)}` };
    })}</div></section>`;
}

/* ------------------------------------------------------------------ novità

   Le mostre comparse sul sito dopo la tua ultima visita (campo `v`, il giorno in cui la raccolta
   l'ha vista la prima volta). Si accende solo se lo chiedi tu (bottone «Novità»): allora il
   browser ricorda il giorno della visita (`ms_visita`, e `ms_ultima` nella sessione). */
const NOVITA = (() => {
  try {
    const sess = sessionStorage.getItem("ms_ultima");
    const prima = localStorage.getItem("ms_visita");
    if (prima === null) return { attivo: false, ultima: "" };
    if (sess !== null) return { attivo: true, ultima: sess };
    sessionStorage.setItem("ms_ultima", prima);
    localStorage.setItem("ms_visita", oggiRoma());
    return { attivo: true, ultima: prima };
  } catch { return { attivo: false, ultima: "" }; }
})();
const eNuova = (m) => NOVITA.attivo && NOVITA.ultima && m.v && m.v > NOVITA.ultima;
function attivaNovita() {
  try {
    const t = oggiRoma();
    localStorage.setItem("ms_visita", t);
    sessionStorage.setItem("ms_ultima", t);
    Object.assign(NOVITA, { attivo: true, ultima: t });
  } catch { /* navigazione privata */ }
}
function spegniNovita() {
  try { localStorage.removeItem("ms_visita"); sessionStorage.removeItem("ms_ultima"); } catch { /* niente */ }
  Object.assign(NOVITA, { attivo: false, ultima: "" });
}
function aggiornaNovita() {
  const b = $("#nuove");
  if (!b) return;
  const n = document.querySelectorAll("#app li[data-nuovo]").length;
  if (!NOVITA.attivo) {
    b.hidden = false;
    b.innerHTML = "✦ Novità";
    b.title = "Segna le mostre aggiunte dopo la tua visita di oggi";
    return;
  }
  if (!n) STATO.f.nuove = false;
  b.hidden = !n;
  b.innerHTML = `✦ Nuove <b>${n}</b>`;
  b.title = "Le mostre aggiunte dalla tua ultima visita";
  b.classList.toggle("acceso", !!STATO.f.nuove);
  b.setAttribute("aria-pressed", !!STATO.f.nuove);
}
function avviso(testo) {
  let t = $(".avviso-volante");
  if (!t) { t = document.createElement("div"); t.className = "avviso-volante"; t.setAttribute("role", "status"); document.body.append(t); }
  t.textContent = testo;
  t.classList.add("su");
  clearTimeout(avviso.t);
  avviso.t = setTimeout(() => t.classList.remove("su"), 3800);
}

/* Ricerca che perdona: sinonimi, e una lettera sbagliata (due nelle parole lunghe) passa lo stesso. */
const SINONIMI = {
  foto: ["fotograf"], fotografie: ["fotograf"], quadri: ["pittura", "dipint", "pittor"], dipinti: ["pittura", "dipint"],
  pittura: ["pittura", "dipint", "pittor"], sculture: ["scultur"], statue: ["scultur", "statu"],
  gratis: ["gratis", "libero"], gratuite: ["gratis", "libero"], gratuita: ["gratis", "libero"], libero: ["gratis", "libero"],
  bambini: ["bambin", "famigli", "laborator", "pinocchio"], famiglie: ["bambin", "famigli", "laborator"],
  antica: ["antica", "maestri antichi", "rinasciment", "archeolog"], antico: ["antica", "maestri antichi", "rinasciment", "archeolog"],
  archeologia: ["archeolog", "etrusch", "antiquity"], moderna: ["moderna", "novecento"], contemporanea: ["contemporanea", "installazion"],
  architettura: ["architett"], arredamento: ["design", "arredo"], moda: ["moda", "abiti", "costum"], vestiti: ["moda", "abiti", "costum"],
  video: ["video", "film", "cinema"], film: ["cinema", "video"], musica: ["musica", "suono"], donne: ["donne", "femminil"],
  natale: ["natale", "presep", "nativit"], presepe: ["presep", "nativit"], presepi: ["presep", "nativit"],
  scienza: ["scienz", "ambiente", "natura"], natura: ["natura", "ambiente", "wildlife"], giappone: ["giappon"],
  museo: ["museo", "musei"], galleria: ["galleri"], gallerie: ["galleri"],
};
function lev(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prec = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const r = [i];
    let minimo = i;
    for (let j = 1; j <= b.length; j++) {
      r[j] = Math.min(prec[j] + 1, r[j - 1] + 1, prec[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      minimo = Math.min(minimo, r[j]);
    }
    if (minimo > max) return max + 1;
    prec = r;
  }
  return prec[b.length];
}
const PAROLE_T = new Map();
function parolaOk(p, t) {
  if (t.includes(p)) return true;
  const alt = SINONIMI[p] ?? (p.length >= 5 ? SINONIMI[Object.keys(SINONIMI).find((k) => lev(k, p, 1) <= 1)] : null);
  if (alt && alt.some((a) => t.includes(a))) return true;
  if (p.length < 4) return false;
  const tol = p.length >= 8 ? 2 : 1;
  let parole = PAROLE_T.get(t);
  if (!parole) { parole = t.split(/[^a-z0-9]+/).filter((w) => w.length >= 3); PAROLE_T.set(t, parole); }
  return parole.some((w) => lev(w, p, tol) <= tol || (w.length > p.length && lev(w.slice(0, p.length), p, tol) <= tol));
}

/* Scorri: una scheda alla volta. A destra (o ★) salvi, a sinistra (o ✕) passi. */
function apriScorri() {
  const voci = [...document.querySelectorAll("#app section.giorno:not([hidden]) ul.lista > li[data-i]:not([hidden])")].map((li) => STATO.righe[+li.dataset.i]);
  if (!voci.length) return avviso("Nessuna mostra da scorrere con questi filtri.");
  const dlg = document.createElement("dialog");
  dlg.className = "scorri-dlg";
  dlg.setAttribute("aria-label", "Scorri le mostre");
  document.body.append(dlg);
  let i = 0, salvate = 0;
  const lento = !matchMedia("(prefers-reduced-motion: reduce)").matches;
  function carta() {
    if (i >= voci.length) {
      dlg.innerHTML = `<div class="sc-fine"><h2>Finito</h2><p>${salvate ? `Hai salvato ${salvate} ${salvate === 1 ? "mostra" : "mostre"}.` : "Non hai salvato niente, stavolta."}</p>
        <div class="azioni">${SALVATE.size ? '<button type="button" class="bott pieno" data-sc="salvate">Vedi le salvate</button>' : ""}
        <button type="button" class="bott" data-sc="chiudi">Chiudi</button></div></div>`;
      return;
    }
    const m = voci[i], p = badgePrezzo(m), st = stato(m, STATO.oggi);
    dlg.innerHTML = `<div class="sc-testa"><span>${i + 1} / ${voci.length}</span><button type="button" class="chiudi-pannello" data-sc="chiudi" aria-label="Chiudi">×</button></div>
      <article class="sc-carta" tabindex="-1">
        <div class="sc-icona" aria-hidden="true">${esc(STATO.cat[m.c]?.icona ?? "✨")}</div>
        <div class="sc-testo"><small>${esc(periodo(m))}${st ? " · " + esc(st.testo) : ""}</small><h2>${esc(m.t)}</h2>
          <p>${esc(m.sede)} ${zonaHtml(m)}</p><p class="${p.cls}">${esc(p.testo)}</p>
          ${m.kw?.length ? `<p class="kw">${m.kw.map((k) => `<span>${esc(k)}</span>`).join("")}</p>` : ""}
          <a class="link" href="/mostra/${esc(m.s)}/">Apri la pagina</a></div>
      </article>
      <div class="sc-azioni"><button type="button" class="bott sc-no" data-sc="no">✕ Passa</button>
        <button type="button" class="bott pieno sc-si" data-sc="si">${SALVATE.has(m.s) ? "★ Già salvata" : "★ Salva"}</button></div>
      <p class="sc-aiuto">Trascina a destra per salvare, a sinistra per passare (o usa le frecce).</p>`;
    trascina(dlg.querySelector(".sc-carta"));
  }
  function via(salva) {
    const el = dlg.querySelector(".sc-carta");
    if (salva && i < voci.length && !SALVATE.has(voci[i].s)) { SALVATE.add(voci[i].s); salvate += 1; scriviSalvate(); }
    i += 1;
    if (el && lento) {
      el.style.transition = "transform .22s ease-in, opacity .22s";
      el.style.transform = `translateX(${salva ? 120 : -120}%) rotate(${salva ? 12 : -12}deg)`;
      el.style.opacity = "0";
      setTimeout(carta, 200);
    } else carta();
  }
  function trascina(el) {
    if (!el) return;
    let x0 = null, dx = 0;
    el.addEventListener("pointerdown", (ev) => { if (ev.target.closest("a")) return; x0 = ev.clientX; dx = 0; el.setPointerCapture(ev.pointerId); el.style.transition = "none"; });
    el.addEventListener("pointermove", (ev) => {
      if (x0 == null) return;
      dx = ev.clientX - x0;
      el.style.transform = `translateX(${dx}px) rotate(${dx / 25}deg)`;
      el.dataset.verso = dx > 40 ? "si" : dx < -40 ? "no" : "";
    });
    const fine = () => {
      if (x0 == null) return;
      x0 = null;
      if (Math.abs(dx) > 90) return via(dx > 0);
      el.style.transition = "transform .18s"; el.style.transform = ""; el.dataset.verso = "";
    };
    el.addEventListener("pointerup", fine);
    el.addEventListener("pointercancel", fine);
  }
  dlg.addEventListener("click", (ev) => {
    const a = ev.target.closest("[data-sc]")?.dataset.sc;
    if (a === "si") via(true);
    else if (a === "no") via(false);
    else if (a === "chiudi") dlg.close();
    else if (a === "salvate") { dlg.close(); STATO.f.salvate = true; applicaFiltri(); $("#app .filtri").scrollIntoView({ block: "start" }); }
  });
  dlg.addEventListener("keydown", (ev) => { if (ev.key === "ArrowRight") via(true); else if (ev.key === "ArrowLeft") via(false); });
  dlg.addEventListener("close", () => {
    dlg.remove();
    document.querySelectorAll("#app li[data-k]").forEach((li) => {
      const b = li.querySelector('[data-gesto="salva"]');
      if (b) segnaSalva(b, SALVATE.has(li.dataset.k));
    });
    applicaFiltri();
  });
  carta();
  dlg.showModal();
}

/* L'immagine delle salvate, 1080×1920 da mettere nelle storie: disegnata qui, nel telefono. */
async function immagineSalvate() {
  const voci = STATO.righe.filter((m) => SALVATE.has(m.s)).sort((a, b) => (a.al ?? "9999").localeCompare(b.al ?? "9999"));
  if (!voci.length) return avviso("Salva prima qualche mostra con la stella.");
  await Promise.all(["400 80px 'MM Display'", "700 40px 'Noto Sans'", "400 30px 'Noto Sans'"].map((f) => document.fonts.load(f).catch(() => null)));
  const W = 1080, H = 1920, c = document.createElement("canvas");
  c.width = W; c.height = H;
  const x = c.getContext("2d");
  const BLU = "#2B3FD6", HOT = "#D9480F", FG = "#161514", MUT = "#6B655B", BG = "#F3EFE7";
  x.fillStyle = BG; x.fillRect(0, 0, W, H);
  x.fillStyle = BLU; x.beginPath(); x.arc(96, 150, 18, 0, 7); x.fill();
  x.fillStyle = FG; x.font = "700 36px 'Noto Sans', sans-serif"; x.textBaseline = "middle"; x.fillText("MILANO MOSTRE", 132, 152);
  x.textBaseline = "alphabetic";
  x.font = "150px 'MM Display', Georgia, serif"; x.fillStyle = FG; x.fillText("Le mie", 80, 400);
  x.font = "italic 150px 'MM Display', Georgia, serif"; x.fillStyle = BLU; x.fillText("mostre", 80, 560);
  const capo = (testo, max, font) => {
    x.font = font;
    const parole = String(testo).split(" "), out = [];
    let r = "";
    for (const p of parole) { const t = r ? r + " " + p : p; if (x.measureText(t).width > max && r) { out.push(r); r = p; } else r = t; }
    out.push(r);
    if (out.length > 2) { out.length = 2; out[1] = out[1].replace(/\s*\S*$/, "") + "…"; }
    return out;
  };
  let y = 690;
  const righe = voci.slice(0, 7);
  for (const m of righe) {
    x.fillStyle = HOT; x.font = "700 30px 'Noto Sans', sans-serif";
    x.fillText(periodo(m).toUpperCase(), 80, y);
    y += 52;
    x.fillStyle = FG;
    for (const l of capo(m.t, W - 160, "700 44px 'Noto Sans', sans-serif")) { x.fillText(l, 80, y); y += 52; }
    x.fillStyle = MUT; x.font = "400 30px 'Noto Sans', sans-serif";
    x.fillText(capo(m.sede, W - 160, "400 30px 'Noto Sans', sans-serif")[0], 80, y);
    y += 70;
    if (y > H - 300) break;
  }
  if (voci.length > righe.length) { x.fillStyle = MUT; x.font = "400 30px 'Noto Sans', sans-serif"; x.fillText(`+ altre ${voci.length - righe.length}`, 80, y); }
  x.fillStyle = BLU; x.fillRect(80, H - 230, W - 160, 4);
  x.fillStyle = FG; x.font = "92px 'MM Display', Georgia, serif"; x.fillText("milanomostre.it", 80, H - 110);
  const blob = await new Promise((ok) => c.toBlob(ok, "image/png"));
  const file = new File([blob], "le-mie-mostre-milanomostre.png", { type: "image/png" });
  const url = URL.createObjectURL(blob);
  const puo = navigator.canShare?.({ files: [file] });
  const dlg = document.createElement("dialog");
  dlg.className = "pannello immagine-dlg";
  dlg.innerHTML = `<div class="pannello-testa"><h2>La tua immagine</h2><button type="button" class="chiudi-pannello" aria-label="Chiudi">×</button></div>
    <div class="pannello-corpo"><img src="${url}" alt="Anteprima dell'immagine con le tue mostre salvate">
    <p class="minuto">Fatta qui, sul tuo telefono: non passa da noi. Mettila nelle storie e tagga @milanomostre.</p></div>
    <div class="pannello-piede">${puo ? '<button type="button" class="bott pieno" data-im="condividi">Condividi</button>' : ""}
    <a class="bott${puo ? "" : " pieno"}" href="${url}" download="le-mie-mostre-milanomostre.png">Scarica</a></div>`;
  document.body.append(dlg);
  dlg.querySelector(".chiudi-pannello").addEventListener("click", () => dlg.close());
  dlg.addEventListener("click", (ev) => { if (ev.target === dlg) dlg.close(); });
  dlg.querySelector('[data-im="condividi"]')?.addEventListener("click", async () => {
    try { await navigator.share({ files: [file], title: "Le mie mostre", text: "milanomostre.it" }); } catch { /* annullato */ }
  });
  dlg.addEventListener("close", () => { dlg.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000); });
  dlg.showModal();
}

/* ------------------------------------------------------------------ mappa

   MapLibre + /mappa/milano.pmtiles, tutto servito dal sito. Un punto per luogo, con l'emoji della
   categoria che prevale; i luoghi vicini da lontano si raggruppano in un cerchio col totale.
   Toccato un punto, la scheda sta ferma in fondo alla mappa con le mostre di quel luogo,
   «Portami lì» (Google Maps, o Apple Mappe sugli iPhone) e il link alla pagina del luogo. */
let CARICAMENTO_MAPPA = null, ML = null;
const RIQUADRO = [[9.04, 45.38], [9.29, 45.55]];     // lo stesso di milano.pmtiles
const VISTA = [[9.12, 45.435], [9.25, 45.505]];       // il centro di Milano, dove stanno quasi tutte le mostre

function bloccoMappa() {
  const f = STATO.f;
  const quando = QUANDO.map(([k, t]) => `<button type="button" class="pill${f.quando === k ? " sel" : ""}"
      data-quando="${k}" aria-pressed="${f.quando === k}">${t}</button>`).join("");
  return `<div class="mappa-blocco" id="mappa-blocco" hidden>
      <div class="mappa-testa">
        <button type="button" class="mappa-chiudi" data-azione="chiudi-mappa" aria-label="Chiudi la mappa">×</button>
        <div class="mappa-quando" role="group" aria-label="Quando">${quando}</div>
        <button type="button" class="bott-filtri" data-azione="filtri-mappa" aria-controls="pannello-filtri">
          <span class="icona-filtri" aria-hidden="true"></span><span class="vh">Filtri</span><b class="n-filtri" hidden></b></button>
      </div>
      <div class="mappa-cornice">
        <div class="mappa" id="mappa"></div>
        <div class="mappa-scheda" id="mappa-scheda" hidden></div>
      </div>
      <p class="mappa-nota">Un punto per luogo, con l'icona della categoria. Mappa © OpenStreetMap, dati Protomaps.</p>
    </div>`;
}
function segnaVista() {
  document.querySelectorAll("#app [data-vista]").forEach((b) => {
    const on = b.dataset.vista === (STATO.mappaAperta ? "mappa" : "lista");
    b.classList.toggle("sel", on);
    b.setAttribute("aria-pressed", on);
  });
}
function caricaScript(src) {
  return new Promise((ok, ko) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => ko(new Error(src)); document.head.append(s); });
}
function caricaMappa() {
  if (!CARICAMENTO_MAPPA) {
    if (!document.querySelector(`link[href="${MAPPA}maplibre-gl.css"]`)) {
      document.head.insertAdjacentHTML("beforeend", `<link rel="stylesheet" href="${MAPPA}maplibre-gl.css">`);
    }
    CARICAMENTO_MAPPA = Promise.all([
      import(MAPPA + "maplibre-gl.mjs"), caricaScript(MAPPA + "pmtiles.js"), caricaScript(MAPPA + "basemaps.js"),
      STATO.luoghi ? Promise.resolve(STATO.luoghi)
        : fetch("/dati/mappa.json", { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error("mappa.json"); return r.json(); }),
    ]).then(([ml, , , luoghi]) => { ml.addProtocol("pmtiles", new window.pmtiles.Protocol().tile); ML = ml; STATO.luoghi = luoghi; return ml; });
    CARICAMENTO_MAPPA.catch(() => { CARICAMENTO_MAPPA = null; });
  }
  return CARICAMENTO_MAPPA;
}
const colore = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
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
/* Le mostre a vista, per luogo: i punti seguono i filtri. */
function perLuogo() {
  const per = new Map();
  document.querySelectorAll("#app section.giorno:not([hidden]) li[data-i]:not([hidden])").forEach((li) => {
    const m = STATO.righe[+li.dataset.i];
    if (!per.has(m.l)) per.set(m.l, []);
    per.get(m.l).push(m);
  });
  return per;
}
function geoPunti() {
  const features = [];
  for (const [slug, ms] of perLuogo()) {
    const l = STATO.luoghi?.[slug];
    if (!l) continue;
    const n = {};
    ms.forEach((m) => { n[m.c] = (n[m.c] ?? 0) + 1; });
    const cat = Object.entries(n).sort((a, b) => b[1] - a[1])[0][0];
    features.push({ type: "Feature", geometry: { type: "Point", coordinates: [l.ln, l.la] },
      properties: { slug, n: ms.length, cat: STATO.cat[cat] ? cat : "altro" } });
  }
  return { type: "FeatureCollection", features };
}
/* Le icone dei punti: l'emoji della categoria in un disco, disegnata su un canvas
   (MapLibre non sa scrivere emoji a colori nei suoi testi). */
function iconeMappa(m) {
  const blu = colore("--acc") || "#2B3FD6", fondo = colore("--carta2") || "#FFFFFF";
  const R = 2, lato = 40 * R;
  Object.entries(STATO.cat).forEach(([k, c]) => {
    const id = "cat-" + k;
    if (m.hasImage(id)) return;
    const cv = document.createElement("canvas");
    cv.width = cv.height = lato;
    const x = cv.getContext("2d");
    const centro = lato / 2, raggio = lato / 2 - 4 * R;
    x.beginPath(); x.arc(centro, centro, raggio, 0, Math.PI * 2);
    x.fillStyle = fondo; x.shadowColor = "rgba(0,0,0,.3)"; x.shadowBlur = 6 * R; x.fill(); x.shadowBlur = 0;
    x.lineWidth = 2.5 * R; x.strokeStyle = blu; x.stroke();
    x.font = `${19 * R}px "Noto Color Emoji","Apple Color Emoji","Segoe UI Emoji",sans-serif`;
    x.textAlign = "center"; x.textBaseline = "middle";
    x.fillText(c.icona, centro, centro + 1.5 * R);
    m.addImage(id, x.getImageData(0, 0, lato, lato), { pixelRatio: R });
  });
}
function aggiornaMappa() {
  const m = STATO?.mappa;
  if (!m || !STATO.mappaAperta || !m.getSource("mostre")) return;
  m.getSource("mostre").setData(geoPunti());
  chiudiScheda();
}
const IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
function linkMappe(dest) {
  return IOS ? `https://maps.apple.com/?daddr=${encodeURIComponent(dest)}&dirflg=d`
             : `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(dest)}`;
}
function schedaPunto(slug) {
  const l = STATO.luoghi[slug], ms = perLuogo().get(slug) ?? [];
  const righe = ms.map((m) => {
    const p = badgePrezzo(m);
    return `<li><a class="voce" href="/mostra/${esc(m.s)}/">
        <span class="quando">${esc(m.al ? "al " + breve(m.al) : m.dal ? "dal " + breve(m.dal) : "")}</span>
        <span class="cosa">${esc(m.t)}</span>
        <span class="${p.cls}">${esc(p.testo)}</span></a></li>`;
  }).join("");
  return `<div class="scheda-mappa">
      <button type="button" class="chiudi-scheda" data-azione="chiudi-scheda" aria-label="Chiudi">×</button>
      <p class="dove-mappa"><b>${esc(l.n)}</b></p><ul>${righe}</ul>
      <p class="azioni-mappa"><a class="bott portami" href="${esc(linkMappe(`${l.la},${l.ln}`))}" target="_blank" rel="noopener nofollow">Portami lì ↗</a>
        <a class="link" href="/luogo/${esc(slug)}/">Il luogo →</a></p></div>`;
}
function apriScheda(f) {
  const m = STATO.mappa, box = $("#mappa-scheda");
  if (!m || !box) return;
  STATO.puntoSel = f.properties.slug;
  m.setFilter("punti-sel", ["all", ["!", ["has", "point_count"]], ["==", ["get", "slug"], STATO.puntoSel]]);
  box.innerHTML = schedaPunto(f.properties.slug);
  box.hidden = false;
  box.scrollTop = 0;
  m.easeTo({ center: f.geometry.coordinates, offset: [0, -Math.round(box.offsetHeight / 2)], duration: 350 });
}
function chiudiScheda() {
  if (!STATO) return;
  STATO.puntoSel = null;
  const box = $("#mappa-scheda");
  if (box) { box.hidden = true; box.innerHTML = ""; }
  if (STATO.mappa?.getLayer("punti-sel")) STATO.mappa.setFilter("punti-sel", ["all", ["!", ["has", "point_count"]], ["==", ["get", "slug"], ""]]);
}
const TELEFONO = () => matchMedia("(max-width: 700px)").matches;
function centraQuando() {
  const sel = document.querySelector(".mappa-quando .sel");
  if (sel) sel.parentElement.scrollLeft = sel.offsetLeft - (sel.parentElement.clientWidth - sel.offsetWidth) / 2;
}
function schermoIntero(on) {
  document.body.classList.toggle("mappa-piena", on);
  if (on && !(history.state && history.state.mappa)) history.pushState({ mappa: 1 }, "", location.href);
}
window.addEventListener("popstate", () => {
  if (document.body.classList.contains("mappa-piena") && !(history.state && history.state.mappa)) { chiudiMappa(true); scriviIndirizzo(); }
});
function inquadra(m, durata = 0) {
  const fs = geoPunti().features;
  if (!fs.length) return;
  const xs = fs.map((f) => f.geometry.coordinates[0]), ys = fs.map((f) => f.geometry.coordinates[1]);
  const sw = [Math.max(Math.min(...xs), VISTA[0][0]), Math.max(Math.min(...ys), VISTA[0][1])];
  const ne = [Math.min(Math.max(...xs), VISTA[1][0]), Math.min(Math.max(...ys), VISTA[1][1])];
  m.fitBounds([sw, ne], { padding: 40, maxZoom: 15, duration: durata });
}
async function apriMappa() {
  const box = $("#mappa");
  if (!box) return;
  STATO.mappaAperta = true;
  $("#mappa-blocco").hidden = false;
  if (TELEFONO()) { schermoIntero(true); centraQuando(); }
  segnaVista();
  if (STATO.mappa) {
    STATO.mappa.resize();
    aggiornaMappa();
    if (STATO.reinquadra && STATO.mappa.getSource("mostre")) { STATO.reinquadra = false; inquadra(STATO.mappa, 400); }
    return;
  }
  box.replaceChildren();
  box.insertAdjacentHTML("beforeend", '<div class="mappa-carica"><div class="mappa-carica-dentro"><p class="mappa-carica-testo">Carico la mappa…</p><div class="mappa-barra"><i style="transform:scaleX(.4)"></i></div></div></div>');
  let ml;
  try { ml = await caricaMappa(); } catch {
    box.querySelector(".mappa-carica-testo").textContent = "La mappa non si è caricata: forse manca la connessione.";
    box.querySelector(".mappa-carica-dentro").insertAdjacentHTML("beforeend", '<p class="mappa-carica-azione"><button type="button" class="bott">Riprova</button></p>');
    box.querySelector(".mappa-carica-azione button").addEventListener("click", () => apriMappa());
    return;
  }
  if (!STATO.mappaAperta || STATO.mappa) return;
  const m = new ml.Map({
    container: box, style: stileMappa(), bounds: VISTA, fitBoundsOptions: { padding: 24 },
    maxBounds: RIQUADRO, minZoom: 10.5, maxZoom: 17, attributionControl: { compact: true },
    cooperativeGestures: !TELEFONO(),
    locale: {
      "CooperativeGesturesHandler.WindowsHelpText": "Usa Ctrl + rotella per lo zoom",
      "CooperativeGesturesHandler.MacHelpText": "Usa ⌘ + rotella per lo zoom",
      "CooperativeGesturesHandler.MobileHelpText": "Usa due dita per muovere la mappa",
      "NavigationControl.ZoomIn": "Avvicina", "NavigationControl.ZoomOut": "Allontana",
    },
  });
  STATO.mappa = m;
  STATO.reinquadra = false;
  m.addControl(new ml.NavigationControl({ showCompass: false }), "top-right");
  const ro = new ResizeObserver(() => { if (STATO.mappa === m && box.offsetWidth && box.offsetHeight) m.resize(); });
  ro.observe(box);
  m.on("remove", () => ro.disconnect());
  m.once("load", () => {
    box.querySelector(".mappa-carica")?.remove();
    const acc = colore("--acc") || "#2B3FD6", fondo = colore("--carta2") || "#FFFFFF", su = colore("--on-acc") || "#FFFFFF";
    iconeMappa(m);
    m.addSource("mostre", { type: "geojson", data: geoPunti(), cluster: true, clusterRadius: 34, clusterMaxZoom: 13,
      clusterProperties: { tot: ["+", ["get", "n"]] } });
    const singolo = ["!", ["has", "point_count"]];
    m.addLayer({ id: "gruppi", type: "circle", source: "mostre", filter: ["has", "point_count"],
      paint: { "circle-color": acc, "circle-radius": ["step", ["get", "tot"], 17, 10, 21, 30, 26, 80, 31],
               "circle-stroke-width": 4, "circle-stroke-color": fondo, "circle-stroke-opacity": 0.9 } });
    m.addLayer({ id: "gruppi-num", type: "symbol", source: "mostre", filter: ["has", "point_count"],
      layout: { "text-field": ["to-string", ["get", "tot"]], "text-font": ["Noto Sans Medium"], "text-size": 14, "text-allow-overlap": true },
      paint: { "text-color": su } });
    m.addLayer({ id: "punti-sel", type: "circle", source: "mostre", filter: ["all", singolo, ["==", ["get", "slug"], ""]],
      paint: { "circle-radius": 25, "circle-color": colore("--hot") || "#D9480F", "circle-opacity": 0.85, "circle-stroke-width": 3, "circle-stroke-color": acc } });
    m.addLayer({ id: "punti", type: "symbol", source: "mostre", filter: singolo,
      layout: { "icon-image": ["concat", "cat-", ["get", "cat"]], "icon-allow-overlap": true,
                "icon-size": ["step", ["get", "n"], 1, 2, 1.1, 5, 1.2], "symbol-sort-key": ["-", 0, ["get", "n"]] } });
    m.addLayer({ id: "punti-conta", type: "circle", source: "mostre", filter: ["all", singolo, [">", ["get", "n"], 1]],
      paint: { "circle-radius": 9, "circle-color": acc, "circle-translate": [13, -13], "circle-stroke-width": 2, "circle-stroke-color": fondo } });
    m.addLayer({ id: "punti-numeri", type: "symbol", source: "mostre", filter: ["all", singolo, [">", ["get", "n"], 1]],
      layout: { "text-field": ["to-string", ["get", "n"]], "text-font": ["Noto Sans Medium"], "text-size": 11, "text-allow-overlap": true },
      paint: { "text-color": su, "text-translate": [13, -13] } });
  });
  m.on("click", async (ev) => {
    const g = m.queryRenderedFeatures(ev.point, { layers: ["gruppi"] })[0];
    if (g) {
      chiudiScheda();
      const z = await m.getSource("mostre").getClusterExpansionZoom(g.properties.cluster_id);
      m.easeTo({ center: g.geometry.coordinates, zoom: Math.min(z + 0.3, 16), duration: 450 });
      return;
    }
    const f = m.queryRenderedFeatures(ev.point, { layers: ["punti"] })[0];
    if (f) apriScheda(f); else chiudiScheda();
  });
  $("#mappa-scheda").addEventListener("click", (e) => { if (e.target.closest('[data-azione="chiudi-scheda"]')) chiudiScheda(); });
  for (const l of ["punti", "gruppi"]) {
    m.on("mouseenter", l, () => { m.getCanvas().style.cursor = "pointer"; });
    m.on("mouseleave", l, () => { m.getCanvas().style.cursor = ""; });
  }
}
function chiudiMappa(daIndietro = false) {
  const piena = document.body.classList.contains("mappa-piena");
  STATO.mappaAperta = false;
  const blocco = $("#mappa-blocco");
  if (blocco) blocco.hidden = true;
  document.body.classList.remove("mappa-piena");
  if (piena && !daIndietro && history.state && history.state.mappa) history.back();
  segnaVista();
}

/* ------------------------------------------------------------------ tour

   Chi entra per la prima volta vede un giro guidato. Si salta in qualsiasi momento (bottone, Esc o
   tocco fuori) e si rivede da «Come funziona il sito» nel piede. Che sia già stato visto lo ricorda
   `ms_tour` (localStorage), scritto solo alla chiusura.

   !! TOUR va tenuto allineato al sito: ogni modifica a una funzione della pagina aggiorna anche i
   passi qui sotto, nella stessa modifica. `facoltativo` = quel pezzo può legittimamente mancare. */
const TOUR = [
  { titolo: "Benvenuto su Milano Mostre",
    testo: "Tutte le mostre di Milano in una pagina sola: musei, fondazioni, gallerie private e spazi indipendenti, ognuna con la sua fonte. Ti mostriamo come usarla: trenta secondi." },
  { cerca: [".testata .speciali"], facoltativo: true,
    titolo: "Le pagine pronte",
    testo: "Sotto il titolo: le mostre negli ultimi giorni, quelle in arrivo, quelle gratis, i luoghi divisi per zona e la guida della settimana che pubblichiamo ogni domenica su Instagram." },
  { cerca: ["#adesso", "#aperte"], facoltativo: true,
    titolo: "Chiudono a breve, appena aperte",
    testo: "In cima, le mostre che chiudono nei prossimi tre giorni (il punto acceso vuol dire che oggi è l'ultimo giorno) e quelle appena inaugurate o che aprono entro una settimana. Scorri di lato. Con ricerca o filtri accesi si nascondono." },
  { cerca: [".barra"],
    titolo: "Cerca e scegli quando",
    testo: "Scrivi un artista, un titolo, un luogo o una zona: la ricerca perdona una lettera sbagliata, e «foto» trova anche «fotografia». Sotto, quando: aperte ora, nel weekend, negli ultimi giorni, in arrivo, tutte, o un giorno preciso (le mostre aperte quel giorno). La barra ti segue mentre scorri." },
  { cerca: ["#filtro-cat"],
    titolo: "Categorie",
    testo: "Tocca una o più categorie: arte contemporanea, fotografia, design… La fila scorre di lato: trascinala o usa le frecce. Il numero dice quante mostre ci sono con gli altri filtri che hai scelto. Ritocca per spegnerle." },
  { cerca: ["#apri-filtri"],
    titolo: "Altri filtri e parole chiave",
    testo: "«Filtri» apre il pannello con la zona di Milano e il tipo di luogo (musei, fondazioni, gallerie, spazi: anche più d'uno), «Gratis o di norma gratis» e «Com'è la mostra»: le parole chiave, come personale, fotografia d'autore, installazione, design. Puoi accenderne più d'una: basta che la mostra ne abbia una. Le trovi anche su ogni scheda: toccane una per filtrare." },
  { cerca: [".vista"],
    titolo: "Lista o mappa",
    testo: "«Mappa» mostra dove sono le mostre a vista e segue i filtri. Ogni luogo è un punto con l'icona della sua categoria; da lontano i luoghi vicini si raggruppano in un cerchio col numero: toccalo per avvicinarti. Tocca un punto: in fondo compaiono le sue mostre, «Portami lì» (apre l'app di mappe del telefono) e la pagina del luogo. Sul telefono la mappa si apre a tutto schermo: «×» o il tasto indietro la chiudono." },
  { cerca: [".giorno li[data-i]"], facoltativo: true,
    titolo: "Come si legge una mostra",
    testo: "A sinistra fino a quando è aperta (o da quando, se deve ancora aprire); sopra il titolo, in colore, se chiude a breve. Poi il luogo e la zona, le date, le parole chiave e l'ingresso: «gratis» se lo dice la fonte, «di norma gratis» per le gallerie private, «n.d.» se il prezzo non è pubblicato. Tocca la mostra per aprire la sua pagina, con il bottone «Vai alla fonte»." },
  { cerca: [".giorno li[data-i] .gesti"], facoltativo: true,
    titolo: "Salva, calendario, condividi",
    testo: "«Salva» mette la stella: «★ Salvate», accanto a «Filtri», mostra solo quelle; restano su questo dispositivo, senza account. «Calendario» mette nel calendario del telefono l'ultimo giorno della mostra (o il primo, se deve aprire). «Condividi» manda il link alla sua pagina. Con «★ Salvate» acceso compare «Crea l'immagine»: una storia 9:16 con le tue mostre. «Vicino a me» mette prima le mostre più vicine a dove sei." },
  { cerca: ["#scorri"],
    titolo: "Scorri e novità",
    testo: "«↔ Scorri» ti mostra le mostre una alla volta, con i filtri che hai acceso: trascina a destra (o ★) per salvarla, a sinistra (o ✕) per passare. «✦ Novità», se lo accendi, dalla volta dopo segna con «nuova» le mostre aggiunte dall'ultima visita." },
  { cerca: [".invito", ".apri-profilo"],
    titolo: "Il tuo profilo",
    testo: "Scegli i filtri che vuoi trovare già accesi quando torni: quando, categorie, zona, tipo di luogo, ingresso (le parole chiave no). Resta su questo dispositivo, senza account." },
  { titolo: "Tutto qui",
    testo: "Puoi rivedere questo giro quando vuoi da «Come funziona il sito», in fondo alla pagina. Lì trovi anche «Testo più grande» e «Alto contrasto», l'archivio delle mostre concluse, cosa facciamo (e non facciamo) con i tuoi dati e come mettere il sito sulla schermata Home come un'app." },
];

function tourVisto() { try { return localStorage.getItem(CHIAVE_TOUR) === "1"; } catch { return true; } }
function segnaTourVisto() { try { localStorage.setItem(CHIAVE_TOUR, "1"); } catch { /* niente */ } }
function bersaglio(passo) {
  for (const sel of passo.cerca ?? []) {
    const el = [...document.querySelectorAll(`#app ${sel}`)].find((x) => x.getClientRects().length);
    if (el) return el;
  }
  return null;
}
function avviaTour() {
  if (!STATO) { location.href = "/?giro=1"; return; }
  if (document.querySelector(".tour-velo")) return;
  if (STATO.mappaAperta) chiudiMappa();
  const passi = TOUR.filter((p) => !p.cerca || bersaglio(p));
  let i = 0;
  const velo = document.createElement("div"); velo.className = "tour-velo";
  const luce = document.createElement("div"); luce.className = "tour-luce";
  const box = document.createElement("div"); box.className = "tour-box";
  box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-labelledby", "tour-titolo");
  document.body.append(velo, luce, box);
  const prima = document.activeElement;
  function centra(el) {
    const r = el.getBoundingClientRect();
    scrollTo({ top: Math.max(0, scrollY + r.top - Math.max(16, (innerHeight - r.height) / 2 - 80)), behavior: "instant" });
  }
  function posiziona() {
    const el = bersaglio(passi[i]);
    const bw = Math.min(380, innerWidth - 32);
    box.style.width = `${bw}px`;
    if (!el) {
      luce.style.cssText = `top:${innerHeight / 2}px;left:${innerWidth / 2}px;width:0;height:0;border-width:0`;
      box.style.left = `${(innerWidth - bw) / 2}px`;
      box.style.top = `${Math.max(16, (innerHeight - box.offsetHeight) / 2)}px`;
      return;
    }
    const r = el.getBoundingClientRect(), m = 8;
    luce.style.cssText = `top:${r.top - m}px;left:${r.left - m}px;width:${r.width + 2 * m}px;height:${r.height + 2 * m}px`;
    const bh = box.offsetHeight, sotto = innerHeight - r.bottom - m - 14;
    const top = sotto >= bh ? r.bottom + m + 14 : r.top - m - 14 >= bh ? r.top - m - 14 - bh : innerHeight - bh - 16;
    box.style.top = `${Math.max(16, top)}px`;
    box.style.left = `${Math.min(Math.max(16, r.left), innerWidth - bw - 16)}px`;
  }
  function mostra() {
    const p = passi[i], ultimo = i === passi.length - 1;
    box.innerHTML = `
      <div class="tour-conta">${i + 1} / ${passi.length}</div>
      <h2 id="tour-titolo">${esc(p.titolo)}</h2>
      <p>${esc(p.testo)}</p>
      <div class="azioni">
        ${ultimo ? "" : '<button type="button" class="link" data-tour="salta">Salta il tour</button>'}
        <span class="spinta"></span>
        ${i > 0 ? '<button type="button" class="bott" data-tour="indietro">Indietro</button>' : ""}
        <button type="button" class="bott pieno" data-tour="avanti">${ultimo ? "Fine" : i === 0 ? "Inizia" : "Avanti"}</button>
      </div>`;
    const el = bersaglio(p);
    if (el) centra(el);
    posiziona();
    box.querySelector('[data-tour="avanti"]').focus();
  }
  function chiudi() {
    segnaTourVisto();
    velo.remove(); luce.remove(); box.remove();
    removeEventListener("resize", posiziona);
    removeEventListener("keydown", tasti);
    scrollTo({ top: 0, behavior: "instant" });
    prima?.focus?.();
  }
  function tasti(e) { if (e.key === "Escape") chiudi(); else if (e.key === "ArrowRight") vai(1); else if (e.key === "ArrowLeft") vai(-1); }
  function vai(d) { if (i + d >= passi.length) return chiudi(); i = Math.max(0, i + d); mostra(); }
  box.addEventListener("click", (e) => {
    const a = e.target.closest("[data-tour]")?.dataset.tour;
    if (a === "salta") chiudi(); else if (a === "avanti") vai(1); else if (a === "indietro") vai(-1);
  });
  velo.addEventListener("click", chiudi);
  addEventListener("resize", posiziona);
  addEventListener("keydown", tasti);
  mostra();
}

/* ------------------------------------------------------------------ tornare alla lista

   Dalla pagina di una mostra «indietro» deve ridare la lista com'era: uscendo, filtri e punto di
   lettura si scrivono nella voce di cronologia (history.state, sta nel browser) e al ritorno si
   rimettono. La posizione di «Vicino a me» non si scrive mai. */
function fotografa() {
  if (!STATO || !$("#cerca")) return;
  const f = STATO.f;
  const li = [...document.querySelectorAll("#app section.giorno li[data-k]")].find((x) => x.getClientRects().length && x.getBoundingClientRect().bottom > 80);
  const ms = { f: { ...f, cat: [...f.cat], zona: [...f.zona], tipo: [...f.tipo], kw: [...f.kw] }, y: scrollY,
    ancora: li ? { k: li.dataset.k, top: li.getBoundingClientRect().top } : null, kwAperte: !!STATO.kwAperte, mappa: !!STATO.mappaAperta };
  history.scrollRestoration = "manual";
  history.replaceState({ ...(history.state ?? {}), ms }, "");
}
document.addEventListener("click", (ev) => { const a = ev.target.closest?.("a[href]"); if (a && !a.target) fotografa(); }, true);
window.addEventListener("pagehide", fotografa);
function daRimettere() {
  const tipo = performance.getEntriesByType("navigation")[0]?.type;
  return tipo === "back_forward" || tipo === "reload" ? history.state?.ms ?? null : null;
}
function rimettiFiltri(ms) {
  STATO.f = { ...filtriVuoti(STATO.quandoPagina), ...ms.f, vicino: false,
              cat: new Set(ms.f.cat), zona: new Set(ms.f.zona), tipo: new Set(ms.f.tipo), kw: new Set(ms.f.kw) };
  if (/^\d{4}-/.test(STATO.f.quando) && STATO.f.quando < STATO.oggi) STATO.f.quando = STATO.quandoPagina;
  STATO.kwAperte = ms.kwAperte;
  STATO.mappaAperta = ms.mappa && !TELEFONO();
}
function rimettiPosizione(ms) {
  const vai = () => {
    const li = ms.ancora && [...document.querySelectorAll("#app section.giorno li[data-k]")].find((x) => x.dataset.k === ms.ancora.k && x.getClientRects().length);
    scrollTo({ top: li ? scrollY + li.getBoundingClientRect().top - ms.ancora.top : ms.y, behavior: "instant" });
  };
  vai();
  document.fonts.ready.then(vai);
}

/* ------------------------------------------------------------------ le altre pagine

   La pagina di una mostra porta i suoi dati in <script id="dati-mostra">: Salva, Calendario e
   Condividi lavorano su quelli. Il bollo "ultimo giorno / conclusa" lo decide la data di oggi. */
let DATI_PAGINA = null;
function paginaSingola() {
  try { DATI_PAGINA = JSON.parse($("#dati-mostra")?.textContent || "null"); } catch { DATI_PAGINA = null; }
  const oggi = oggiRoma();
  if (DATI_PAGINA) {
    document.querySelectorAll("[data-gesto]").forEach((b) => { b.hidden = false; });
    const b = $('[data-gesto="salva"]');
    if (b) segnaSalva(b, SALVATE.has(DATI_PAGINA.s));
    const st = stato(DATI_PAGINA, oggi);
    const a = $("#avviso-data");
    if (a && st && ["urgente", "presto", "finita", "arriva"].includes(st.cls)) {
      a.textContent = st.cls === "finita" ? "Questa mostra è conclusa." : `${st.testo[0].toUpperCase()}${st.testo.slice(1)}.`;
      a.hidden = false;
    }
  }
  // Nelle liste statiche: le mostre già finite (se il sito non si è rigenerato) si nascondono.
  document.querySelectorAll("ul.lista li[data-al]").forEach((li) => { if (li.dataset.al && li.dataset.al < oggi) li.hidden = true; });
  if (IOS) document.querySelectorAll("a.portami[data-dest]").forEach((a) => { a.href = linkMappe(a.dataset.dest); });
  $("#b-cancella")?.addEventListener("click", () => {
    try { ["ms_salvate", "ms_tour", "ms_visita", "ms_aspetto"].forEach((k) => localStorage.removeItem(k)); sessionStorage.clear(); } catch { /* niente */ }
    document.cookie = `${COOKIE}=; Max-Age=0; Path=/; SameSite=Lax`;
    SALVATE.clear();
    document.documentElement.classList.remove("testo-grande", "contrasto");
    $("#esito-cancella").textContent = "Fatto: non c'è più niente salvato su questo dispositivo.";
  });
  document.querySelector('[data-azione="tour"]')?.addEventListener("click", avviaTour);
}

/* ------------------------------------------------------------------ avvio */

if ($("#app")?.dataset.quando) {
  fetch("/dati/corrente.json", { cache: "no-cache" })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
    .then((dati) => {
      const oggi = oggiRoma();
      const quandoPagina = $("#app").dataset.quando || "ora";
      for (const s of [...SALVATE]) { const m = dati.mostre.find((x) => x.s === s); if (!m || (m.al && m.al < oggi)) SALVATE.delete(s); }
      scriviSalvate();
      STATO = { dati, oggi, quandoPagina, f: filtriVuoti(quandoPagina), profilo: leggiProfilo(),
                cat: Object.fromEntries(dati.categorie.map((c) => [c.chiave, c])), righe: [], mappa: null, mappaAperta: false };
      const daIndirizzo = leggiIndirizzo(STATO.f);
      if (!daIndirizzo && profiloAttivo()) applicaProfilo(STATO.f, profiloAttivo());
      const prima = daRimettere();
      if (prima) rimettiFiltri(prima);
      render();
      if (prima) rimettiPosizione(prima);
      const giro = new URLSearchParams(location.search).get("giro") === "1";
      if (giro || (!prima && !tourVisto() && !navigator.webdriver)) document.fonts.ready.then(() => requestAnimationFrame(avviaTour));
    })
    // Se il JSON non arriva non si cancella niente: in pagina c'è già quello che ha scritto genera.py.
    .catch(() => {})
    .finally(() => $("#app")?.classList.add("disegnato"));
} else {
  paginaSingola();
}

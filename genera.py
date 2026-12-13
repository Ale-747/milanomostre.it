#!/usr/bin/env python3
"""Il sito di milanomostre.it: pagine statiche dal database delle mostre.

    python3 sito/genera.py              # riscrive tutte le pagine
    python3 sito/genera.py --senza-og   # salta le anteprime 1200×630 (più veloce)

Legge ../dati/archivio.json (la memoria, non si pota mai), ../dati/mostre.json (le aperte da oggi),
../fonti/luoghi.json e ../guide/*.json. Scrive in sito/: index.html, mostra/<slug>/, luogo/<slug>/,
categoria/, zona/, gratis/, in-chiusura/, in-arrivo/, luoghi/, guida/, archivio/, privacy/, 404.html,
sitemap.xml, robots.txt, dati/, site.webmanifest, sw.js e le anteprime in media/og/.

Le pagine HTML sono generate: si cambia questo file, mai l'HTML. Nessuna pagina di mostra si cancella
mai (i link già condivisi non finiscono in un 404: una mostra finita dice «conclusa»).
Il confronto con la data di oggi lo fa il browser (app.js): se una settimana non si rigenera,
il sito non mostra mostre finite come se fossero aperte.
"""
from __future__ import annotations

import datetime as dt
import hashlib
import html
import urllib.parse
import json
import re
import shutil
import sys
from pathlib import Path

SITO = Path(__file__).resolve().parent
BASE = SITO.parent
DOMINIO = "https://milanomostre.it"
CFG = json.loads((SITO / "config.json").read_text())
OGGI = dt.date.today()
ADESSO = OGGI.isoformat()
GIORNI_VISTA = 35          # una mostra non rivista da più di 5 settimane esce dalle liste (resta la pagina)
MIN_AGGREGATO = 3          # una pagina categoria/zona solo se ha almeno tante mostre

MESI = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre",
        "ottobre", "novembre", "dicembre"]
MESI_BREVI = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"]
CATEGORIE = {
    "contemporanea": "Arte contemporanea", "moderna": "Arte moderna", "antica": "Arte antica",
    "fotografia": "Fotografia", "design": "Design e architettura", "moda": "Moda",
    "storia": "Storia e scienza", "altro": "Altre mostre",
}
# Un'emoji per categoria (Noto): sulle card, sui filtri, sulla pagina e sui punti della mappa
ICONE = {"contemporanea": "🎨", "moderna": "🖼️", "antica": "🏺", "fotografia": "📷", "design": "🪑",
         "moda": "👗", "storia": "🏛️", "altro": "✨"}
TESSERE = {"contemporanea": "Contemporanea", "moderna": "Moderna", "antica": "Antica", "design": "Design", "storia": "Storia e scienza"}
TIPI = {"museo": "Museo", "fondazione": "Fondazione o ente", "galleria": "Galleria", "spazio": "Spazio"}
TIPI_PLURALE = {"museo": "Musei e luoghi istituzionali", "fondazione": "Fondazioni ed enti", "galleria": "Gallerie", "spazio": "Altri spazi"}


def esc(s) -> str:
    return html.escape(str(s if s is not None else ""), quote=True)


def data(s):
    return dt.date.fromisoformat(s) if s else None


def lungo(d: dt.date, anno=True) -> str:
    return f"{d.day} {MESI[d.month - 1]}" + (f" {d.year}" if anno else "")


def breve(d: dt.date, anno=False) -> str:
    return f"{d.day} {MESI_BREVI[d.month - 1]}" + (f" {d.year}" if anno else "")


def periodo(m: dict, corto=False) -> str:
    dal, al = data(m.get("dal")), data(m.get("al"))
    f = breve if corto else lungo
    if dal and al:
        if dal.year == al.year:
            return f"dal {f(dal, False)} al {f(al, True)}" if not corto else f"{breve(dal)} – {breve(al, True)}"
        return f"dal {f(dal, True)} al {f(al, True)}" if not corto else f"{breve(dal, True)} – {breve(al, True)}"
    if al:
        return f"fino al {f(al, True)}"
    if dal:
        return f"dal {f(dal, True)}"
    return ""


def slug_ascii(s: str) -> str:
    import unicodedata
    s = unicodedata.normalize("NFKD", (s or "").lower())
    s = "".join(c for c in s if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")


# ───────────────────────── dati ─────────────────────────

arch = json.loads((BASE / "dati" / "archivio.json").read_text())["mostre"]
LUOGHI = json.loads((BASE / "fonti" / "luoghi.json").read_text())
FILE_FIRMATI = {}


def firma(nome: str) -> str:
    h = hashlib.sha1((SITO / nome).read_bytes()).hexdigest()[:10]
    FILE_FIRMATI[nome] = h
    return f"/{nome}?v={h}"


def ingresso(m: dict) -> tuple[str, str]:
    """(tipo, testo): gratis | pagamento | di_norma_gratis | nd. Mai un prezzo stimato."""
    if m.get("gratis") is True:
        return "gratis", "Ingresso libero"
    if m.get("prezzo"):
        return "pagamento", m["prezzo"]
    tipo = LUOGHI.get(m["luogo"], {}).get("tipo")
    if tipo == "galleria" and m.get("gratis") is not False:      # solo le gallerie: musei e spazi no
        return "di_norma_gratis", "Di norma a ingresso libero (galleria)"
    return "nd", "Prezzo e orari sulla fonte"


for m in arch:
    l = LUOGHI.get(m["luogo"], {})
    m["_l"] = l
    m["_ing"], m["_ing_testo"] = ingresso(m)
    m["_cat"] = m.get("categoria") if m.get("categoria") in CATEGORIE else "altro"
    m["_attiva"] = ((not m.get("al") or m["al"] >= ADESSO)
                    and m.get("visto_il", "0") >= (OGGI - dt.timedelta(days=GIORNI_VISTA)).isoformat())
    m["_conclusa"] = bool(m.get("al") and m["al"] < ADESSO)

ATTIVE = sorted([m for m in arch if m["_attiva"]], key=lambda m: (m.get("al") or "9999", m["titolo"].lower()))
CONCLUSE = sorted([m for m in arch if m["_conclusa"]], key=lambda m: m["al"], reverse=True)
IN_CORSO = [m for m in ATTIVE if not m.get("dal") or m["dal"] <= ADESSO]
LUOGHI_ATTIVI = {m["luogo"] for m in ATTIVE}
IN_ARRIVO = sorted([m for m in ATTIVE if m.get("dal") and m["dal"] > ADESSO], key=lambda m: m["dal"])
IN_CHIUSURA = [m for m in IN_CORSO if m.get("al") and m["al"] <= (OGGI + dt.timedelta(days=7)).isoformat()]
GRATIS = [m for m in IN_CORSO if m["_ing"] in ("gratis", "di_norma_gratis")]
GRATIS_SICURE = [m for m in IN_CORSO if m["_ing"] == "gratis"]
PAGINE: list[tuple[str, str]] = []      # (url, priorità) per la sitemap


def luogo_di(m):
    return m["_l"]


def zone_attive():
    z = {}
    for m in ATTIVE:
        l = m["_l"]
        z.setdefault(l.get("zona", "altre-zone"), {"nome": l.get("zona_nome", "Altre zone"), "m": []})["m"].append(m)
    return z


# ───────────────────────── pezzi di pagina ─────────────────────────

NAV = [("/", "Mostre"), ("/in-chiusura/", "In chiusura"), ("/gratis/", "Gratis"), ("/luoghi/", "Luoghi"),
       ("/guida/", "La guida")]
IG = CFG["instagram"]


def goatcounter() -> str:
    gc = (CFG.get("goatcounter") or "").strip()
    if not gc:
        return ""
    return f'<script data-goatcounter="https://{esc(gc)}.goatcounter.com/count" async src="{firma("conta.js")}"></script>'


def testa(titolo: str, descr: str, path: str, *, og: str | None = None, ld: list | None = None,
          noindex=False, tipo_og="website", extra_head="") -> str:
    url = DOMINIO + path
    og_url = f"{DOMINIO}{og}" if og else f"{DOMINIO}/media/og/home.png"
    ld_html = "".join(f'<script type="application/ld+json">{json.dumps(x, ensure_ascii=False)}</script>' for x in (ld or []))
    return f"""<!DOCTYPE html>
<html lang="it">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{esc(titolo)}</title>
<meta name="description" content="{esc(descr)}">
<link rel="canonical" href="{esc(url)}">
{'<meta name="robots" content="noindex">' if noindex else ''}
<meta property="og:type" content="{tipo_og}">
<meta property="og:site_name" content="Milano Mostre">
<meta property="og:locale" content="it_IT">
<meta property="og:title" content="{esc(titolo)}">
<meta property="og:description" content="{esc(descr)}">
<meta property="og:url" content="{esc(url)}">
<meta property="og:image" content="{esc(og_url)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#F3EFE7">
<meta name="color-scheme" content="light">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/favicon-96.png" sizes="96x96" type="image/png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<link rel="preload" href="/font/noto-serif-display-400.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="{firma('stile.css')}">
{extra_head}{ld_html}
{goatcounter()}
</head>
"""


def cima(attivo: str = "") -> str:
    voci = "".join(f'<a href="{u}"{" aria-current=\"page\"" if u == attivo else ""}>{esc(t)}</a>' for u, t in NAV)
    return f"""<body>
<a class="salta" href="#contenuto">Vai al contenuto</a>
<header class="testata"><div class="largo">
  <a class="logo serif" href="/" aria-label="Milano Mostre, pagina iniziale">Milano <b>Mostre</b></a>
  <nav class="menu" aria-label="Principale">{voci}</nav>
</div></header>
<main id="contenuto">
"""


def piede() -> str:
    return f"""</main>
<footer class="piede"><div class="largo">
  <div class="piede-griglia">
    <div><strong class="serif">Milano Mostre</strong>
      <p>Tutte le mostre di Milano in un posto solo: musei, fondazioni, gallerie e spazi indipendenti. Ogni mostra rimanda alla pagina ufficiale da cui arriva.</p></div>
    <div><strong>Esplora</strong>
      <a href="/">Tutte le mostre</a><a href="/in-chiusura/">Ultimi giorni</a><a href="/in-arrivo/">Prossime aperture</a>
      <a href="/gratis/">Ingresso libero</a><a href="/luoghi/">Luoghi e zone</a><a href="/archivio/">Archivio</a></div>
    <div><strong>Seguici</strong>
      <a href="{esc(IG)}" rel="noopener">Instagram @milanomostre</a><a href="/guida/">La guida della settimana</a>
      <a href="/privacy/">Privacy e cookie</a><button type="button" class="link-piede" data-tour>Come si usa</button></div>
  </div>
  <p class="piccolo">Date, orari e prezzi possono cambiare: controlla sempre la fonte ufficiale prima di andare.</p>
</div></footer>
<script src="{firma('app.js')}" defer></script>
</body>
</html>
"""


def badge(m: dict) -> str:
    return f'<span class="badge" data-badge></span>'


def etichetta_ingresso(m: dict) -> str:
    if m["_ing"] == "gratis":
        return '<span class="ing gratis">Gratis</span>'
    if m["_ing"] == "di_norma_gratis":
        return '<span class="ing norma" title="Le gallerie private sono di norma a ingresso libero; controlla la fonte">Di norma gratis</span>'
    if m["_ing"] == "pagamento":
        return f'<span class="ing">{esc(m["prezzo"])}</span>'
    return ""


def portami(nome: str, l: dict, indirizzo=None) -> str:
    """«Portami lì»: apre l'app di mappe del telefono (Google Maps; app.js lo gira su Apple Mappe sugli iPhone).
    Niente mappa di terzi nella pagina: parte solo se lo tocchi."""
    if l.get("lat") is not None:
        meta = f'{l["lat"]},{l["lng"]}'
    else:
        meta = ", ".join(x for x in (nome, indirizzo or l.get("indirizzo"), "Milano") if x)
    return (f'<a class="bott portami" href="https://www.google.com/maps/dir/?api=1&amp;destination={esc(urllib.parse.quote(meta))}" '
            f'data-dest="{esc(meta)}" data-nome="{esc(nome)}" rel="noopener nofollow" target="_blank">Portami lì ↗</a>')


def card(m: dict, *, con_luogo=True) -> str:
    l = m["_l"]
    t = f'{m["titolo"]} {m["sede"]} {l.get("zona_nome", "")} {CATEGORIE[m["_cat"]]} {m.get("descrizione", "")}'
    return f"""<article class="m" data-slug="{esc(m['slug'])}" data-dal="{esc(m.get('dal') or '')}" data-al="{esc(m.get('al') or '')}" data-cat="{m['_cat']}" data-zona="{esc(l.get('zona', 'altre-zone'))}" data-tipo="{esc(l.get('tipo', 'galleria'))}" data-ing="{m['_ing']}" data-luogo="{esc(m['luogo'])}" data-titolo="{esc(m['titolo'])}" data-sede="{esc(m['sede'])}" data-indirizzo="{esc(m.get('indirizzo') or l.get('indirizzo') or '')}" data-t="{esc(slug_ascii(t).replace('-', ' '))}">
  <div class="m-riga"><span class="badge" data-badge></span>{etichetta_ingresso(m)}</div>
  <h3 class="serif"><span class="m-ico" aria-hidden="true">{ICONE[m['_cat']]}</span><a href="/mostra/{esc(m['slug'])}/">{esc(m['titolo'])}</a></h3>
  {f'<p class="m-sede">{esc(m["sede"])}<span class="m-zona">{esc(l.get("zona_nome", ""))}</span></p>' if con_luogo else ''}
  <p class="m-date">{esc(periodo(m, corto=True))}</p>
  <div class="m-az" role="group" aria-label="Azioni"><button type="button" class="salva-g" data-salva="{esc(m['slug'])}" aria-pressed="false">☆ Salva</button><button type="button" data-az="cal">Calendario</button><button type="button" data-az="cond">Condividi</button></div>
</article>"""


def lista(ms: list, *, vuota="Nessuna mostra al momento.", con_luogo=True) -> str:
    if not ms:
        return f'<p class="vuoto">{esc(vuota)}</p>'
    return '<div class="elenco" id="elenco">' + "".join(card(m, con_luogo=con_luogo) for m in ms) + "</div>"


def scrivi(path: str, contenuto: str, priorita="0.5", sitemap=True):
    """path: '/mostra/x/' → sito/mostra/x/index.html"""
    dest = SITO / path.strip("/") / "index.html" if path != "/404.html" else SITO / "404.html"
    if path == "/":
        dest = SITO / "index.html"
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(contenuto)
    if sitemap:
        PAGINE.append((path, priorita))


# ───────────────────────── JSON-LD ─────────────────────────

def ld_mostra(m: dict) -> dict | None:
    if not m.get("dal"):
        return None          # Google vuole startDate
    l = m["_l"]
    luogo = {"@type": "Place", "name": m["sede"],
             "address": {"@type": "PostalAddress", "streetAddress": m.get("indirizzo") or l.get("indirizzo") or "",
                         "addressLocality": "Milano", "addressCountry": "IT"}}
    if l.get("lat") is not None:
        luogo["geo"] = {"@type": "GeoCoordinates", "latitude": l["lat"], "longitude": l["lng"]}
    d = {"@context": "https://schema.org", "@type": "ExhibitionEvent", "name": m["titolo"],
         "startDate": m["dal"], "location": luogo, "url": f"{DOMINIO}/mostra/{m['slug']}/",
         "eventAttendanceMode": "https://schema.org/OfflineEventAttendanceMode",
         "eventStatus": "https://schema.org/EventScheduled"}
    if m.get("al"):
        d["endDate"] = m["al"]
    if m.get("descrizione"):
        d["description"] = m["descrizione"]
    if m["_ing"] == "gratis":
        d["isAccessibleForFree"] = True
        d["offers"] = {"@type": "Offer", "price": "0", "priceCurrency": "EUR", "url": m.get("fonte") or f"{DOMINIO}/mostra/{m['slug']}/",
                       "availability": "https://schema.org/InStock"}
    return d


def ld_lista(ms: list) -> dict:
    return {"@context": "https://schema.org", "@type": "ItemList",
            "itemListElement": [{"@type": "ListItem", "position": i, "url": f"{DOMINIO}/mostra/{m['slug']}/"}
                                for i, m in enumerate(ms[:100], 1)]}


def ld_brodo(voci: list[tuple[str, str]]) -> dict:
    return {"@context": "https://schema.org", "@type": "BreadcrumbList",
            "itemListElement": [{"@type": "ListItem", "position": i, "name": n, "item": DOMINIO + u}
                                for i, (n, u) in enumerate(voci, 1)]}


# ───────────────────────── pagine ─────────────────────────

def barra_filtri() -> str:
    tess = "".join(f'<button type="button" class="tessera" data-cat="{k}" aria-pressed="false"><i aria-hidden="true">{ICONE[k]}</i>'
                   f'<b>{esc(TESSERE.get(k, v))}</b><span data-n-cat="{k}">{sum(1 for m in ATTIVE if m["_cat"] == k)}</span></button>'
                   for k, v in CATEGORIE.items() if k != "altro" and any(m["_cat"] == k for m in ATTIVE))
    zone = "".join(f'<option value="{k}">{esc(v["nome"])} ({len(v["m"])})</option>'
                   for k, v in sorted(zone_attive().items(), key=lambda kv: (kv[0] == "altre-zone", -len(kv[1]["m"]))))
    tipi = "".join(f'<option value="{k}">{esc(v)}</option>' for k, v in TIPI_PLURALE.items())
    ico = lambda d: f'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">{d}</svg>'
    return f"""<section class="barra" id="barra" aria-label="Filtri">
  <div class="largo">
    <div class="riga-cerca">
      <label class="cerca"><span class="sr">Cerca una mostra, un artista o un luogo</span>
        <input type="search" id="cerca" placeholder="Cerca mostre, artisti, luoghi…" autocomplete="off" enterkeyhint="search"></label>
      <div class="vista" role="group" aria-label="Vista">
        <button type="button" data-vista="lista" aria-pressed="true">Lista</button>
        <button type="button" data-vista="mappa" aria-pressed="false">Mappa</button>
      </div>
    </div>
    <div class="riga-quando" role="group" aria-label="Quando">
      <button type="button" class="chip q" data-quando="ora" aria-pressed="true">Aperte ora</button>
      <button type="button" class="chip q" data-quando="chiusura" aria-pressed="false">In chiusura</button>
      <button type="button" class="chip q" data-quando="arrivo" aria-pressed="false">In arrivo</button>
      <button type="button" class="chip q" data-quando="tutte" aria-pressed="false">Tutte</button>
    </div>
    <div class="tessere" role="group" aria-label="Categoria">{tess}</div>
    <div class="riga-az" role="group" aria-label="Altri filtri">
      <button type="button" class="pill" id="b-filtri" aria-expanded="false" aria-controls="pannello">{ico('<path d="M4 6h16M7 12h10M10 18h4"/>')} Filtri <span id="n-filtri"></span></button>
      <button type="button" class="pill" id="b-vicino" aria-pressed="false">{ico('<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>')} Vicino a me</button>
      <button type="button" class="pill" data-nov aria-pressed="false">✦ Novità</button>
      <button type="button" class="pill" data-gratis aria-pressed="false">Ingresso libero</button>
      <button type="button" class="pill" data-solo-salvati aria-pressed="false">★ Salvate <span id="n-salvate"></span></button>
    </div>
    <div class="pannello" id="pannello" hidden>
      <div class="filtri-griglia">
        <label>Zona<select id="f-zona"><option value="">Tutte le zone</option>{zone}</select></label>
        <label>Tipo di luogo<select id="f-tipo"><option value="">Tutti</option>{tipi}</select></label>
        <label>Ordina<select id="f-ord"><option value="chiusura">Chiusura più vicina</option><option value="apertura">Aperte da meno tempo</option><option value="az">A–Z</option></select></label>
      </div>
      <p class="pannello-az"><button type="button" class="link" id="azzera-pannello">Azzera tutti i filtri</button></p>
    </div>
  </div>
</section>"""


def pagina_home() -> str:
    n = len(IN_CORSO)
    titolo = "Mostre a Milano: tutte le mostre in corso e in arrivo | Milano Mostre"
    descr = (f"{n} mostre aperte a Milano oggi: musei, fondazioni, gallerie e spazi indipendenti. "
             "Filtra per zona, categoria e ingresso libero, o cerca sulla mappa.")
    ld = [ld_lista(ATTIVE), {"@context": "https://schema.org", "@type": "WebSite", "name": "Milano Mostre", "url": DOMINIO + "/",
                              "potentialAction": {"@type": "SearchAction", "target": DOMINIO + "/?q={q}",
                                                  "query-input": "required name=q"}}]
    h = testa(titolo, descr, "/", ld=ld, extra_head='<link rel="stylesheet" href="/mappa/maplibre-gl.css">')
    h += cima("/")
    h += f"""<section class="eroe"><div class="largo">
  <p class="occhiello">Milano · aggiornato il {esc(lungo(OGGI))}</p>
  <h1 class="serif">Le mostre di Milano, <em>tutte</em></h1>
  <p class="lead"><strong id="n-aperte">{n}</strong> mostre aperte ora e <strong>{len(IN_ARRIVO)}</strong> in arrivo, in {len(LUOGHI_ATTIVI)} luoghi.
     Tocca una mostra per i dettagli e la fonte.</p>
</div></section>
{barra_filtri()}
<section class="largo risultati" id="risultati">
  <p class="conta" id="conta" aria-live="polite"></p>
  {lista(ATTIVE)}
  <p class="vuoto" id="vuoto" hidden>Nessuna mostra con questi filtri. <button type="button" class="link" id="azzera">Azzera i filtri</button></p>
  <div class="mappa-box" id="mappa-box" hidden>
    <div class="mappa" id="mappa" role="region" aria-label="Mappa delle mostre"></div>
    <p class="mappa-nota">Un punto per luogo, con il numero delle mostre che passano i filtri. Mappa © OpenStreetMap, dati Protomaps.</p>
  </div>
</section>
<section class="largo testo-seo">
  <h2 class="serif">Come funziona</h2>
  <p>Milano Mostre raccoglie ogni settimana le mostre dei musei, delle fondazioni, delle gallerie private e degli spazi
  indipendenti della città. Ogni scheda riporta date, luogo e, quando la fonte li scrive, orari e prezzo; il bottone «Vai alla fonte»
  porta alla pagina ufficiale. Non inventiamo niente: se un dato non c'è, non lo scriviamo.</p>
  <p>Le gallerie private sono di norma a ingresso libero: lo diciamo con «Di norma gratis», perché non sempre la fonte lo scrive.
  Ogni domenica pubblichiamo la guida della settimana su <a href="{esc(IG)}" rel="noopener">Instagram</a>.</p>
</section>
"""
    return h + piede()


def pagina_mostra(m: dict) -> str:
    l = m["_l"]
    titolo = f"{m['titolo']} — {m['sede']}, Milano | Milano Mostre"
    p = periodo(m)
    d = f"{m['titolo']} a {m['sede']}, Milano" + (f": {p}" if p else "") + ". "
    if m.get("descrizione"):
        d += m["descrizione"] + " "
    d += "Date, luogo, ingresso e link alla fonte ufficiale."
    og = f"/media/og/mostra/{m['slug']}.png"
    ld = [x for x in (ld_mostra(m),) if x] + [ld_brodo([("Mostre", "/"), (m["titolo"], f"/mostra/{m['slug']}/")])]
    h = testa(titolo, d[:300], f"/mostra/{m['slug']}/", og=og, ld=ld, tipo_og="article",
              noindex=not m["_attiva"] and not m["_conclusa"])
    h += cima()
    righe = []
    if p:
        righe.append(("Quando", esc(p)))
    righe.append(("Dove", f'<a href="/luogo/{esc(m["luogo"])}/">{esc(m["sede"])}</a>'
                  + (f'<br><span class="muto">{esc(m.get("indirizzo") or l.get("indirizzo"))}</span>' if (m.get("indirizzo") or l.get("indirizzo")) else "")))
    if l.get("zona_nome"):
        righe.append(("Zona", f'<a href="/zona/{esc(l["zona"])}/">{esc(l["zona_nome"])}</a>'
                      if l.get("zona") and sum(1 for x in ATTIVE if x["_l"].get("zona") == l["zona"]) >= MIN_AGGREGATO else esc(l["zona_nome"])))
    righe.append(("Ingresso", esc(m["_ing_testo"])))
    if m.get("orari"):
        righe.append(("Orari", esc(m["orari"])))
    cat_link = (f'<a href="/categoria/{m["_cat"]}/">{esc(CATEGORIE[m["_cat"]])}</a>'
                if sum(1 for x in ATTIVE if x["_cat"] == m["_cat"]) >= MIN_AGGREGATO else esc(CATEGORIE[m["_cat"]]))
    righe.append(("Categoria", cat_link))
    dl = "".join(f"<dt>{k}</dt><dd>{v}</dd>" for k, v in righe)
    fonte = (f'<a class="bott primario" href="{esc(m["fonte"])}" rel="noopener" target="_blank">Vai alla fonte ↗</a>'
             if m.get("fonte") else "")
    mappa = ""
    if l.get("lat") is not None:
        mappa = portami(m["sede"], l, m.get("indirizzo"))
    stessi = [x for x in ATTIVE if x["luogo"] == m["luogo"] and x["slug"] != m["slug"]][:6]
    simili = [x for x in IN_CORSO if x["_cat"] == m["_cat"] and x["slug"] != m["slug"] and x["luogo"] != m["luogo"]][:6]
    h += f"""<article class="largo scheda" data-slug="{esc(m['slug'])}" data-dal="{esc(m.get('dal') or '')}" data-al="{esc(m.get('al') or '')}" data-titolo="{esc(m['titolo'])}" data-sede="{esc(m['sede'])}" data-indirizzo="{esc(m.get('indirizzo') or l.get('indirizzo') or '')}">
  <nav class="briciole" aria-label="Percorso"><a href="/">Mostre</a> › <a href="/luogo/{esc(m['luogo'])}/">{esc(m['sede'])}</a></nav>
  <p class="occhiello"><span class="badge" data-badge></span> <span aria-hidden="true">{ICONE[m['_cat']]}</span> {esc(CATEGORIE[m['_cat']])}</p>
  <h1 class="serif">{esc(m['titolo'])}</h1>
  {f'<p class="lead">{esc(m["descrizione"])}</p>' if m.get('descrizione') else ''}
  <dl class="dati">{dl}</dl>
  <div class="azioni">{fonte}
    <button type="button" class="bott" id="b-ics">Aggiungi al calendario</button>
    <button type="button" class="bott" id="b-condividi">Condividi</button>
    <button type="button" class="bott salva-g" data-salva="{esc(m['slug'])}" aria-pressed="false">☆ Salva</button>
    {mappa}</div>
  <p class="nota-fonte">{'Le informazioni vengono dalla pagina ufficiale linkata sopra.' if m.get('fonte') else ''}
     Controlla sempre date e orari sulla fonte prima di andare{'; ' + esc(m['_ing_testo']) + '.' if m['_ing'] == 'di_norma_gratis' else '.'}</p>
</article>
"""
    if stessi:
        h += f'<section class="largo"><h2 class="serif">Altre mostre a {esc(m["sede"])}</h2>{lista(stessi, con_luogo=False)}</section>'
    if simili:
        h += f'<section class="largo"><h2 class="serif">Altre mostre: {esc(CATEGORIE[m["_cat"]].lower())}</h2>{lista(simili)}</section>'
    return h + piede()


def pagina_luogo(s: str, l: dict, ms: list) -> str:
    n = len(ms)
    titolo = f"Mostre a {l['nome']}, Milano | Milano Mostre"
    d = (f"{l['nome']} ({TIPI.get(l.get('tipo'), 'Luogo')} · {l.get('zona_nome', 'Milano')}): "
         f"{n} {'mostra' if n == 1 else 'mostre'} in corso o in arrivo." + (f" {l['indirizzo']}." if l.get("indirizzo") else ""))
    loc = {"@context": "https://schema.org", "@type": "Place", "name": l["nome"], "url": f"{DOMINIO}/luogo/{s}/",
           "address": {"@type": "PostalAddress", "streetAddress": l.get("indirizzo") or "", "addressLocality": "Milano", "addressCountry": "IT"}}
    if l.get("lat") is not None:
        loc["geo"] = {"@type": "GeoCoordinates", "latitude": l["lat"], "longitude": l["lng"]}
    h = testa(titolo, d, f"/luogo/{s}/", ld=[loc, ld_brodo([("Luoghi", "/luoghi/"), (l["nome"], f"/luogo/{s}/")])])
    h += cima("/luoghi/")
    sito = f'<a class="bott" href="{esc(l["sito"])}" rel="noopener" target="_blank">Sito del luogo ↗</a>' if l.get("sito") else ""
    mappa = portami(l["nome"], l, l.get("indirizzo"))
    chiuse = [m for m in CONCLUSE if m["luogo"] == s][:12]
    h += f"""<section class="largo scheda">
  <nav class="briciole" aria-label="Percorso"><a href="/luoghi/">Luoghi</a> › {esc(l['nome'])}</nav>
  <p class="occhiello">{esc(TIPI.get(l.get('tipo'), 'Luogo'))} · {esc(l.get('zona_nome', 'Milano'))}</p>
  <h1 class="serif">{esc(l['nome'])}</h1>
  {f'<p class="lead">{esc(l["indirizzo"])}, Milano</p>' if l.get('indirizzo') else ''}
  <div class="azioni">{sito}{mappa}</div>
</section>
<section class="largo"><h2 class="serif">{'Mostra' if n == 1 else 'Mostre'} in corso e in arrivo</h2>
  {lista(ms, vuota='In questo momento non risultano mostre.', con_luogo=False)}</section>
"""
    if chiuse:
        h += '<section class="largo"><h2 class="serif">Concluse da poco</h2><ul class="archivio-lista">' + "".join(
            f'<li><a href="/mostra/{esc(m["slug"])}/">{esc(m["titolo"])}</a> <span class="muto">{esc(periodo(m, True))}</span></li>' for m in chiuse) + "</ul></section>"
    return h + piede()


def pagina_aggregata(path, h1, titolo, descr, intro, ms, attivo="", brodo=None) -> str:
    h = testa(titolo, descr, path, ld=[ld_lista(ms), ld_brodo(brodo or [(h1, path)])])
    h += cima(attivo)
    h += f"""<section class="eroe"><div class="largo">
  <p class="occhiello">Milano · {esc(lungo(OGGI))}</p><h1 class="serif">{esc(h1)}</h1>
  <p class="lead">{intro}</p></div></section>
<section class="largo risultati" id="risultati" data-fisso="1">
  <p class="conta" id="conta" aria-live="polite"></p>
  {lista(ms)}
  <p class="vuoto" id="vuoto" hidden>Nessuna mostra al momento. <a href="/">Vedi tutte le mostre</a></p>
</section>
<section class="largo"><p><a class="bott" href="/">← Tutte le mostre di Milano</a></p></section>
"""
    return h + piede()


def pagina_luoghi() -> str:
    per_zona = {}
    for s, l in LUOGHI.items():
        ms = [m for m in ATTIVE if m["luogo"] == s]
        if ms:
            per_zona.setdefault(l.get("zona", "altre-zone"), (l.get("zona_nome", "Altre zone"), []))[1].append((s, l, ms))
    h = testa("Luoghi delle mostre a Milano: musei, fondazioni e gallerie | Milano Mostre",
              "I luoghi di Milano con mostre in corso o in arrivo, divisi per zona: musei, fondazioni, gallerie private e spazi indipendenti.", "/luoghi/",
              ld=[ld_brodo([("Luoghi", "/luoghi/")])])
    h += cima("/luoghi/")
    h += '<section class="eroe"><div class="largo"><p class="occhiello">Milano</p><h1 class="serif">Luoghi delle mostre</h1><p class="lead">Dove vedere le mostre, per zona.</p></div></section>'
    for z, (nome, voci) in sorted(per_zona.items(), key=lambda kv: (kv[0] == "altre-zone", kv[1][0])):
        link = f'<a href="/zona/{esc(z)}/">{esc(nome)}</a>' if sum(len(v[2]) for v in voci) >= MIN_AGGREGATO else esc(nome)
        h += f'<section class="largo"><h2 class="serif">{link}</h2><ul class="luoghi-lista">'
        for s, l, ms in sorted(voci, key=lambda v: v[1]["nome"].lower()):
            h += (f'<li><a href="/luogo/{esc(s)}/"><strong>{esc(l["nome"])}</strong></a> '
                  f'<span class="muto">{esc(TIPI.get(l.get("tipo"), ""))} · {len(ms)} {"mostra" if len(ms) == 1 else "mostre"}</span></li>')
        h += "</ul></section>"
    return h + piede()


def guide_pubblicate() -> list[dict]:
    out = []
    for f in sorted((BASE / "guide").glob("settimana-*.json"), reverse=True):
        g = json.loads(f.read_text())
        slug = f.stem
        media = SITO / "media" / slug
        if media.is_dir() and any(media.glob("*.jpg")):
            g["_slug"] = slug
            g["_imgs"] = sorted(p.name for p in media.glob("*.jpg"))
            out.append(g)
    return out


def pagina_guida() -> str:
    gs = guide_pubblicate()
    h = testa("La guida della settimana: le mostre di Milano | Milano Mostre",
              "Ogni domenica la guida alle mostre da vedere a Milano nella settimana: da non perdere, ultimi giorni, nuove aperture, ingresso libero.",
              "/guida/", ld=[ld_brodo([("La guida", "/guida/")])])
    h += cima("/guida/")
    h += '<section class="eroe"><div class="largo"><p class="occhiello">Ogni domenica</p><h1 class="serif">La guida della settimana</h1>'
    h += f'<p class="lead">Dieci slide con le mostre da non perdere. La pubblichiamo ogni domenica su <a href="{esc(IG)}" rel="noopener">Instagram</a>; qui trovi tutte le mostre con i filtri.</p></div></section>'
    if not gs:
        h += '<section class="largo"><p class="vuoto">La prima guida esce domenica.</p></section>'
    for g in gs[:6]:
        imgs = "".join(f'<a href="/media/{g["_slug"]}/{i}" target="_blank" rel="noopener"><img src="/media/{g["_slug"]}/{i}" alt="Slide {k} della guida del {esc(g["periodo"]["etichetta"])}" loading="lazy" width="540" height="675"></a>'
                       for k, i in enumerate(g["_imgs"], 1))
        h += f'<section class="largo"><h2 class="serif">Settimana {esc(g["periodo"]["etichetta"])}</h2><div class="slides">{imgs}</div></section>'
    return h + piede()


def pagina_archivio() -> str:
    h = testa("Archivio delle mostre concluse a Milano | Milano Mostre",
              "Le mostre concluse a Milano che abbiamo raccolto, per data di chiusura.", "/archivio/", ld=[ld_brodo([("Archivio", "/archivio/")])])
    h += cima()
    h += '<section class="eroe"><div class="largo"><p class="occhiello">Archivio</p><h1 class="serif">Mostre concluse</h1><p class="lead">Le mostre che abbiamo raccolto e che hanno chiuso.</p></div></section>'
    if not CONCLUSE:
        h += '<section class="largo"><p class="vuoto">Ancora nessuna: l\'archivio si riempie man mano che le mostre chiudono.</p></section>'
    mese = None
    for m in CONCLUSE:
        d = data(m["al"])
        chiave = (d.year, d.month)
        if chiave != mese:
            h += (("</ul></section>" if mese else "") + f'<section class="largo"><h2 class="serif">{MESI[d.month - 1].capitalize()} {d.year}</h2><ul class="archivio-lista">')
            mese = chiave
        h += f'<li><a href="/mostra/{esc(m["slug"])}/">{esc(m["titolo"])}</a> <span class="muto">{esc(m["sede"])} · {esc(periodo(m, True))}</span></li>'
    if mese:
        h += "</ul></section>"
    return h + piede()


def pagina_privacy() -> str:
    p = CFG.get("privacy", {})
    titolare, email = p.get("titolare", "").strip(), p.get("email", "").strip()
    gc = (CFG.get("goatcounter") or "").strip()
    h = testa("Privacy e cookie | Milano Mostre", "Informativa sul trattamento dei dati e cookie di milanomostre.it.", "/privacy/")
    h += cima()
    stat = (f"""<h2 class="serif">Statistiche</h2>
  <p>Per sapere quante persone usano il sito e quali pagine leggono usiamo <strong>GoatCounter</strong>
  (<a href="https://www.goatcounter.com/help/privacy" rel="noopener">goatcounter.com</a>), un contatore <strong>senza cookie</strong>.
  Quando apri una pagina, il tuo browser manda a GoatCounter l'indirizzo della pagina, il sito da cui arrivi, il tipo di browser e la
  dimensione dello schermo. Non viene registrato l'indirizzo IP né niente che identifichi la persona, e i dati servono solo
  a vedere totali. Contiamo solo le pagine viste: i clic sui pulsanti e quello che fai dentro la pagina non vengono registrati.
  Lo script è servito da questo sito.</p>""" if gc else
            "<h2 class=\"serif\">Statistiche</h2><p>Questo sito non usa statistiche né strumenti di tracciamento.</p>")
    h += f"""<article class="largo scheda testo">
  <p class="occhiello">Privacy e cookie</p><h1 class="serif">Come trattiamo i tuoi dati</h1>
  <p><strong>In breve:</strong> non chiediamo nome, email o altri dati per usare il sito, non c'è pubblicità e non usiamo cookie di profilazione.
  {'Contiamo le visite senza cookie e ' if gc else ''}le tue scelte (le mostre salvate) restano nel tuo dispositivo.</p>
  <h2 class="serif">Chi è il titolare</h2>
  <p>Il titolare del trattamento è {f'<strong>{esc(titolare)}</strong>, che gestisce Milano Mostre' if titolare else 'chi gestisce Milano Mostre'}.
  Per qualsiasi richiesta sui tuoi dati scrivi a {f'<a href="mailto:{esc(email)}">{esc(email)}</a>' if email else 'il profilo Instagram'}.
  Non abbiamo un responsabile della protezione dei dati (DPO): per un sito come questo non è obbligatorio.</p>
  {stat}
  <h2 class="serif">Cosa resta nel tuo dispositivo</h2>
  <p>Quando salvi una mostra con la stella, l'elenco resta nel tuo browser (<code>localStorage</code>, chiave <code>ms_salvate</code>), e per non rifarti vedere il giro di benvenuto
  ricordiamo che l'hai visto (chiave <code>ms_tour</code>): niente di questo viene inviato a noi né a nessun altro. Puoi toglierlo quando vuoi con il bottone qui sotto o dalle impostazioni del browser. Se installi il sito come app,
  il browser conserva una copia dei file per farlo funzionare più in fretta.</p>
  <p><button type="button" class="bott" id="b-cancella">Cancella i dati salvati sul mio dispositivo</button> <span id="esito-cancella" class="muto"></span></p>
  <h2 class="serif">Mappa e font</h2>
  <p>La mappa, i caratteri e tutti i file del sito sono serviti da questo stesso sito: nessun servizio esterno riceve il tuo indirizzo IP per
  disegnarli. La posizione del dispositivo viene chiesta solo se tocchi «Vicino a me»: resta nella pagina e serve a calcolare le distanze, non viene inviata a nessuno.
  «Portami lì» apre l'app di mappe del tuo telefono (Google Maps o Apple Mappe) solo quando lo tocchi. Mappa © <a href="https://www.openstreetmap.org/copyright" rel="noopener">OpenStreetMap</a>,
  dati Protomaps. Il sito è ospitato su GitHub Pages, che può registrare gli indirizzi IP dei visitatori per sicurezza.</p>
  <h2 class="serif">I link in uscita</h2>
  <p>Il bottone «Vai alla fonte» porta al sito del museo o della galleria, che ha le sue regole di privacy. Anche Instagram, se segui il link al profilo.</p>
  <h2 class="serif">I tuoi diritti</h2>
  <p>Puoi chiedere accesso, correzione o cancellazione dei dati che ti riguardano e presentare reclamo al Garante per la protezione dei dati personali
  (<a href="https://www.garanteprivacy.it" rel="noopener">garanteprivacy.it</a>). Questa pagina è aggiornata al {esc(lungo(OGGI))}.</p>
</article>
"""
    return h + piede()


def pagina_404() -> str:
    h = testa("Pagina non trovata | Milano Mostre", "La pagina che cerchi non c'è più o non è mai esistita.", "/404.html", noindex=True)
    h += cima()
    h += '<section class="eroe"><div class="largo"><p class="occhiello">Errore 404</p><h1 class="serif">Questa pagina non c\'è</h1><p class="lead">Forse la mostra è finita e il link è vecchio. Qui trovi tutte quelle aperte.</p><p><a class="bott primario" href="/">Vai alle mostre</a></p></div></section>'
    return h + piede()


# ───────────────────────── anteprime, icone, file di servizio ─────────────────────────

def og_immagini(senza: bool):
    from PIL import Image, ImageDraw, ImageFont
    F = Path("/usr/share/fonts/truetype/noto")
    try:
        serif = lambda n: ImageFont.truetype(str(F / "NotoSerifDisplay-Regular.ttf"), n)
        sans = lambda n, b=False: ImageFont.truetype(str(F / ("NotoSans-Bold.ttf" if b else "NotoSans-Regular.ttf")), n)
    except OSError:
        return
    CREMA, INK, BLU, GRIGIO = "#F3EFE7", "#161514", "#2B3FD6", "#5E5950"

    def a_capo(d, testo, font, larghezza, max_righe):
        parole, righe, cur = testo.split(), [], ""
        for p in parole:
            prova = f"{cur} {p}".strip()
            if d.textlength(prova, font=font) <= larghezza:
                cur = prova
            else:
                righe.append(cur)
                cur = p
        righe.append(cur)
        if len(righe) > max_righe:
            righe = righe[:max_righe]
            righe[-1] = righe[-1].rstrip(" .,;:") + "…"
        return righe

    def disegna(dest: Path, occhiello: str, titolo: str, sotto: str, grande=False):
        im = Image.new("RGB", (1200, 630), CREMA)
        d = ImageDraw.Draw(im)
        d.rectangle([820, 70, 1130, 400], outline=INK, width=3)
        d.rectangle([780, 110, 1090, 440], outline=BLU, width=3)
        d.text((70, 62), occhiello.upper(), font=sans(24, True), fill=BLU)
        f = serif(88 if grande else 64)
        y = 130
        for r in a_capo(d, titolo, f, 700 if not grande else 1000, 4 if not grande else 3):
            d.text((70, y), r, font=f, fill=INK)
            y += (96 if grande else 74)
        if sotto:
            fs = sans(30)
            y = max(y + 18, 470)
            for r in a_capo(d, sotto, fs, 1060, 2):
                d.text((70, y), r, font=fs, fill=GRIGIO)
                y += 42
        d.text((70, 560), "milanomostre.it", font=sans(30, True), fill=INK)
        dest.parent.mkdir(parents=True, exist_ok=True)
        im.save(dest, optimize=True)

    memo_f = SITO / "media" / "og" / "_firme.json"
    memo = json.loads(memo_f.read_text()) if memo_f.exists() else {}
    nuove = {}
    lavori = [("home", SITO / "media/og/home.png", "Milano · mostre", "Le mostre di Milano", "Musei, fondazioni, gallerie: tutte, con la fonte di ognuna.", True)]
    for m in ATTIVE + CONCLUSE[:200]:
        lavori.append((m["slug"], SITO / f"media/og/mostra/{m['slug']}.png", m["sede"], m["titolo"], periodo(m), False))
    for chiave, dest, occ, tit, sot, grande in lavori:
        f = hashlib.sha1(f"{occ}|{tit}|{sot}".encode()).hexdigest()[:10]
        nuove[chiave] = f
        if senza and dest.exists():
            continue
        if memo.get(chiave) == f and dest.exists():
            continue
        disegna(dest, occ, tit, sot, grande)
    # via le anteprime delle mostre finite da più di 7 giorni
    tieni = {f"{k}.png" for k in nuove}
    for p in (SITO / "media/og/mostra").glob("*.png"):
        if p.name not in tieni:
            p.unlink()
    memo_f.write_text(json.dumps(nuove))


def icone():
    from PIL import Image, ImageDraw, ImageFont
    F = Path("/usr/share/fonts/truetype/noto")
    if (SITO / "icon-512.png").exists():
        return
    def fai(n, dest):
        im = Image.new("RGB", (n, n), "#2B3FD6")
        d = ImageDraw.Draw(im)
        f = ImageFont.truetype(str(F / "NotoSerifDisplay-Regular.ttf"), int(n * 0.62))
        d.text((n / 2, n * 0.52), "M", font=f, fill="#F3EFE7", anchor="mm")
        im.save(SITO / dest, optimize=True)
    fai(512, "icon-512.png"); fai(192, "icon-192.png"); fai(180, "apple-touch-icon.png"); fai(96, "favicon-96.png")
    (SITO / "favicon.svg").write_text(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="12" fill="#2B3FD6"/>'
        '<text x="32" y="46" font-family="Georgia,serif" font-size="42" text-anchor="middle" fill="#F3EFE7">M</text></svg>')


def file_di_servizio():
    (SITO / "site.webmanifest").write_text(json.dumps({
        "name": "Milano Mostre", "short_name": "Mostre", "description": "Tutte le mostre di Milano in un posto solo.",
        "start_url": "/", "scope": "/", "display": "standalone", "lang": "it",
        "background_color": "#F3EFE7", "theme_color": "#F3EFE7",
        "icons": [{"src": "/icon-192.png", "sizes": "192x192", "type": "image/png"},
                  {"src": "/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any maskable"}]},
        ensure_ascii=False, indent=1))
    (SITO / "robots.txt").write_text(f"User-agent: *\nAllow: /\nSitemap: {DOMINIO}/sitemap.xml\n")
    voci = "".join(f"<url><loc>{DOMINIO}{u}</loc><lastmod>{ADESSO}</lastmod><priority>{p}</priority></url>" for u, p in PAGINE)
    (SITO / "sitemap.xml").write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
                                       + voci + "</urlset>\n")
    ver = hashlib.sha1((FILE_FIRMATI.get("app.js", "") + FILE_FIRMATI.get("stile.css", "")).encode()).hexdigest()[:8]
    sw = (SITO / "sw.modello.js").read_text().replace("__VERSIONE__", ver)
    (SITO / "sw.js").write_text(sw)
    (SITO / "CNAME").write_text("milanomostre.it")
    (SITO / ".nojekyll").write_text("")


def dati_json():
    d = SITO / "dati"
    d.mkdir(exist_ok=True)
    mappa = {}
    for s, l in LUOGHI.items():
        if l.get("lat") is not None and any(m["luogo"] == s for m in ATTIVE):
            mappa[s] = {"n": l["nome"], "la": round(l["lat"], 5), "ln": round(l["lng"], 5)}
    (d / "mappa.json").write_text(json.dumps(mappa, ensure_ascii=False, separators=(",", ":")))
    (d / "aggiornato.json").write_text(json.dumps({"il": ADESSO, "aperte": len(IN_CORSO), "in_arrivo": len(IN_ARRIVO)}))


# ───────────────────────── main ─────────────────────────

def main():
    senza_og = "--senza-og" in sys.argv
    for sotto in ("mostra", "luogo", "categoria", "zona", "gratis", "in-chiusura", "in-arrivo", "luoghi", "guida", "archivio", "privacy"):
        if (SITO / sotto).is_dir():
            shutil.rmtree(SITO / sotto)        # le pagine si riscrivono tutte: nessun residuo
    icone()
    scrivi("/", pagina_home(), "1.0")
    for m in arch:                                 # ogni mostra mai vista: niente 404, mai
        scrivi(f"/mostra/{m['slug']}/", pagina_mostra(m), "0.7" if m["_attiva"] else "0.2", sitemap=m["_attiva"] or m["_conclusa"])
    for s, l in LUOGHI.items():
        ms = [m for m in ATTIVE if m["luogo"] == s]
        if ms or any(m["luogo"] == s for m in CONCLUSE):
            scrivi(f"/luogo/{s}/", pagina_luogo(s, l, ms), "0.6")
    scrivi("/luoghi/", pagina_luoghi(), "0.7")
    for k, nome in CATEGORIE.items():
        ms = [m for m in ATTIVE if m["_cat"] == k]
        if len(ms) >= MIN_AGGREGATO and k != "altro":
            scrivi(f"/categoria/{k}/", pagina_aggregata(
                f"/categoria/{k}/", f"{nome} a Milano", f"{nome} a Milano: mostre in corso e in arrivo | Milano Mostre",
                f"{len(ms)} mostre di {nome.lower()} a Milano, in corso e in arrivo.",
                f"{len(ms)} mostre, ordinate per chiusura.", ms, brodo=[("Mostre", "/"), (nome, f"/categoria/{k}/")]), "0.6")
    for z, v in zone_attive().items():
        if len(v["m"]) >= MIN_AGGREGATO and z != "altre-zone":
            scrivi(f"/zona/{z}/", pagina_aggregata(
                f"/zona/{z}/", f"Mostre a Milano: {v['nome']}", f"Mostre in zona {v['nome']}, Milano | Milano Mostre",
                f"{len(v['m'])} mostre in zona {v['nome']} a Milano: musei, gallerie e spazi.",
                f"{len(v['m'])} mostre in zona {esc(v['nome'])}.", v["m"], brodo=[("Mostre", "/"), (v["nome"], f"/zona/{z}/")]), "0.6")
    scrivi("/gratis/", pagina_aggregata(
        "/gratis/", "Mostre gratis a Milano", "Mostre gratis a Milano: ingresso libero | Milano Mostre",
        f"{len(GRATIS_SICURE)} mostre a ingresso libero a Milano, più le gallerie private, di norma gratuite.",
        f"<strong>{len(GRATIS_SICURE)}</strong> a ingresso libero confermato dalla fonte; le gallerie private sono di norma gratuite "
        f"(«Di norma gratis»: controlla la fonte).", GRATIS, "/gratis/"), "0.8")
    scrivi("/in-chiusura/", pagina_aggregata(
        "/in-chiusura/", "Mostre in chiusura a Milano", "Mostre in chiusura a Milano: ultimi giorni | Milano Mostre",
        f"{len(IN_CHIUSURA)} mostre a Milano che chiudono entro 7 giorni: l'ultima occasione.",
        f"{len(IN_CHIUSURA)} mostre che chiudono entro una settimana, in ordine di chiusura.", IN_CHIUSURA, "/in-chiusura/"), "0.8")
    scrivi("/in-arrivo/", pagina_aggregata(
        "/in-arrivo/", "Mostre in arrivo a Milano", "Prossime mostre a Milano: le aperture in arrivo | Milano Mostre",
        f"{len(IN_ARRIVO)} mostre che aprono a Milano nelle prossime settimane.",
        f"{len(IN_ARRIVO)} mostre che aprono prossimamente, in ordine di apertura.", IN_ARRIVO, "/in-arrivo/"), "0.7")
    scrivi("/guida/", pagina_guida(), "0.6")
    scrivi("/archivio/", pagina_archivio(), "0.3")
    scrivi("/privacy/", pagina_privacy(), "0.2")
    scrivi("/404.html", pagina_404(), sitemap=False)
    dati_json()
    og_immagini(senza_og)
    file_di_servizio()
    print(f"sito: {len(arch)} mostre in archivio · {len(IN_CORSO)} aperte · {len(IN_ARRIVO)} in arrivo · "
          f"{len(IN_CHIUSURA)} in chiusura · {len(GRATIS_SICURE)} gratis · {len(PAGINE)} pagine in sitemap")


if __name__ == "__main__":
    main()

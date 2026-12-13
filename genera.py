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


# Le parole chiave (dati/parole-chiave.json, tools/parole_chiave.py): sulle schede e nel filtro «Com'è la mostra».
PAROLE = {k: v for k, v in json.loads((BASE / "dati" / "parole-chiave.json").read_text()).items()
          if not k.startswith("_")} if (BASE / "dati" / "parole-chiave.json").exists() else {}
for m in arch:
    m["_kw"] = PAROLE.get(m["slug"], [])[:4]
# Le pagine categoria e zona esistono solo con abbastanza mostre (MIN_AGGREGATO): i link puntano solo a quelle.
CATEGORIE_PAGINE = [k for k in CATEGORIE if k != "altro" and sum(1 for m in ATTIVE if m["_cat"] == k) >= MIN_AGGREGATO]
ZONE_PAGINE = {z for z, v in zone_attive().items() if z != "altre-zone" and len(v["m"]) >= MIN_AGGREGATO}


# ───────────────────────── pezzi di pagina ─────────────────────────
#
# Dal 13/12/2026 il sito ha la stessa struttura di eventibergamo.it (Ale: «struttura identica, stile di
# Milano Mostre»): una colonna sola (`main.guscio#app`), testata col marchio, occhiello, titolo con la
# seconda riga in colore, la pillola dei numeri, le liste `ul.lista` con le schede, il piede. La home
# la ridisegna app.js da /dati/corrente.json; qui si scrive la stessa cosa in HTML, per Google e per
# chi non ha JavaScript. Stesse classi di stile.css: se cambia il markup di una riga, cambia anche
# riga() in app.js.

IG = CFG["instagram"]
EMAIL = (CFG.get("privacy") or {}).get("email", "").strip()
PORTE = [("/in-chiusura/", "Ultimi giorni"), ("/in-arrivo/", "In arrivo"), ("/gratis/", "Gratis"),
         ("/luoghi/", "Luoghi"), ("/guida/", "La guida")]

# Aspetto (testo più grande, alto contrasto): lo scelgono i link nel piede, resta in localStorage
# `ms_aspetto` (vedi /privacy/). Sta nella testa per non far lampeggiare la pagina. Mette anche html.js:
# senza JavaScript la home si vede subito, con JavaScript aspetta che app.js l'abbia disegnata.
ASPETTO = """<script>(function(){var h=document.documentElement,K="ms_aspetto",C={g:"testo-grande",c:"contrasto"};h.classList.add("js");
function leggi(){try{return JSON.parse(localStorage.getItem(K)||"{}")}catch(e){return {}}}
var a=leggi();for(var k in C)if(a[k])h.classList.add(C[k]);
function segna(){document.querySelectorAll("[data-aspetto]").forEach(function(b){b.setAttribute("aria-pressed",h.classList.contains(C[b.dataset.aspetto]))})}
document.addEventListener("DOMContentLoaded",segna);window.msSegnaAspetto=segna;
document.addEventListener("click",function(e){var b=e.target.closest&&e.target.closest("[data-aspetto]");if(!b)return;
var k=b.dataset.aspetto,on=!h.classList.contains(C[k]);h.classList.toggle(C[k],on);var a=leggi();if(on)a[k]=1;else delete a[k];
try{if(Object.keys(a).length)localStorage.setItem(K,JSON.stringify(a));else localStorage.removeItem(K)}catch(x){}segna();});})();</script>"""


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
<meta name="geo.region" content="IT-MI">
<meta name="geo.placename" content="Milano">
<meta name="theme-color" content="#F3EFE7">
<meta name="color-scheme" content="light">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/favicon-96.png" sizes="96x96" type="image/png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<link rel="preload" href="/font/noto-sans-400.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/font/noto-serif-display-400.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="{firma('stile.css')}">
{ASPETTO}
{extra_head}{ld_html}
{goatcounter()}
</head>
"""


def marchio(profilo=False) -> str:
    bott = '\n        <button type="button" class="bott apri-profilo" data-azione="profilo">Profilo</button>' if profilo else ""
    return f'<div class="marchio"><a href="/"><span class="punto"></span><b>Milano <span>Mostre</span></b></a>{bott}</div>'


def cima(app_attr: str = "") -> str:
    return f"""<body>
  <main class="guscio" id="app"{app_attr}>
"""


def tabs(voci, label="Sezioni", cls="tabs") -> str:
    return f'<nav class="{cls}" aria-label="{esc(label)}">' + "".join(f'<a class="tab" href="{esc(u)}">{esc(t)}</a>' for u, t in voci) + "</nav>"


def intestazione(occhiello: str, h1: str, em: str = "", pillola: str = "", sommario: str = "", sopra: str = "", sotto: str = "") -> str:
    """La testata delle pagine statiche, come le pagine categoria/locale di eventibergamo."""
    return f"""    <header>
      {marchio()}
      {sopra}
      <div class="occhiello"><span>{occhiello}</span></div>
      <h1>{esc(h1)}{f'<em>{esc(em)}</em>' if em else ''}</h1>
      {f'<div class="pillola">{pillola}</div>' if pillola else ''}
      {f'<p class="sommario">{sommario}</p>' if sommario else ''}
      {sotto}
    </header>
"""


def piede(home=False) -> str:
    cats = " · ".join(f'<a href="/categoria/{k}/">{esc(CATEGORIE[k])}</a>' for k in CATEGORIE_PAGINE)
    return f"""    <footer class="piede">
      <div class="occhiello"><span>Seguici</span></div>
      <div class="contatti"><a href="{esc(IG)}" rel="noopener">@milanomostre</a></div>
      <p class="minuto">Tocca una mostra per aprire la sua pagina, con il link alla fonte ufficiale. «Di norma gratis» vuol dire
        galleria privata, che di solito non fa pagare; <strong>n.d.</strong> che le fonti non pubblicano il prezzo. Date e orari
        possono cambiare: controlla sempre la fonte prima di andare.</p>
      <p class="minuto"><a href="/">Tutte le mostre</a> · <button type="button" class="link" data-azione="tour">Come funziona il sito</button> ·
        <a href="/guida/">La guida della settimana</a> · <a href="/archivio/">Archivio</a> · <a href="/privacy/">Privacy e cookie</a></p>
      <p class="minuto piede-link"><a href="/in-chiusura/">Ultimi giorni</a> · <a href="/in-arrivo/">In arrivo</a> · <a href="/gratis/">Gratis</a> ·
        <a href="/luoghi/">Luoghi e zone</a>{' · ' + cats if cats else ''}</p>
      <p class="minuto aspetto">Aspetto: <button type="button" class="link" data-aspetto="g" aria-pressed="false">Testo più grande</button> ·
        <button type="button" class="link" data-aspetto="c" aria-pressed="false">Alto contrasto</button></p>
    </footer>
  </main>
<script src="{firma('app.js')}" defer></script>
</body>
</html>
"""


def prezzo_breve(m: dict) -> str:
    """Il bollino del prezzo: il numero solo quando la fonte lo scrive chiaro in testa
    («15 €», «Intero 14 €», «€ 12»); altrimenti «biglietto». Il testo intero sta nella pagina."""
    t = (m.get("prezzo") or "").strip()
    x = re.match(r"^(?:intero:?\s*)?(?:€\s*)?(\d+(?:[.,]\d{1,2})?)(?:\s*(?:–|-)\s*(\d+(?:[.,]\d{1,2})?))?\s*(?:€|euro)?", t, re.I)
    if x and ("€" in t[:x.end() + 2] or "euro" in t.lower()[:x.end() + 6]):
        a = x.group(1).replace(".00", "").replace(",00", "").replace(".", ",")
        return f"{a}–{x.group(2).replace(',00', '').replace('.00', '')}€" if x.group(2) else f"{a}€"
    return "biglietto"


def badge_prezzo(m: dict) -> tuple[str, str, str]:
    """(testo, classe, title): stesse regole di badgePrezzo() in app.js."""
    if m["_ing"] == "gratis":
        return "gratis", "prezzo", ""
    if m["_ing"] == "di_norma_gratis":
        return "di norma gratis", "prezzo norma", "Le gallerie private sono di norma a ingresso libero: controlla la fonte"
    if m["_ing"] == "pagamento":
        return prezzo_breve(m), "prezzo pay", ""
    return "n.d.", "prezzo nd", "Prezzo non pubblicato dalle fonti"


def colonna_data(m: dict) -> str:
    if m.get("dal") and m["dal"] > ADESSO:
        return f'<div class="ora"><small class="pre">dal</small>{esc(breve(data(m["dal"])))}</div>'
    if m.get("al"):
        return f'<div class="ora"><small class="pre">fino al</small>{esc(breve(data(m["al"])))}</div>'
    return '<div class="ora"><small class="pre">aperta</small>—</div>'


def altra_data(m: dict) -> str:
    """La riga piccola sotto il luogo: l'altra data, quella che la colonna grande non dice (come altraData() in app.js)."""
    if m.get("dal") and m["dal"] > ADESSO:
        t = f"fino al {breve(data(m['al']), True)}" if m.get("al") else ""
    elif m.get("dal"):
        d = data(m["dal"])
        t = f"aperta dal {breve(d, d.year != OGGI.year)}"
    else:
        t = ""
    return f'<div class="periodo">{esc(t)}</div>' if t else ""


def riga(m: dict, *, con_luogo=True) -> str:
    """Una scheda di lista: stesso markup di riga() in app.js (senza Salva/Calendario/Condividi, come
    le liste statiche di eventibergamo). `data-al` serve al browser per nascondere le mostre finite."""
    l = m["_l"]
    testo, cls, tit = badge_prezzo(m)
    kw = "".join(f"<span>{esc(k)}</span>" for k in m["_kw"])
    dove = (f'<a href="/luogo/{esc(m["luogo"])}/">{esc(m["sede"])}</a> ' if con_luogo else "") + (
        f'<span class="zona" data-z="{esc(l.get("zona", ""))}">{esc(l.get("zona_nome", ""))}</span>' if l.get("zona_nome") else "")
    return f"""<li data-cat="{m['_cat']}" data-al="{esc(m.get('al') or '')}">
        {colonna_data(m)}
        <div class="corpo">
          <div class="nome"><i>{ICONE[m['_cat']]}</i><a class="vai" href="/mostra/{esc(m['slug'])}/">{esc(m['titolo'])}</a></div>
          <div class="dove">{dove}</div>
          {altra_data(m)}{f'<div class="kw">{kw}</div>' if kw else ''}
        </div>
        <div class="{cls}"{f' title="{esc(tit)}"' if tit else ''}>{esc(testo)}</div>
      </li>"""


def lista(ms: list, *, con_luogo=True) -> str:
    return '<ul class="lista">' + "".join(riga(m, con_luogo=con_luogo) for m in ms) + "</ul>"


def gruppi(ms: list) -> list[tuple[str, str, list]]:
    """Le sezioni della lista, come sezioni() in app.js: ultimi giorni, poi per mese di chiusura,
    poi le aperture per mese."""
    fine_sett = (OGGI + dt.timedelta(days=6)).isoformat()
    out: dict = {}
    for m in ms:
        if m.get("dal") and m["dal"] > ADESSO:
            d = data(m["dal"])
            k = (f"2-{m['dal'][:7]}", f"Aprono a {MESI[d.month - 1]}" + (f" {d.year}" if d.year != OGGI.year else ""))
        elif m.get("al") and m["al"] <= fine_sett:
            k = ("0", "Ultimi giorni")
        elif m.get("al"):
            d = data(m["al"])
            k = (f"1-{m['al'][:7]}", f"Fino a {MESI[d.month - 1]}" + (f" {d.year}" if d.year != OGGI.year else ""))
        else:
            k = ("1-9999", "Senza data di chiusura")
        out.setdefault(k, []).append(m)
    return [(o, t, v) for (o, t), v in sorted(out.items())]


def sezioni_html(ms: list, *, con_luogo=True) -> str:
    return "".join(f'<section class="giorno{" oggi" if o == "0" else ""}"><h2>{esc(t)}</h2>{lista(v, con_luogo=con_luogo)}</section>'
                   for o, t, v in gruppi(ms))


def portami(nome: str, l: dict, indirizzo=None) -> str:
    """«Portami lì»: apre l'app di mappe del telefono (Google Maps; app.js lo gira su Apple Mappe sugli iPhone).
    Niente mappa di terzi nella pagina: parte solo se lo tocchi."""
    if l.get("lat") is not None:
        meta = f'{l["lat"]},{l["lng"]}'
    else:
        meta = ", ".join(x for x in (nome, indirizzo or l.get("indirizzo"), "Milano") if x)
    return (f'<a class="bott portami" href="https://www.google.com/maps/dir/?api=1&amp;destination={esc(urllib.parse.quote(meta))}" '
            f'data-dest="{esc(meta)}" rel="noopener nofollow" target="_blank">Portami lì ↗</a>')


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

CARICAMENTO = ('<div class="caricamento" role="status" aria-live="polite"><p class="car-testo"><span class="car-punto"></span>Carico le mostre…</p>'
               '<div class="car-barra"><i></i><i></i><i></i><i></i></div><div class="car-titolo"></div>'
               + '<div class="car-scheda"><b></b><span></span><span></span><em></em></div>' * 4 + '</div>')


def pagina_home() -> str:
    n = len(IN_CORSO)
    titolo = "Mostre a Milano: tutte le mostre in corso e in arrivo | Milano Mostre"
    descr = (f"{n} mostre aperte a Milano oggi: musei, fondazioni, gallerie e spazi indipendenti. "
             "Filtra per zona, categoria, parole chiave e ingresso libero, o cerca sulla mappa.")
    ld = [ld_lista(ATTIVE), {"@context": "https://schema.org", "@type": "WebSite", "name": "Milano Mostre", "url": DOMINIO + "/",
                              "potentialAction": {"@type": "SearchAction", "target": DOMINIO + "/?q={q}",
                                                  "query-input": "required name=q"}}]
    h = testa(titolo, descr, "/", ld=ld)
    h += cima(' data-quando="ora"')
    h += f"""    <header class="testata">
      {marchio(profilo=True)}
      <h1>Mostre <em>a Milano</em></h1>
      <p class="sottotitolo">{n} mostre in {len({m['luogo'] for m in IN_CORSO})} luoghi: musei, fondazioni, gallerie e spazi. Tocca una mostra per i dettagli e la fonte.</p>
      {tabs(PORTE, "Le pagine", "tabs speciali")}
    </header>
    {CARICAMENTO}
    {sezioni_html(ATTIVE)}
"""
    return h + piede(home=True)


def dati_pagina_mostra(m: dict) -> str:
    l = m["_l"]
    d = {"s": m["slug"], "t": m["titolo"], "sede": m["sede"], "dal": m.get("dal"), "al": m.get("al"),
         "ind": m.get("indirizzo") or l.get("indirizzo")}
    return '<script type="application/json" id="dati-mostra">' + json.dumps(d, ensure_ascii=False).replace("</", "<\\/") + "</script>\n"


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
    indirizzo = m.get("indirizzo") or l.get("indirizzo")
    fatti = []
    if p:
        fatti.append(("Quando", esc(p[0].upper() + p[1:])))
    zona = ""
    if l.get("zona_nome"):
        zona = (f' <a class="zona" data-z="{esc(l["zona"])}" href="/zona/{esc(l["zona"])}/">{esc(l["zona_nome"])}</a>'
                if l.get("zona") in ZONE_PAGINE else f' <span class="zona" data-z="{esc(l.get("zona", ""))}">{esc(l["zona_nome"])}</span>')
    fatti.append(("Dove", f'<a href="/luogo/{esc(m["luogo"])}/">{esc(m["sede"])}</a>' + (f"<br>{esc(indirizzo)}" if indirizzo else "") + zona))
    fatti.append(("Ingresso", esc(m["_ing_testo"])))
    if m.get("orari"):
        fatti.append(("Orari", esc(m["orari"])))
    if m["_kw"]:
        fatti.append(("Com'è", '<span class="kw">' + "".join(f"<span>{esc(k)}</span>" for k in m["_kw"]) + "</span>"))
    dl = "".join(f"<div><dt>{k}</dt><dd>{v}</dd></div>" for k, v in fatti)
    fonte = (f'<a class="bott pieno fonte" href="{esc(m["fonte"])}" target="_blank" rel="noopener nofollow">Vai alla fonte ↗</a>'
             if m.get("fonte") else "")
    mappa = portami(m["sede"], l, m.get("indirizzo"))
    segnala = ""
    if EMAIL:
        oggetto = urllib.parse.quote(f"Errore su: {m['titolo']}")
        corpo = urllib.parse.quote(f"Pagina: {DOMINIO}/mostra/{m['slug']}/\n\nCosa non va (date, luogo, prezzo, orari…):\n")
        segnala = f'<p class="segnala"><a href="mailto:{esc(EMAIL)}?subject={oggetto}&amp;body={corpo}">Qualcosa non torna? Segnala un errore</a></p>'
    cat = CATEGORIE[m["_cat"]]
    cat_html = f'<a href="/categoria/{m["_cat"]}/">{esc(cat)}</a>' if m["_cat"] in CATEGORIE_PAGINE else esc(cat)
    stessi = [x for x in ATTIVE if x["luogo"] == m["luogo"] and x["slug"] != m["slug"]][:6]
    simili = [x for x in IN_CORSO if x["_cat"] == m["_cat"] and x["slug"] != m["slug"] and x["luogo"] != m["luogo"]][:6]
    h += f"""    <header>
      {marchio()}
      {tabs([("/", "← Tutte le mostre"), (f"/luogo/{m['luogo']}/", m["sede"])])}
    </header>
    <article class="scheda">
      <div class="occhiello"><span>{ICONE[m['_cat']]} {cat_html}</span></div>
      <h1 class="lungo">{esc(m['titolo'])}</h1>
      <p class="anticipo" id="avviso-data" hidden></p>
      {f'<p class="sommario">{esc(m["descrizione"])}</p>' if m.get('descrizione') else ''}
      <dl class="fatti">{dl}</dl>
      <div class="azioni">{fonte}
        <button type="button" class="bott" data-gesto="condividi" hidden>Condividi</button>
        <button type="button" class="bott" data-gesto="calendario" hidden>Calendario</button>
        <button type="button" class="bott" data-gesto="salva" aria-pressed="false" hidden>☆ Salva</button>
        {mappa}
      </div>
      <p class="minuto nota-fonte">{'Le informazioni vengono dalla pagina ufficiale linkata sopra. ' if m.get('fonte') else ''}Controlla sempre date e orari sulla fonte prima di andare.</p>
      {segnala}
    </article>
"""
    if stessi:
        h += f'    <section class="giorno"><h2>Anche a {esc(m["sede"])}</h2>{lista(stessi, con_luogo=False)}</section>\n'
    if simili:
        h += (f'    <section class="giorno"><h2>Altre mostre: {esc(cat.lower())}</h2>{lista(simili)}'
              + (f'<p class="piu"><a href="/categoria/{m["_cat"]}/">Tutte le mostre di {esc(cat.lower())} →</a></p>' if m["_cat"] in CATEGORIE_PAGINE else "")
              + "</section>\n")
    return h + dati_pagina_mostra(m) + piede()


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
    h += cima()
    chiuse = [m for m in CONCLUSE if m["luogo"] == s][:12]
    tutte = n + len([m for m in CONCLUSE if m["luogo"] == s])
    azioni = (f'<a class="bott" href="{esc(l["sito"])}" rel="noopener" target="_blank">Sito del luogo ↗</a>' if l.get("sito") else "") + portami(l["nome"], l, l.get("indirizzo"))
    h += intestazione(esc(TIPI.get(l.get("tipo"), "Luogo")), l["nome"], "a Milano",
                      f"{n} {'mostra' if n == 1 else 'mostre'} in corso e in arrivo · {tutte} in tutto",
                      esc(", ".join(x for x in (l.get("indirizzo"), l.get("zona_nome")) if x)),
                      sotto=f'<div class="azioni">{azioni}</div>')
    h += sezioni_html(ms, con_luogo=False) if ms else '    <p class="vuoto">In questo momento non risultano mostre qui.</p>\n'
    if chiuse:
        h += ('    <section class="giorno"><h2>Concluse da poco</h2><ul class="lista">' + "".join(
            f'<li><div class="corpo"><div class="nome"><i>{ICONE[m["_cat"]]}</i><a class="vai" href="/mostra/{esc(m["slug"])}/">{esc(m["titolo"])}</a></div>'
            f'<div class="periodo">{esc(periodo(m, True))}</div></div></li>' for m in chiuse) + "</ul></section>\n")
    return h + piede()


def pagina_aggregata(path, h1, em, titolo, descr, sommario, ms, occhiello, brodo=None, altre="") -> str:
    h = testa(titolo, descr, path, ld=[ld_lista(ms), ld_brodo(brodo or [(h1, path)])])
    h += cima()
    luoghi = len({m["luogo"] for m in ms})
    h += intestazione(occhiello, h1, em, f"{len(ms)} {'mostra' if len(ms) == 1 else 'mostre'} · {luoghi} {'luogo' if luoghi == 1 else 'luoghi'}",
                      sommario, sotto=altre)
    h += sezioni_html(ms) if ms else '    <p class="vuoto">Nessuna mostra al momento. <a href="/">Vedi tutte le mostre</a>.</p>\n'
    h += '    <p class="piu"><a href="/">Tutte le mostre di Milano, con i filtri →</a></p>\n'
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
    h += cima()
    nl = sum(len(v[1]) for v in per_zona.values())
    h += intestazione("Luoghi", "Dove vedere", "le mostre", f"{nl} luoghi · {len(per_zona)} zone",
                      "Musei, fondazioni, gallerie private e spazi indipendenti con almeno una mostra in corso o in arrivo, divisi per zona.")
    for z, (nome, voci) in sorted(per_zona.items(), key=lambda kv: (kv[0] == "altre-zone", -sum(len(v[2]) for v in kv[1][1]))):
        link = f'<a href="/zona/{esc(z)}/">{esc(nome)}</a>' if z in ZONE_PAGINE else esc(nome)
        h += f'    <section class="giorno"><h2>{link}</h2><ul class="lista luoghi-lista">'
        for s, l, ms in sorted(voci, key=lambda v: (-len(v[2]), v[1]["nome"].lower())):
            h += (f'<li><div class="corpo"><div class="nome"><a class="vai" href="/luogo/{esc(s)}/">{esc(l["nome"])}</a></div>'
                  f'<div class="dove">{esc(TIPI.get(l.get("tipo"), "Luogo"))}{" · " + esc(l["indirizzo"]) if l.get("indirizzo") else ""}</div></div>'
                  f'<div class="prezzo nd">{len(ms)} {"mostra" if len(ms) == 1 else "mostre"}</div></li>')
        h += "</ul></section>\n"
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
    h += cima()
    h += intestazione("Ogni domenica", "La guida", "della settimana", "",
                      f'Dieci slide con le mostre da non perdere. La pubblichiamo ogni domenica su <a href="{esc(IG)}" rel="noopener">Instagram</a>; '
                      'qui sul sito trovi tutte le mostre, con i filtri.')
    if not gs:
        h += '    <p class="vuoto">La prima guida esce domenica.</p>\n'
    for g in gs[:6]:
        imgs = "".join(f'<a href="/media/{g["_slug"]}/{i}" target="_blank" rel="noopener"><img src="/media/{g["_slug"]}/{i}" alt="Slide {k} della guida del {esc(g["periodo"]["etichetta"])}" loading="lazy" width="540" height="675"></a>'
                       for k, i in enumerate(g["_imgs"], 1))
        h += f'    <section class="giorno"><h2>Settimana {esc(g["periodo"]["etichetta"])}</h2><div class="slides">{imgs}</div></section>\n'
    return h + piede()


def pagina_archivio() -> str:
    h = testa("Archivio delle mostre concluse a Milano | Milano Mostre",
              "Le mostre concluse a Milano che abbiamo raccolto, per data di chiusura.", "/archivio/", ld=[ld_brodo([("Archivio", "/archivio/")])])
    h += cima()
    h += intestazione("Archivio", "Mostre", "concluse", f"{len(CONCLUSE)} in archivio" if CONCLUSE else "",
                      "Le mostre che abbiamo raccolto e che hanno chiuso, per mese di chiusura. Le pagine restano: un link condiviso non si rompe.")
    if not CONCLUSE:
        h += '    <p class="vuoto">Ancora nessuna: l\'archivio si riempie man mano che le mostre chiudono.</p>\n'
    mesi: dict = {}
    for m in CONCLUSE:
        d = data(m["al"])
        mesi.setdefault((d.year, d.month), []).append(m)
    for (a, me), ms in mesi.items():
        h += (f'    <section class="giorno"><h2>{MESI[me - 1].capitalize()} {a}</h2><ul class="lista">' + "".join(
            f'<li><div class="corpo"><div class="nome"><i>{ICONE[m["_cat"]]}</i><a class="vai" href="/mostra/{esc(m["slug"])}/">{esc(m["titolo"])}</a></div>'
            f'<div class="dove">{esc(m["sede"])}</div><div class="periodo">{esc(periodo(m, True))}</div></div></li>' for m in ms) + "</ul></section>\n")
    return h + piede()


# La data dell'ultima modifica del *testo* dell'informativa (non del giro di generazione). Si cambia a mano
# quando cambia quello che il sito tratta: cookie, localStorage, servizi esterni.
PRIVACY_AGGIORNATA = dt.date(2026, 12, 13)


def pagina_privacy() -> str:
    p = CFG.get("privacy", {})
    titolare, email = p.get("titolare", "").strip(), p.get("email", "").strip()
    gc = (CFG.get("goatcounter") or "").strip()
    h = testa("Privacy e cookie | Milano Mostre", "Informativa sul trattamento dei dati e cookie di milanomostre.it.", "/privacy/")
    h += cima()
    stat = (f"""<section><h2>Statistiche</h2>
  <p>Per sapere quante persone usano il sito e quali pagine leggono usiamo <strong>GoatCounter</strong>
  (<a href="https://www.goatcounter.com/help/privacy" rel="noopener">goatcounter.com</a>), un contatore <strong>senza cookie</strong>.
  Quando apri una pagina, il tuo browser manda a GoatCounter l'indirizzo della pagina, il sito da cui arrivi, il tipo di browser e la
  dimensione dello schermo. Non viene registrato l'indirizzo IP né niente che identifichi la persona, e i dati servono solo
  a vedere totali. Contiamo solo le pagine viste: i tocchi sui pulsanti, i filtri e quello che scrivi nella ricerca non vengono registrati.
  Lo script è servito da questo sito.</p></section>""" if gc else
            "<section><h2>Statistiche</h2><p>Questo sito non usa statistiche né strumenti di tracciamento.</p></section>")
    h += intestazione("Privacy e cookie", "Come trattiamo", "i tuoi dati")
    h += f"""    <article class="testo-lungo">
  <section><p><strong>In breve:</strong> non chiediamo nome, email o altri dati per usare il sito, non c'è pubblicità e non usiamo cookie di profilazione.
  {'Contiamo le visite senza cookie e ' if gc else ''}le tue scelte (profilo, mostre salvate, aspetto) restano nel tuo dispositivo.</p></section>
  <section><h2>Chi è il titolare</h2>
  <p>Il titolare del trattamento è {f'<strong>{esc(titolare)}</strong>, che gestisce Milano Mostre' if titolare else 'chi gestisce Milano Mostre'}.
  Per qualsiasi richiesta sui tuoi dati scrivi a {f'<a href="mailto:{esc(email)}">{esc(email)}</a>' if email else 'il profilo Instagram'}.
  Non abbiamo un responsabile della protezione dei dati (DPO): per un sito come questo non è obbligatorio.</p></section>
  {stat}
  <section><h2>Cosa resta nel tuo dispositivo</h2>
  <p>Niente di questo viene inviato a noi né a nessun altro: sta solo nel tuo browser.</p>
  <ul class="elenco-privacy">
    <li><code>ms_profilo</code> (cookie tecnico, un anno): i filtri che hai scelto con «Profilo», o che hai detto «No grazie». Si scrive solo quando tocchi uno dei due.</li>
    <li><code>ms_salvate</code> (localStorage): le mostre che hai salvato con la stella. Quelle finite si tolgono da sole.</li>
    <li><code>ms_tour</code> (localStorage): che hai già visto il giro di benvenuto, per non rifartelo vedere.</li>
    <li><code>ms_visita</code> (localStorage) e <code>ms_ultima</code> (solo per la sessione): il giorno della tua ultima visita, solo se accendi «Novità».</li>
    <li><code>ms_aspetto</code> (localStorage): «Testo più grande» e «Alto contrasto», se li scegli.</li>
    <li><code>ms_scorri_visto</code> (solo per la sessione): che la fila delle categorie ti ha già mostrato che scorre.</li>
  </ul>
  <p>Se installi il sito come app, il browser conserva una copia dei file per farlo funzionare più in fretta.</p>
  <p><button type="button" class="bott" id="b-cancella">Cancella i dati salvati sul mio dispositivo</button> <span id="esito-cancella" class="minuto"></span></p></section>
  <section><h2>Mappa, posizione e caratteri</h2>
  <p>La mappa, i caratteri e tutti i file del sito sono serviti da questo stesso sito: nessun servizio esterno riceve il tuo indirizzo IP per
  disegnarli. La posizione del dispositivo viene chiesta solo se tocchi «Vicino a me»: resta nella pagina e serve a calcolare le distanze, non viene inviata a nessuno.
  «Portami lì» apre l'app di mappe del tuo telefono (Google Maps o Apple Mappe) solo quando lo tocchi. «Crea l'immagine» disegna l'immagine nel tuo telefono:
  non passa da noi. Mappa © <a href="https://www.openstreetmap.org/copyright" rel="noopener">OpenStreetMap</a>,
  dati Protomaps. Il sito è ospitato su GitHub Pages, che può registrare gli indirizzi IP dei visitatori per sicurezza.</p></section>
  <section><h2>I link in uscita</h2>
  <p>Il bottone «Vai alla fonte» porta al sito del museo o della galleria, che ha le sue regole di privacy. Anche Instagram, se segui il link al profilo.</p></section>
  <section><h2>I tuoi diritti</h2>
  <p>Puoi chiedere accesso, correzione o cancellazione dei dati che ti riguardano e presentare reclamo al Garante per la protezione dei dati personali
  (<a href="https://www.garanteprivacy.it" rel="noopener">garanteprivacy.it</a>). Questa pagina è aggiornata al {esc(lungo(PRIVACY_AGGIORNATA))}.</p></section>
    </article>
"""
    return h + piede()


def pagina_404() -> str:
    h = testa("Pagina non trovata | Milano Mostre", "La pagina che cerchi non c'è più o non è mai esistita.", "/404.html", noindex=True)
    h += cima()
    h += intestazione("Errore 404", "Questa pagina", "non c'è", "",
                      "Forse la mostra è finita e il link è vecchio. Qui trovi tutte quelle aperte.",
                      sotto='<div class="azioni"><a class="bott pieno" href="/">Vai alle mostre</a></div>')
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
    """/dati/corrente.json (le mostre per app.js), /dati/mappa.json (le coordinate dei luoghi), /dati/aggiornato.json."""
    d = SITO / "dati"
    d.mkdir(exist_ok=True)
    mappa = {}
    for s, l in LUOGHI.items():
        if l.get("lat") is not None and any(m["luogo"] == s for m in ATTIVE):
            mappa[s] = {"n": l["nome"], "la": round(l["lat"], 5), "ln": round(l["lng"], 5)}
    (d / "mappa.json").write_text(json.dumps(mappa, ensure_ascii=False, separators=(",", ":")))
    (d / "aggiornato.json").write_text(json.dumps({"il": ADESSO, "aperte": len(IN_CORSO), "in_arrivo": len(IN_ARRIVO)}))
    mostre = []
    for m in ATTIVE:
        l = m["_l"]
        x = {"s": m["slug"], "t": m["titolo"], "sede": m["sede"], "l": m["luogo"], "z": l.get("zona", "altre-zone"),
             "zn": l.get("zona_nome", "Altre zone"), "tipo": l.get("tipo", "galleria"), "c": m["_cat"],
             "dal": m.get("dal"), "al": m.get("al"), "ing": m["_ing"], "v": m.get("visto_la_prima_volta"),
             "ind": m.get("indirizzo") or l.get("indirizzo"), "d": (m.get("descrizione") or "")[:160]}
        if m["_ing"] == "pagamento":
            x["pz"] = prezzo_breve(m)
        if m["_kw"]:
            x["kw"] = m["_kw"]
        mostre.append({k: v for k, v in x.items() if v not in (None, "")})
    zone = sorted(zone_attive().items(), key=lambda kv: (kv[0] == "altre-zone", -len(kv[1]["m"])))
    corrente = {
        "aggiornato": ADESSO, "brand": {"nome": "Milano Mostre"}, "instagram": IG,
        "categorie": [{"chiave": k, "etichetta": v, "breve": TESSERE.get(k, v), "icona": ICONE[k]} for k, v in CATEGORIE.items()],
        "categorie_pagine": [{"chiave": k, "etichetta": CATEGORIE[k]} for k in CATEGORIE_PAGINE],
        "zone": [{"chiave": k, "nome": v["nome"], "n": len(v["m"])} for k, v in zone],
        "porte": [{"url": u, "nome": t} for u, t in PORTE],
        "mostre": mostre,
    }
    (d / "corrente.json").write_text(json.dumps(corrente, ensure_ascii=False, separators=(",", ":")))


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
    for k in CATEGORIE_PAGINE:
        nome = CATEGORIE[k]
        ms = [m for m in ATTIVE if m["_cat"] == k]
        scrivi(f"/categoria/{k}/", pagina_aggregata(
            f"/categoria/{k}/", nome, "a Milano", f"{nome} a Milano: mostre in corso e in arrivo | Milano Mostre",
            f"{len(ms)} mostre di {nome.lower()} a Milano, in corso e in arrivo.",
            f"{esc(nome)} a Milano: tutte le mostre in corso e in arrivo che abbiamo raccolto, dai musei alle gallerie private, con date, luogo e ingresso.",
            ms, f"{ICONE[k]} Categoria", brodo=[("Mostre", "/"), (nome, f"/categoria/{k}/")]), "0.6")
    for z, v in zone_attive().items():
        if z in ZONE_PAGINE:
            scrivi(f"/zona/{z}/", pagina_aggregata(
                f"/zona/{z}/", v["nome"], "le mostre", f"Mostre in zona {v['nome']}, Milano | Milano Mostre",
                f"{len(v['m'])} mostre in zona {v['nome']} a Milano: musei, gallerie e spazi.",
                f"Le mostre in zona {esc(v['nome'])}, in corso e in arrivo: musei, fondazioni, gallerie e spazi.",
                v["m"], "Zona", brodo=[("Mostre", "/"), (v["nome"], f"/zona/{z}/")]), "0.6")
    scrivi("/gratis/", pagina_aggregata(
        "/gratis/", "Mostre gratis", "a Milano", "Mostre gratis a Milano: ingresso libero | Milano Mostre",
        f"{len(GRATIS_SICURE)} mostre a ingresso libero a Milano, più le gallerie private, di norma gratuite.",
        f"<strong>{len(GRATIS_SICURE)}</strong> a ingresso libero confermato dalla fonte; le gallerie private sono di norma gratuite "
        f"(«di norma gratis»: controlla la fonte).", GRATIS, "Ingresso libero"), "0.8")
    scrivi("/in-chiusura/", pagina_aggregata(
        "/in-chiusura/", "Ultimi giorni", "a Milano", "Mostre in chiusura a Milano: ultimi giorni | Milano Mostre",
        f"{len(IN_CHIUSURA)} mostre a Milano che chiudono entro 7 giorni: l'ultima occasione.",
        "Le mostre che chiudono entro una settimana, in ordine di chiusura: l'ultima occasione per vederle.", IN_CHIUSURA, "In chiusura"), "0.8")
    scrivi("/in-arrivo/", pagina_aggregata(
        "/in-arrivo/", "In arrivo", "a Milano", "Prossime mostre a Milano: le aperture in arrivo | Milano Mostre",
        f"{len(IN_ARRIVO)} mostre che aprono a Milano nelle prossime settimane.",
        "Le mostre che aprono prossimamente, in ordine di apertura.", IN_ARRIVO, "Prossime aperture"), "0.7")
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

"""
Busca candidatos a "producto ganador" en Facebook Ad Library usando como señal
los días que un anuncio lleva corriendo activo (proxy estándar de rentabilidad
en dropshipping: si un anuncio no se pausa, probablemente está vendiendo).

Fuente: Facebook Ad Library es pública y navegable sin login (transparencia
publicitaria de Meta). No usa la API oficial de Meta (esa requiere verificación
de identidad del desarrollador); en su lugar renderiza la página pública con
un navegador headless y extrae los datos visibles.

Uso:
    python adlibrary_winning_products.py
"""
import re
import csv
import json
import sys
import time
import html
import random
import datetime
import urllib.parse
from pathlib import Path

from scrapling.fetchers import StealthyFetcher

sys.stdout.reconfigure(encoding="utf-8", errors="replace", line_buffering=True)

TODAY = datetime.date.today()

COUNTRIES = ["CL", "CO", "MX", "PE"]

# Un keyword representativo por nicho típico de dropshipping COD en LatAm.
NICHES = {
    "accesorios": "aros",
    "belleza": "skincare",
    "hogar": "organizador cocina",
    "gadgets": "gadget",
    "mascotas": "mascotas",
    "fitness": "fitness",
    "bebes": "bebe",
}

MONTHS = {
    "jan": 1, "feb": 2, "mar": 3, "apr": 4, "may": 5, "jun": 6,
    "jul": 7, "aug": 8, "sep": 9, "oct": 10, "nov": 11, "dec": 12,
    "ene": 1, "abr": 4, "ago": 8, "dic": 12,
}

LIBID_RE = re.compile(r"Library ID:\s*(\d+)")
DATE_RE = re.compile(r"Started running on ([A-Za-zé]+)\.?\s+(\d{1,2}),?\s+(\d{4})")
PAGE_RE = re.compile(
    r'href="(https://www\.facebook\.com/[^"?]+)/?"[^>]*>\s*<span[^>]*>([^<]+)</span>'
)
BODY_RE = re.compile(r'white-space:\s*pre-wrap;">\s*<span>(.*?)</span>', re.S)
LANDING_RE = re.compile(r'href="https://l\.facebook\.com/l\.php\?u=([^&"]+)')

# El creativo (video/imagen) de cada anuncio aparece en el HTML ANTES de su
# propio "Library ID:" (la tarjeta es: [media][texto][Library ID: X]), por
# eso se busca en la ventana entre el Library ID anterior y el actual, no
# después. Las URLs de fbcdn vienen firmadas con expiración (~horas), sirven
# para mostrar la miniatura al momento de la búsqueda, no para guardarlas.
MEDIA_VIDEO_RE = re.compile(r'<video[^>]+poster="([^"]+)"[^>]+src="([^"]+)"')
MEDIA_IMG_RE = re.compile(r'<img[^>]+src="([^"]+)"')


def extract_media(preceding_html):
    video_match = MEDIA_VIDEO_RE.search(preceding_html)
    if video_match:
        return {
            "media_type": "video",
            "media_thumbnail": html.unescape(video_match.group(1)),
            "media_url": html.unescape(video_match.group(2)),
        }
    imgs = MEDIA_IMG_RE.findall(preceding_html)
    biggish = [im for im in imgs if "s50x50" not in im and "s60x60" not in im]
    if biggish:
        img_url = html.unescape(biggish[-1])
        return {"media_type": "image", "media_thumbnail": img_url, "media_url": img_url}
    return {"media_type": "none", "media_thumbnail": "", "media_url": ""}


def parse_date(chunk):
    m = DATE_RE.search(chunk)
    if not m:
        return None
    month_str, day, year = m.groups()
    month = MONTHS.get(month_str[:3].lower())
    if not month:
        return None
    try:
        return datetime.date(int(year), month, int(day))
    except ValueError:
        return None


def clean_text(raw):
    if not raw:
        return ""
    text = re.sub(r"<[^>]+>", " ", raw)
    text = html.unescape(text)
    return re.sub(r"\s+", " ", text).strip()


def extract_ads(page_html, niche, country, keyword):
    ids = [(m.start(), m.group(1)) for m in LIBID_RE.finditer(page_html)]
    results = []
    for i, (start, lib_id) in enumerate(ids):
        end = ids[i + 1][0] if i + 1 < len(ids) else min(start + 12000, len(page_html))
        chunk = page_html[start:end]

        start_date = parse_date(chunk)
        if not start_date:
            continue
        days_active = (TODAY - start_date).days
        if days_active < 0:
            continue

        page_match = PAGE_RE.search(chunk)
        page_url = page_match.group(1) if page_match else ""
        page_name = clean_text(page_match.group(2)) if page_match else ""

        body_match = BODY_RE.search(chunk)
        ad_text = clean_text(body_match.group(1)) if body_match else ""

        landing_match = LANDING_RE.search(chunk)
        landing_url = urllib.parse.unquote(landing_match.group(1)) if landing_match else ""

        media_start = ids[i - 1][0] if i > 0 else max(0, start - 15000)
        media = extract_media(page_html[media_start:start])

        results.append({
            "niche": niche,
            "country": country,
            "keyword": keyword,
            "library_id": lib_id,
            "days_active": days_active,
            "start_date": start_date.isoformat(),
            "page_name": page_name,
            "page_url": page_url,
            "ad_text": ad_text[:300],
            "landing_url": landing_url,
            "ad_library_link": f"https://www.facebook.com/ads/library/?id={lib_id}",
            "media_type": media["media_type"],
            "media_thumbnail": media["media_thumbnail"],
            "media_url": media["media_url"],
        })
    return results


def build_url(keyword, country):
    q = urllib.parse.quote(keyword)
    return (
        "https://www.facebook.com/ads/library/"
        f"?active_status=active&ad_type=all&country={country}"
        f"&q={q}&search_type=keyword_unordered&media_type=all"
    )


def main():
    combos = [
        (niche, keyword, country)
        for niche, keyword in NICHES.items()
        for country in COUNTRIES
    ]
    total = len(combos)

    all_ads = []
    for i, (niche, keyword, country) in enumerate(combos, start=1):
        # Línea parseable por el backend Node para la barra de progreso del
        # dashboard (ver web/server/index.js). No quitar el prefijo PROGRESS.
        print("PROGRESS " + json.dumps({
            "step": i, "total": total, "niche": niche, "country": country, "keyword": keyword,
        }))
        url = build_url(keyword, country)
        print(f"[{niche}/{country}] buscando: {keyword}")
        try:
            page = StealthyFetcher.fetch(url, headless=True, network_idle=True)
        except Exception as e:
            print(f"  ERROR: {e}")
            continue
        ads = extract_ads(page.html_content, niche, country, keyword)
        print(f"  -> {len(ads)} anuncios con fecha detectada")
        all_ads.extend(ads)
        time.sleep(random.uniform(3, 6))

    seen = set()
    unique_ads = []
    for ad in all_ads:
        if ad["library_id"] in seen:
            continue
        seen.add(ad["library_id"])
        unique_ads.append(ad)

    unique_ads.sort(key=lambda a: a["days_active"], reverse=True)

    out_path = Path(__file__).parent / "winning_products_report.csv"
    fieldnames = list(unique_ads[0].keys()) if unique_ads else []
    with out_path.open("w", newline="", encoding="utf-8-sig") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(unique_ads)

    print(f"\nTotal anuncios únicos: {len(unique_ads)}")
    print(f"Reporte guardado en: {out_path.resolve()}")
    print("\nTop 15 por días activo:")
    for ad in unique_ads[:15]:
        print(
            f"  {ad['days_active']:>4}d | {ad['niche']:<11} {ad['country']} | "
            f"{ad['page_name']:<25} | {ad['ad_text'][:60]}"
        )


if __name__ == "__main__":
    main()

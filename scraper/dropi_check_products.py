"""
Cruza los candidatos de winning_products_filtered.csv contra el catálogo
real de Dropi para saber cuáles están disponibles, con qué proveedor,
a qué precio y con cuánto stock.

Arquitectura:
1. Descarga (una vez, con cache local) el catálogo completo de Dropi
   Chile — miles de productos con su nombre genérico real.
2. Fuzzy matching local (rapidfuzz): compara el término derivado de cada
   candidato contra todos los nombres del catálogo por similitud de texto,
   sin depender de que la búsqueda por keyword exacto de Dropi encuentre
   algo. Esto resuelve el problema de que las tiendas le ponen nombre de
   marca al producto en el anuncio (ej. "Tigus CyberPin"), que no coincide
   textualmente con el nombre genérico del proveedor en Dropi.
3. 100% local y gratis — sin APIs externas, sin cuotas, sin costo.

Requiere el archivo .env (ver .env.example) con DROPI_EMAIL / DROPI_PASSWORD.

Uso:
    python dropi_check_products.py
"""
import csv
import json
import os
import re
import sys
import time
from pathlib import Path
from urllib.parse import unquote

from curl_cffi import requests
from dotenv import load_dotenv
from playwright.sync_api import sync_playwright
from rapidfuzz import fuzz, process

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

BASE_DIR = Path(__file__).parent
load_dotenv(BASE_DIR / ".env")

EMAIL = os.environ.get("DROPI_EMAIL")
PASSWORD = os.environ.get("DROPI_PASSWORD")

IN_PATH = BASE_DIR / "winning_products_filtered.csv"
OUT_PATH = BASE_DIR / "dropi_availability.csv"
CATALOG_CACHE_PATH = BASE_DIR / "dropi_catalog_cache.json"

SEARCH_ENDPOINT = "https://api.dropi.cl/api/products/v4/index"

# Reutiliza el catálogo descargado si el cache tiene menos de 24h.
CATALOG_CACHE_MAX_AGE = 24 * 3600

# Umbral de similitud (0-100) para aceptar un match del fuzzy matching.
# Por debajo de esto se considera que no hay coincidencia real.
FUZZY_MATCH_THRESHOLD = 70

STOPWORDS = {
    "de", "del", "la", "el", "los", "las", "y", "con", "para", "en", "a",
    "un", "una", "por", "su", "sus",
}


def get_search_term(landing_url: str, ad_text: str) -> str:
    """Deriva un término de búsqueda a partir del slug /products/... """
    match = re.search(r"/products/([^/?]+)", landing_url)
    if match:
        slug = unquote(match.group(1))
        words = [w for w in re.split(r"[-_]", slug) if w and not w.isdigit()]
        words = [w for w in words if w.lower() not in STOPWORDS and w.isalpha()]
        if words:
            return " ".join(words)
    # fallback: primeras palabras del texto del anuncio
    words = re.findall(r"\w+", ad_text)[:4]
    return " ".join(words)


def login_and_get_token() -> str:
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        page = browser.new_page()

        captured = {}

        def on_response(response):
            auth = response.request.headers.get("x-authorization")
            if auth and "token" not in captured:
                captured["token"] = auth

        page.on("response", on_response)

        page.goto("https://app.dropi.cl/auth/login", wait_until="networkidle")
        page.click("#email")
        page.type("#email", EMAIL, delay=15)
        page.click("#password")
        page.type("#password", PASSWORD, delay=15)
        page.wait_for_function(
            """() => {
                const btns = [...document.querySelectorAll('button')];
                const b = btns.find(el => el.textContent.includes('Iniciar Sesión'));
                return b && !b.disabled;
            }""",
            timeout=10000,
        )
        page.get_by_role("button", name="Iniciar Sesión").click()
        page.wait_for_url(lambda url: "/auth/login" not in url, timeout=20000)

        # Disparar una navegación autenticada para forzar una request con el
        # header x-authorization y así capturarlo.
        page.get_by_text("Productos", exact=True).first.click()
        page.wait_for_timeout(800)
        page.get_by_text("Catálogo", exact=True).first.click()
        page.wait_for_load_state("networkidle", timeout=20000)
        page.wait_for_timeout(1500)

        browser.close()

        if "token" not in captured:
            raise RuntimeError("No se pudo capturar el token de sesión de Dropi.")
        return captured["token"]


def fetch_full_catalog(token: str) -> list[dict]:
    """Descarga el catálogo completo de Dropi Chile (paginado), usando
    cache local si está reciente para no repetir la descarga cada corrida.
    """
    if CATALOG_CACHE_PATH.exists():
        age = time.time() - CATALOG_CACHE_PATH.stat().st_mtime
        if age < CATALOG_CACHE_MAX_AGE:
            with CATALOG_CACHE_PATH.open(encoding="utf-8") as f:
                cached = json.load(f)
            print(f"Usando catálogo cacheado ({len(cached)} productos, "
                  f"{age / 3600:.1f}h de antigüedad).")
            return cached

    headers = {
        "x-authorization": token,
        "content-type": "application/json",
        "accept": "application/json, text/plain, */*",
        "referer": "https://app.dropi.cl/",
        "origin": "https://app.dropi.cl",
        "x-captcha-token": "",
    }

    catalog = []
    page_size = 100
    start = 0
    max_start = 50_000  # límite de seguridad para evitar un loop sin fin
    while start < max_start:
        payload = {
            "pageSize": page_size,
            "startData": start,
            "privated_product": False,
            "userVerified": False,
            "favorite": False,
            "with_collection": True,
            "get_stock": False,
            "no_count": True,
            "search_type": "simple",
            "keywords": "",
            "country": "CHILE",
        }
        resp = requests.post(
            SEARCH_ENDPOINT, json=payload, headers=headers, timeout=30,
            impersonate="chrome",
        )
        resp.raise_for_status()
        objects = resp.json().get("objects") or []
        if not objects:
            break

        for obj in objects:
            stock = sum(w.get("stock", 0) for w in (obj.get("warehouse_product") or []))
            catalog.append({
                "name": obj.get("name"),
                "provider": (obj.get("user") or {}).get("name"),
                "sale_price": obj.get("sale_price"),
                "suggested_price": obj.get("suggested_price"),
                "stock": stock,
            })

        print(f"  descargando catálogo... {len(catalog)} productos", end="\r")
        start += page_size
        # No cortar solo porque la página vino incompleta: la API de Dropi
        # no siempre llena pageSize aunque queden más resultados. Solo se
        # corta cuando una página viene realmente vacía.
        time.sleep(0.2)

    print(f"\nCatálogo descargado: {len(catalog)} productos.")
    with CATALOG_CACHE_PATH.open("w", encoding="utf-8") as f:
        json.dump(catalog, f, ensure_ascii=False)
    return catalog


def find_best_match(query: str, catalog_names_lower: list[str]) -> tuple[int, float] | None:
    """Busca el nombre del catálogo más parecido al término dado.

    Usa token_set_ratio (ignora orden y palabras extra, ideal cuando el
    nombre del catálogo es más largo/específico que el término derivado
    del anuncio) sobre texto en minúsculas — rapidfuzz es sensible a
    mayúsculas/minúsculas y el catálogo de Dropi viene en MAYÚSCULAS.

    Devuelve (índice_en_catalogo, score) o None si no supera el umbral.
    """
    if not query:
        return None
    result = process.extractOne(
        query.lower(), catalog_names_lower, scorer=fuzz.token_set_ratio
    )
    if result is None:
        return None
    _, score, idx = result
    if score < FUZZY_MATCH_THRESHOLD:
        return None
    return idx, score


def main():
    if not EMAIL or not PASSWORD:
        print("Falta DROPI_EMAIL / DROPI_PASSWORD en scraper/.env")
        sys.exit(1)

    if not IN_PATH.exists():
        print(f"No existe {IN_PATH}")
        sys.exit(1)

    with IN_PATH.open(encoding="utf-8-sig") as f:
        rows = list(csv.DictReader(f))

    print(f"{len(rows)} candidatos a verificar. Iniciando sesión en Dropi...")
    token = login_and_get_token()
    print("Sesión iniciada.")

    catalog = fetch_full_catalog(token)
    catalog_names_lower = [(c["name"] or "").lower() for c in catalog]

    print("Comparando cada candidato contra el catálogo (fuzzy matching local)...")

    # La cuenta conectada (app.dropi.cl) solo da acceso al catálogo de Chile.
    # Colombia/México/Perú son plataformas y cuentas separadas de Dropi que
    # este script no puede verificar todavía.
    VERIFIABLE_COUNTRIES = {"CL"}

    results = []
    skipped = 0
    for i, row in enumerate(rows, start=1):
        empty_fields = ("dropi_product_name", "dropi_provider", "dropi_sale_price",
                         "dropi_suggested_price", "dropi_stock")

        if row.get("country") not in VERIFIABLE_COUNTRIES:
            row["dropi_search_term"] = ""
            row["dropi_found"] = "no_verificable_pais"
            row["dropi_match_score"] = ""
            for k in empty_fields:
                row[k] = ""
            skipped += 1
            results.append(row)
            continue

        query = get_search_term(row.get("landing_url", ""), row.get("ad_text", ""))
        row["dropi_search_term"] = query

        match = find_best_match(query, catalog_names_lower)

        if match:
            idx, score = match
            product = catalog[idx]
            row["dropi_product_name"] = product["name"]
            row["dropi_provider"] = product["provider"]
            row["dropi_sale_price"] = product["sale_price"]
            row["dropi_suggested_price"] = product["suggested_price"]
            row["dropi_stock"] = product["stock"]
            row["dropi_match_score"] = round(score)
            row["dropi_found"] = True
            print(f"  [{i}/{len(rows)}] '{query}' -> match ({score:.0f}%): "
                  f"{product['name']} (${product['sale_price']}, stock {product['stock']})")
        else:
            row["dropi_found"] = False
            row["dropi_match_score"] = ""
            for k in empty_fields:
                row[k] = ""
            print(f"  [{i}/{len(rows)}] '{query}' -> sin coincidencia")

        results.append(row)

    fieldnames = list(results[0].keys())
    with OUT_PATH.open("w", newline="", encoding="utf-8-sig") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(results)

    found_count = sum(1 for r in results if r["dropi_found"] is True)
    checked = len(results) - skipped
    print(f"\n{found_count}/{checked} candidatos de Chile encontrados en Dropi.")
    print(f"{skipped} candidatos de otros países no se pudieron verificar "
          f"(requieren cuenta Dropi de ese país).")
    print(f"Guardado en: {OUT_PATH.resolve()}")


if __name__ == "__main__":
    main()

"""
Busca UN keyword en Facebook Ad Library bajo demanda (a diferencia de
adlibrary_winning_products.py, que recorre todos los nichos/países fijos).
Pensado para ser invocado desde el dashboard cuando el usuario pega un
producto que vio en Minea (u otra fuente) y quiere ver los anuncios activos
en Ad Library para ese término.

Reutiliza build_url/extract_ads de adlibrary_winning_products.py para no
duplicar el parsing del HTML de Ad Library.

Uso:
    python adlibrary_search_one.py "<keyword>" [country]

Imprime en stdout una lista JSON de anuncios (o {"error": "..."} en caso
de falla), ordenada por days_active descendente.
"""
import sys
import json

from adlibrary_winning_products import build_url, extract_ads
from scrapling.fetchers import StealthyFetcher

sys.stdout.reconfigure(encoding="utf-8", errors="replace")


def main():
    if len(sys.argv) < 2 or not sys.argv[1].strip():
        print(json.dumps({"error": "Falta el keyword a buscar."}))
        sys.exit(1)

    keyword = sys.argv[1].strip()
    country = sys.argv[2].strip().upper() if len(sys.argv) > 2 and sys.argv[2].strip() else "CL"

    url = build_url(keyword, country)
    try:
        page = StealthyFetcher.fetch(url, headless=True, network_idle=True)
    except Exception as e:
        print(json.dumps({"error": f"No se pudo consultar Ad Library: {e}"}))
        sys.exit(1)

    ads = extract_ads(page.html_content, "manual", country, keyword)
    ads.sort(key=lambda a: a["days_active"], reverse=True)
    print(json.dumps(ads, ensure_ascii=False))


if __name__ == "__main__":
    main()

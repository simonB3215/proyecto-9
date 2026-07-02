"""
Filtra winning_products_report.csv para quedarse solo con anuncios cuyo link
de destino apunta a una página de producto individual (contiene "/products/"
en la URL, típico de una tienda Shopify de un solo producto).

Esto elimina el ruido de marcas grandes, servicios (gimnasios, spas, clínicas)
y homepages genéricas que no son candidatos de dropshipping, dejando solo
tiendas que están corriendo un producto puntual — el patrón real de un
"producto ganador" en pago contra entrega.

Uso:
    python filter_products.py
"""
import csv
import sys
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

IN_PATH = Path(__file__).parent / "winning_products_report.csv"
OUT_PATH = Path(__file__).parent / "winning_products_filtered.csv"


def main():
    with IN_PATH.open(encoding="utf-8-sig") as f:
        rows = list(csv.DictReader(f))

    filtered = [r for r in rows if "/products/" in r["landing_url"].lower()]
    filtered.sort(key=lambda r: int(r["days_active"]), reverse=True)

    fieldnames = list(filtered[0].keys()) if filtered else []
    with OUT_PATH.open("w", newline="", encoding="utf-8-sig") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(filtered)

    print(f"{len(rows)} anuncios totales -> {len(filtered)} candidatos reales de producto único")
    print(f"Guardado en: {OUT_PATH.resolve()}")


if __name__ == "__main__":
    main()

"""
Prueba de login en Dropi (etapa 1). Solo confirma que las credenciales
funcionan y guarda una captura + el HTML del dashboard post-login para
poder mapear la UI real de búsqueda de productos (no la conocemos aún
porque está detrás de auth).

Requiere un archivo .env en esta misma carpeta (ver .env.example) con:
    DROPI_EMAIL=...
    DROPI_PASSWORD=...

Uso:
    python dropi_login_test.py
"""
import sys
import os
from pathlib import Path

from dotenv import load_dotenv
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

BASE_DIR = Path(__file__).parent
load_dotenv(BASE_DIR / ".env")

EMAIL = os.environ.get("DROPI_EMAIL")
PASSWORD = os.environ.get("DROPI_PASSWORD")

if not EMAIL or not PASSWORD:
    print("Falta DROPI_EMAIL / DROPI_PASSWORD en scraper/.env")
    print("Copia .env.example a .env y complétalo con tus credenciales reales.")
    sys.exit(1)


def dump_debug(page, tag):
    (BASE_DIR / f"dropi_debug_{tag}.html").write_text(page.content(), encoding="utf-8")
    page.screenshot(path=str(BASE_DIR / f"dropi_debug_{tag}.png"), full_page=True)


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        page = browser.new_page()
        page.goto("https://app.dropi.cl/auth/login", wait_until="networkidle")

        # Angular reactive forms a veces no detectan page.fill() como input real;
        # usamos click + type para disparar los eventos que activan el validador.
        page.click("#email")
        page.type("#email", EMAIL, delay=20)
        page.click("#password")
        page.type("#password", PASSWORD, delay=20)

        login_button = page.get_by_role("button", name="Iniciar Sesión")
        login_button.wait_for(state="visible", timeout=10000)

        # Esperar a que el botón deje de estar disabled (form válido).
        page.wait_for_function(
            """() => {
                const btns = [...document.querySelectorAll('button')];
                const b = btns.find(el => el.textContent.includes('Iniciar Sesión'));
                return b && !b.disabled;
            }""",
            timeout=10000,
        )

        login_button.click()

        # Esperar navegación O un mensaje de error (lo que ocurra primero).
        try:
            page.wait_for_url(lambda url: "/auth/login" not in url, timeout=15000)
        except Exception:
            pass

        page.wait_for_timeout(2000)

        current_url = page.url
        print("URL después del login:", current_url)

        if "/auth/login" in current_url:
            print("Sigue en la pantalla de login -> revisa dropi_debug_fail.png/.html")
            dump_debug(page, "fail")
            browser.close()
            sys.exit(1)

        print("Login exitoso.")
        page.screenshot(path=str(BASE_DIR / "dropi_login_result.png"), full_page=True)
        (BASE_DIR / "dropi_dashboard.html").write_text(page.content(), encoding="utf-8")
        print("Guardado: dropi_login_result.png, dropi_dashboard.html")

        browser.close()


if __name__ == "__main__":
    main()

# Radar COD — Dropshipping Pago Contra Entrega (CL/CO/MX/PE)

Documentación de todo lo construido: el modelo de negocio, el scraper de
productos ganadores, el dashboard, y la integración con Dropi.

## 1. Modelo de negocio (contexto)

Dropshipping con **Pago Contra Entrega** (el cliente paga cuando el pedido
llega a la puerta) en Chile, Colombia, México y Perú.

- **Shopify** — plataforma de la tienda.
- **Dropi** — único proveedor y operador logístico. Cada país tiene su
  propia plataforma/cuenta (`app.dropi.cl`, y equivalentes para CO/MX/PE)
  — no son intercambiables.
- **Facebook Ad Library** — usada en vez de Minea para detectar productos
  ganadores (pública, sin login, sin costo).

Reglas obligatorias de página de producto (de la guía base): Buyer Persona
definido → copy en metodología **AIDA** → plantilla Shrine Pro + fotos/GIFs
→ urgencia (stock limitado) → tabla comparativa ✅/❌ → reseñas con fotos →
margen real calculado antes de publicar.

## 2. Estructura del proyecto

```
scraper/
├── adlibrary_winning_products.py   # Scraper de Facebook Ad Library
├── filter_products.py              # Filtra el crudo a candidatos reales
├── dropi_check_products.py         # Cruza candidatos contra el catálogo Dropi
├── dropi_login_test.py             # Test aislado de login en Dropi
├── winning_products_report.csv     # Salida cruda del scraper (554+ filas)
├── winning_products_filtered.csv   # Candidatos filtrados (69 filas)
├── dropi_availability.csv          # Resultado del cruce con Dropi
├── .env / .env.example             # Credenciales Dropi (NO se sube a git)
├── .gitignore
├── requirements.txt                # Dependencias Python
├── app.py                          # [OBSOLETO] dashboard Streamlit, reemplazado por web/
└── web/
    ├── server/                     # Backend Express (API + trigger del scraper)
    │   └── index.js
    └── client/                     # Frontend React + Vite (el dashboard real)
        └── src/
            ├── App.jsx
            ├── api.js
            └── components/ (Sidebar, KpiCard, ProductsTable, MultiSelectGroup)
```

## 3. Pipeline de datos, paso a paso

```
Facebook Ad Library (pública)
        │  adlibrary_winning_products.py
        │  busca 7 nichos × 4 países = 28 combinaciones
        │  señal de "ganador" = días que el anuncio lleva activo
        ▼
winning_products_report.csv (crudo, ~550+ filas)
        │  filter_products.py
        │  se queda solo con landing_url que contiene "/products/"
        │  (descarta marcas grandes / servicios que no son dropshipping)
        ▼
winning_products_filtered.csv (candidatos reales, 69 filas)
        │  dropi_check_products.py
        │  login en Dropi + búsqueda del nombre de producto en el catálogo
        ▼
dropi_availability.csv (candidatos + disponibilidad/precio/stock real en Dropi)
        │
        ▼
Dashboard (web/) — visualiza winning_products_filtered.csv, con botón
para re-ejecutar el scraper
```

### 3.1 `adlibrary_winning_products.py`

- Usa `Scrapling` (navegador headless vía Playwright) para abrir búsquedas
  públicas de `facebook.com/ads/library` — no requiere login ni token de
  Meta (la API oficial de Ad Library exige verificación de identidad, así
  que en su lugar se renderiza la página pública).
- Nichos buscados: `accesorios, belleza, hogar, gadgets, mascotas, fitness,
  bebes`. Países: `CL, CO, MX, PE`.
- Extrae por cada anuncio: página anunciante, texto, fecha de inicio
  ("Started running on..."), link de destino, y calcula `days_active`
  (días desde que arrancó el anuncio — proxy estándar de rentabilidad: si
  no se pausa, probablemente vende).
- Uso: `python adlibrary_winning_products.py` → genera/actualiza
  `winning_products_report.csv`.

### 3.2 `filter_products.py`

- Lee `winning_products_report.csv` y se queda solo con filas cuyo
  `landing_url` contiene `/products/` (patrón de página de producto único
  de Shopify) — así se descartan marcas grandes, servicios (gimnasios,
  spas) y homepages genéricas que no son candidatos de dropshipping.
- Uso: `python filter_products.py` → genera `winning_products_filtered.csv`,
  ordenado por `days_active` descendente.

### 3.3 `dropi_check_products.py`

- Cruza cada fila de `winning_products_filtered.csv` contra el catálogo
  real de Dropi (Chile).
- **Cómo funciona técnicamente:**
  1. Inicia sesión una vez en `app.dropi.cl` con Playwright (headless),
     capturando el token de sesión (`x-authorization: Bearer ...`) — el
     token vive solo en memoria durante la ejecución, nunca se imprime ni
     se guarda en disco.
  2. Con ese token, llama directo a la API interna de Dropi
     (`POST https://api.dropi.cl/api/products/v4/index`) por cada
     candidato — mucho más rápido que repetir la búsqueda en la UI.
  3. Usa `curl_cffi` (no `requests` estándar) porque la API de Dropi está
     detrás de un WAF que bloquea con 403 a clientes HTTP que no imitan el
     fingerprint TLS de un navegador real.
  4. **Catálogo completo + fuzzy matching local (sin APIs externas):** en
     vez de depender de que el buscador de Dropi encuentre el término
     exacto, el script descarga una vez el catálogo completo de Dropi
     Chile (~17.800 productos, función `fetch_full_catalog()`, cacheado
     24h en `dropi_catalog_cache.json` para no repetir la descarga en
     cada corrida) y compara localmente cada candidato contra todos los
     nombres del catálogo usando `rapidfuzz` (`token_set_ratio`, insensible
     a mayúsculas y al orden/palabras extra). Esto resuelve el problema de
     que las tiendas le ponen nombre de marca al producto en el anuncio
     (ej. "Tigus CyberPin"), que no coincide textualmente con el nombre
     genérico del proveedor en Dropi (ej. "Pin Inteligente LED") — el
     fuzzy matching encuentra la similitud aunque el texto no sea idéntico.
     Umbral de aceptación: `FUZZY_MATCH_THRESHOLD = 70` (0-100); por debajo
     se considera que no hay coincidencia real, para evitar falsos
     positivos con productos genéricos no relacionados. **100% local y
     gratis** — sin cuentas ni API keys adicionales.
- **Limitación de cobertura:** solo verifica candidatos con `country=CL`,
  porque Colombia/México/Perú son plataformas y cuentas Dropi separadas
  que esta cuenta no tiene acceso. Esas filas quedan marcadas
  `dropi_found = no_verificable_pais` (no como "no encontrado", sería
  incorrecto).
- Requiere `scraper/.env` con `DROPI_EMAIL` y `DROPI_PASSWORD` (ver
  `.env.example`). **Nunca se debe pegar la contraseña en un chat/IA** —
  se crea el archivo directamente en el editor.
- Uso: `python dropi_check_products.py` → genera `dropi_availability.csv`.
  La primera corrida tarda unos minutos (descarga el catálogo completo);
  las siguientes son rápidas mientras el cache tenga menos de 24h.

### 3.4 `dropi_login_test.py`

Script aislado de diagnóstico: solo confirma que el login funciona y
guarda una captura del dashboard post-login. Útil si `dropi_check_products.py`
falla en el paso de login para aislar el problema.

## 4. Dashboard (`web/`)

Reemplaza una versión anterior hecha en Streamlit (`app.py`, obsoleta) —
se migró a **Node/Express + React/Vite** a pedido explícito.

- **Backend** (`web/server/index.js`):
  - `GET /api/products` — lee `winning_products_filtered.csv` y lo
    devuelve como JSON.
  - `POST /api/run-scraper` — ejecuta `adlibrary_winning_products.py`
    seguido de `filter_products.py` vía `child_process`.
- **Frontend** (`web/client/`):
  - Título "Radar COD | Productos Ganadores", layout ancho.
  - Sidebar: botón "▶ Ejecutar Scraper" + filtros multiselect de País y
    Nicho (poblados dinámicamente desde el CSV).
  - Panel principal: 3 KPIs (total de productos, país con más anuncios,
    nicho dominante) + tabla ordenable (por defecto por `days_active`
    descendente) con columnas de URL renderizadas como "Ver Link 🔗".
  - `vite.config.js` tiene proxy `/api` → `http://localhost:3001`.

### Cómo levantarlo

```bash
# Terminal 1 — backend
cd scraper/web/server
npm install   # solo la primera vez
npm start

# Terminal 2 — frontend
cd scraper/web/client
npm install   # solo la primera vez
npm run dev
```

Abrir **`http://localhost:5173`** (usar `localhost`, no `127.0.0.1` — en
esta máquina el servidor de Vite solo respondió por esa vía en las
pruebas, por un mismatch IPv4/IPv6 del loopback de Windows).

Si ves `ECONNREFUSED` en la consola al hacer clic en "Ejecutar Scraper",
significa que el backend (puerto 3001) no está corriendo — hace falta la
Terminal 1 además de la Terminal 2.

Es un dashboard **local**, pensado para un solo usuario en su propia
máquina. `localhost` no es accesible desde otros dispositivos de la red;
eso requeriría cambios adicionales (`host: '0.0.0.0'`) no implementados
por decisión explícita (no se necesitaba acceso remoto).

## 5. Instalación completa desde cero

```bash
# Dependencias Python (scraping + Dropi)
cd scraper
python -m pip install -r requirements.txt
python -m scrapling install     # descarga el navegador headless (Chromium)

# Dependencias Node (dashboard)
cd web/server && npm install
cd ../client && npm install

# Credenciales Dropi
cd ../..
cp .env.example .env
# editar .env con el email/contraseña reales de Dropi
```

## 6. Seguridad — lecciones aplicadas

- Las credenciales de Dropi **nunca se piden ni se pegan en el chat**; el
  usuario las escribe directamente en `scraper/.env` (excluido de git vía
  `.gitignore`).
- El token de sesión de Dropi se mantiene solo en memoria durante la
  ejecución del script — no se persiste en disco ni se imprime.
- **Incidente registrado:** en una iteración temprana de depuración, un
  bug de redacción (buscaba el header `authorization` pero el real era
  `x-authorization`) causó que un token de sesión completo se imprimiera
  en un output de diagnóstico. Era de corta duración (~4h de validez) y
  se recomendó cerrar sesión en Dropi como precaución. El código de
  producción (`dropi_check_products.py`) nunca expone el token.

## 7. Hallazgos de negocio hasta ahora

- Nicho **hogar** (organizadores de cocina, escurridores, dispensadores)
  aparece repetidamente como validado en múltiples tiendas de CL/CO/PE —
  más que un producto aislado, es un nicho completo con demanda probada.
- De los candidatos de Chile, **14 están confirmados con stock real en
  Dropi** (subió de 9 a 14 tras incorporar fuzzy matching local contra el
  catálogo completo), incluyendo Organizador de 2 Niveles Cocina
  ($11.000, stock 1000), Estante Ajustable para Lavaplatos ($1.725,
  stock 16), Dispensador de Papel Corta Fácil ($4.550, stock 8), y
  Airtag Localizador GPS Rastreador ($5.990, stock 167) — candidatos
  directos para la próxima tienda.

## 8. Próximos pasos pendientes

1. Revisar manualmente los candidatos que no matchearon en Dropi con
   términos de búsqueda alternativos (posible falso negativo por nombre
   de marca).
2. Si se decide operar en Colombia/México/Perú, crear cuentas Dropi en
   esas plataformas para poder verificar los 37 candidatos pendientes.
3. Calcular margen real (con la calculadora de precios de Dropi) sobre
   los 9 productos confirmados antes de importarlos a Shopify.
4. Aplicar el copy AIDA + reglas de página de producto (Shrine Pro,
   urgencia, tabla comparativa, social proof) al producto elegido.

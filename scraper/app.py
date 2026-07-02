"""
Radar COD | Productos Ganadores

Dashboard local sobre los candidatos a producto ganador extraídos de
Facebook Ad Library. Lee winning_products_filtered.csv (generado por
filter_products.py a partir de la salida de adlibrary_winning_products.py)
y permite re-ejecutar el scraper desde la UI.
"""
import subprocess
import sys
from pathlib import Path

import pandas as pd
import streamlit as st

BASE_DIR = Path(__file__).parent
CSV_PATH = BASE_DIR / "winning_products_filtered.csv"
SCRAPER_SCRIPT = BASE_DIR / "adlibrary_winning_products.py"
FILTER_SCRIPT = BASE_DIR / "filter_products.py"

st.set_page_config(page_title="Radar COD | Productos Ganadores", layout="wide")


@st.cache_data
def load_data(path: Path) -> pd.DataFrame:
    df = pd.read_csv(path, encoding="utf-8-sig")
    df["days_active"] = pd.to_numeric(df["days_active"], errors="coerce")
    return df


def url_columns(df: pd.DataFrame) -> list[str]:
    """Detecta columnas cuyo contenido son mayormente URLs http(s)."""
    cols = []
    for col in df.columns:
        sample = df[col].dropna().astype(str)
        if sample.empty:
            continue
        if sample.str.startswith(("http://", "https://")).mean() > 0.5:
            cols.append(col)
    return cols


def run_scraper():
    with st.spinner("Buscando anuncios en Facebook Ad Library... esto puede tardar varios minutos."):
        try:
            subprocess.run(
                [sys.executable, str(SCRAPER_SCRIPT)],
                cwd=BASE_DIR, check=True, capture_output=True, text=True,
            )
            subprocess.run(
                [sys.executable, str(FILTER_SCRIPT)],
                cwd=BASE_DIR, check=True, capture_output=True, text=True,
            )
        except FileNotFoundError as e:
            st.sidebar.error(f"No se encontró el script: {e}")
            return
        except subprocess.CalledProcessError as e:
            detail = e.stderr or e.stdout or "sin detalle"
            st.sidebar.error(f"El scraper falló:\n\n{detail}")
            return

    st.cache_data.clear()
    st.sidebar.success("Scraper terminado. Datos actualizados.")
    st.rerun()


st.title("📡 Radar COD | Productos Ganadores")

with st.sidebar:
    st.header("Controles")
    if st.button("▶ Ejecutar Scraper", use_container_width=True):
        run_scraper()
    st.divider()
    st.header("Filtros")

if not CSV_PATH.exists():
    st.warning(
        "Todavía no existe `winning_products_filtered.csv` en este directorio. "
        "Corre el scraper con el botón de la izquierda para generarlo."
    )
    st.stop()

try:
    df = load_data(CSV_PATH)
except Exception as e:
    st.error(f"No se pudo leer el CSV: {e}")
    st.stop()

if df.empty:
    st.info("El CSV existe pero no tiene filas todavía. Corre el scraper de nuevo.")
    st.stop()

with st.sidebar:
    paises = sorted(df["country"].dropna().unique())
    nichos = sorted(df["niche"].dropna().unique())
    pais_sel = st.multiselect("País", paises, default=paises)
    nicho_sel = st.multiselect("Nicho", nichos, default=nichos)

df_filtered = df[df["country"].isin(pais_sel) & df["niche"].isin(nicho_sel)]
df_filtered = df_filtered.sort_values("days_active", ascending=False)

col1, col2, col3 = st.columns(3)
col1.metric("Total de productos", len(df_filtered))

if not df_filtered.empty:
    pais_top = df_filtered["country"].value_counts().idxmax()
    nicho_top = df_filtered["niche"].value_counts().idxmax()
else:
    pais_top = "—"
    nicho_top = "—"

col2.metric("País con más anuncios", pais_top)
col3.metric("Nicho dominante", nicho_top)

st.divider()

if df_filtered.empty:
    st.info("Ningún producto coincide con los filtros seleccionados.")
else:
    column_config = {
        col: st.column_config.LinkColumn(col, display_text="Ver Link 🔗")
        for col in url_columns(df_filtered)
    }
    st.dataframe(
        df_filtered,
        column_config=column_config,
        use_container_width=True,
        hide_index=True,
    )

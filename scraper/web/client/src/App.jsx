import { useEffect, useMemo, useState } from "react";
import Sidebar from "./components/Sidebar";
import KpiCard from "./components/KpiCard";
import ProductsTable from "./components/ProductsTable";
import SalesKitModal from "./components/SalesKitModal";
import DropiSearch from "./components/DropiSearch";
import { fetchProducts, runScraper, getScraperStatus } from "./api";
import "./App.css";

function topValue(rows, key) {
  if (!rows.length) return "—";
  const counts = {};
  for (const r of rows) {
    counts[r[key]] = (counts[r[key]] || 0) + 1;
  }
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
}

export default function App() {
  const [rows, setRows] = useState([]);
  const [loadError, setLoadError] = useState(null);
  const [loading, setLoading] = useState(true);

  const [selectedCountries, setSelectedCountries] = useState([]);
  const [selectedNiches, setSelectedNiches] = useState([]);

  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState(null);
  const [scraperStatus, setScraperStatus] = useState(null);

  const [selectedProduct, setSelectedProduct] = useState(null);

  async function loadData() {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await fetchProducts();
      setRows(data);
      setSelectedCountries([...new Set(data.map((r) => r.country))].sort());
      setSelectedNiches([...new Set(data.map((r) => r.niche))].sort());
    } catch (err) {
      setLoadError(err.message);
      setRows([]);
    } finally {
      setLoading(false);
    }
  }

  function pollScraperStatus() {
    const interval = setInterval(async () => {
      const status = await getScraperStatus();
      setScraperStatus(status);
      if (!status.running) {
        clearInterval(interval);
        setRunning(false);
        if (status.phase === "error") {
          setRunError(status.error);
        } else if (status.phase === "done") {
          await loadData();
        }
      }
    }, 1000);
    return interval;
  }

  useEffect(() => {
    loadData();
    // Si el dashboard se recarga mientras el scraper sigue corriendo en el
    // backend, retoma el polling en vez de perder el progreso.
    getScraperStatus().then((status) => {
      if (status.running) {
        setRunning(true);
        setScraperStatus(status);
        pollScraperStatus();
      }
    });
  }, []);

  async function handleRunScraper() {
    setRunning(true);
    setRunError(null);
    setScraperStatus(null);
    try {
      await runScraper();
    } catch (err) {
      setRunError(err.message);
      setRunning(false);
      return;
    }
    pollScraperStatus();
  }

  const allCountries = useMemo(
    () => [...new Set(rows.map((r) => r.country))].sort(),
    [rows]
  );
  const allNiches = useMemo(
    () => [...new Set(rows.map((r) => r.niche))].sort(),
    [rows]
  );

  const filteredRows = useMemo(
    () =>
      rows.filter(
        (r) =>
          selectedCountries.includes(r.country) &&
          selectedNiches.includes(r.niche)
      ),
    [rows, selectedCountries, selectedNiches]
  );

  const topCountry = useMemo(() => topValue(filteredRows, "country"), [filteredRows]);
  const topNiche = useMemo(() => topValue(filteredRows, "niche"), [filteredRows]);

  return (
    <div className="layout">
      <Sidebar
        countries={allCountries}
        niches={allNiches}
        selectedCountries={selectedCountries}
        selectedNiches={selectedNiches}
        onCountriesChange={setSelectedCountries}
        onNichesChange={setSelectedNiches}
        onRunScraper={handleRunScraper}
        running={running}
        runError={runError}
        scraperStatus={scraperStatus}
      />

      <main className="main-panel">
        <h1>📡 Radar COD | Productos Ganadores</h1>

        <DropiSearch onPrepareShopify={setSelectedProduct} />

        {loading && <p>Cargando...</p>}

        {!loading && loadError && (
          <div className="warning-box">
            Todavía no existe <code>winning_products_filtered.csv</code> en
            este directorio. Corre el scraper con el botón de la izquierda
            para generarlo.
            <br />
            <small>{loadError}</small>
          </div>
        )}

        {!loading && !loadError && (
          <>
            <div className="kpi-row">
              <KpiCard label="Total de productos" value={filteredRows.length} />
              <KpiCard label="País con más anuncios" value={topCountry} />
              <KpiCard label="Nicho dominante" value={topNiche} />
            </div>

            <ProductsTable
              rows={filteredRows}
              onPrepareShopify={setSelectedProduct}
            />
          </>
        )}
      </main>

      {selectedProduct && (
        <SalesKitModal
          product={selectedProduct}
          onClose={() => setSelectedProduct(null)}
        />
      )}
    </div>
  );
}

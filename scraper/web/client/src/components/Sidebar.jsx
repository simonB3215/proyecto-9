import MultiSelectGroup from "./MultiSelectGroup";

function phaseLabel(status) {
  if (!status) return "Iniciando...";
  if (status.phase === "adlibrary") {
    const where = [status.niche, status.country].filter(Boolean).join(" / ");
    return where ? `Buscando: ${where}` : "Buscando en Ad Library...";
  }
  if (status.phase === "filter") return "Filtrando candidatos...";
  return "Procesando...";
}

export default function Sidebar({
  countries,
  niches,
  selectedCountries,
  selectedNiches,
  onCountriesChange,
  onNichesChange,
  onRunScraper,
  running,
  runError,
  scraperStatus,
}) {
  const pct =
    scraperStatus && scraperStatus.total
      ? Math.min(100, Math.round((scraperStatus.step / scraperStatus.total) * 100))
      : 0;

  return (
    <aside className="sidebar">
      <h2>Controles</h2>
      <button className="run-button" onClick={onRunScraper} disabled={running}>
        {running ? "Ejecutando..." : "▶ Ejecutar Scraper"}
      </button>

      {running && (
        <div className="scraper-progress">
          <div className="scraper-progress-bar">
            <div className="scraper-progress-fill" style={{ width: `${pct}%` }} />
          </div>
          <p className="scraper-progress-label">
            {phaseLabel(scraperStatus)}
            {scraperStatus?.total ? ` (${scraperStatus.step}/${scraperStatus.total})` : ""}
          </p>
        </div>
      )}

      {runError && <p className="error-text">{runError}</p>}

      <hr />

      <h2>Filtros</h2>
      <MultiSelectGroup
        label="País"
        options={countries}
        selected={selectedCountries}
        onChange={onCountriesChange}
      />
      <MultiSelectGroup
        label="Nicho"
        options={niches}
        selected={selectedNiches}
        onChange={onNichesChange}
      />
    </aside>
  );
}

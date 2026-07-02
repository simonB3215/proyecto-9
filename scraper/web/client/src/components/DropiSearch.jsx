import { useState } from "react";
import { searchAdLibrary } from "../api";

const COUNTRIES = ["CL", "CO", "MX", "PE"];

function isMatchReady(ad) {
  return (
    ad.dropi_found &&
    Number(ad.dropi_match_score) >= 70 &&
    Number(ad.dropi_stock) >= 50
  );
}

function toKitProduct(ad) {
  return {
    dropi_product_name: ad.dropi_product_name,
    dropi_stock: ad.dropi_stock,
    dropi_match_score: ad.dropi_match_score,
    dropi_found: "True",
  };
}

export default function DropiSearch({ onPrepareShopify }) {
  const [keyword, setKeyword] = useState("");
  const [country, setCountry] = useState("CL");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [ads, setAds] = useState(null);
  const [failedThumbs, setFailedThumbs] = useState(new Set());

  function markThumbFailed(libraryId) {
    setFailedThumbs((prev) => new Set(prev).add(libraryId));
  }

  async function handleSearch(e) {
    e.preventDefault();
    if (!keyword.trim()) return;
    setLoading(true);
    setError(null);
    setAds(null);
    try {
      const data = await searchAdLibrary(keyword.trim(), country);
      setAds(data.ads);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="dropi-search">
      <h2>🔍 Buscar en Facebook Ad Library</h2>
      <p className="dropi-search-hint">
        Igual que Minea: busca un keyword en Ad Library (anuncios activos) y
        cada resultado se cruza automáticamente contra el catálogo de Dropi.
      </p>
      <form className="dropi-search-form" onSubmit={handleSearch}>
        <input
          type="text"
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          placeholder="Ej: pack pastillas limpia lavadora"
          className="dropi-search-input"
        />
        <select
          value={country}
          onChange={(e) => setCountry(e.target.value)}
          className="dropi-search-country"
        >
          {COUNTRIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <button type="submit" className="run-button" disabled={loading}>
          {loading ? "Buscando..." : "Buscar"}
        </button>
      </form>

      {loading && (
        <p className="dropi-search-hint">
          Consultando Ad Library en vivo (puede tardar 10-20s)...
        </p>
      )}

      {error && <p className="error-text">{error}</p>}

      {ads && ads.length === 0 && (
        <p className="empty-state">
          Sin anuncios activos para ese keyword en {country}.
        </p>
      )}

      {ads && ads.length > 0 && (
        <ul className="dropi-search-results">
          {ads.map((ad) => (
            <li key={ad.library_id} className="dropi-search-result">
              {ad.media_thumbnail && !failedThumbs.has(ad.library_id) ? (
                <a
                  href={ad.ad_library_link}
                  target="_blank"
                  rel="noreferrer"
                  className="dropi-search-thumb-wrapper"
                >
                  <img
                    src={ad.media_thumbnail}
                    alt={ad.page_name}
                    className="dropi-search-thumb"
                    onError={() => markThumbFailed(ad.library_id)}
                  />
                  {ad.media_type === "video" && (
                    <span className="dropi-search-thumb-play">▶</span>
                  )}
                </a>
              ) : (
                <a
                  href={ad.ad_library_link}
                  target="_blank"
                  rel="noreferrer"
                  className="dropi-search-thumb dropi-search-thumb-empty"
                  title={
                    failedThumbs.has(ad.library_id)
                      ? "La miniatura fue bloqueada por el navegador (adblocker/tracking protection) — clic para ver el anuncio real"
                      : "Sin miniatura — clic para ver el anuncio"
                  }
                >
                  {failedThumbs.has(ad.library_id) ? "🚫" : "🔗"}
                </a>
              )}
              <div className="dropi-search-result-info">
                <strong>{ad.page_name || "(sin nombre)"}</strong>
                {isMatchReady(ad) && (
                  <span className="match-badge">✅ MATCH LISTO</span>
                )}
                <div className="dropi-search-result-meta">
                  {ad.days_active} días activo · {ad.country}
                  {ad.variant_count > 1 && ` · ${ad.variant_count} copias del mismo anuncio`}{" "}
                  · {ad.ad_text?.slice(0, 100) || "sin texto"}...
                </div>
                {ad.dropi_found ? (
                  <div className="dropi-search-result-meta">
                    Dropi: {ad.dropi_product_name} · score{" "}
                    {ad.dropi_match_score}% · stock {ad.dropi_stock}
                  </div>
                ) : (
                  <div className="dropi-search-result-meta">
                    Sin coincidencia en Dropi
                  </div>
                )}
                <a
                  href={ad.ad_library_link}
                  target="_blank"
                  rel="noreferrer"
                  className="dropi-search-result-link"
                >
                  Ver anuncio en Ad Library 🔗
                </a>
              </div>
              {isMatchReady(ad) && (
                <button
                  className="prepare-shopify-button"
                  type="button"
                  onClick={() => onPrepareShopify(toKitProduct(ad))}
                >
                  🛒 Preparar Shopify
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

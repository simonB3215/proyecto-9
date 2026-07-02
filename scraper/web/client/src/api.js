const BASE = "/api";

export async function fetchProducts() {
  const res = await fetch(`${BASE}/products`);
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || "No se pudo cargar el CSV");
  }
  return data.rows;
}

export async function runScraper() {
  const res = await fetch(`${BASE}/run-scraper`, { method: "POST" });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || "El scraper falló");
  }
  return data;
}

export async function getScraperStatus() {
  const res = await fetch(`${BASE}/run-scraper/status`);
  return res.json();
}

export async function searchAdLibrary(keyword, country) {
  const params = new URLSearchParams({ keyword, country });
  const res = await fetch(`${BASE}/search-adlibrary?${params}`);
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || "La búsqueda en Ad Library falló");
  }
  return data;
}

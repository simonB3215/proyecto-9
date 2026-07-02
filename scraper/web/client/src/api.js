const BASE = "/api";
const API_KEY = import.meta.env.VITE_API_KEY || "";

function getHeaders() {
  const headers = { "Content-Type": "application/json" };
  if (API_KEY) {
    headers.Authorization = `Bearer ${API_KEY}`;
  }
  return headers;
}

export async function fetchProducts() {
  const res = await fetch(`${BASE}/products`, { headers: getHeaders() });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || "No se pudo cargar el CSV");
  }
  return data.rows;
}

export async function runScraper() {
  const res = await fetch(`${BASE}/run-scraper`, {
    method: "POST",
    headers: getHeaders(),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || "El scraper falló");
  }
  return data;
}

export async function getScraperStatus() {
  const res = await fetch(`${BASE}/run-scraper/status`, { headers: getHeaders() });
  return res.json();
}

export async function searchAdLibrary(keyword, country) {
  const params = new URLSearchParams({ keyword, country });
  const res = await fetch(`${BASE}/search-adlibrary?${params}`, { headers: getHeaders() });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || "La búsqueda en Ad Library falló");
  }
  return data;
}

import express from "express";
import cors from "cors";
import rateLimit from "express-rate-limit";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { createInterface } from "node:readline";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "csv-parse/sync";
import { extract, token_set_ratio } from "fuzzball";

const execFileAsync = promisify(execFile);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// server/ -> web/ -> scraper/  (donde viven el CSV y los scripts de Python)
const SCRAPER_DIR = path.resolve(__dirname, "..", "..");
const FILTERED_CSV_PATH = path.join(SCRAPER_DIR, "winning_products_filtered.csv");
const DROPI_CSV_PATH = path.join(SCRAPER_DIR, "dropi_availability.csv");
const CATALOG_CACHE_PATH = path.join(SCRAPER_DIR, "dropi_catalog_cache.json");
const SCRAPER_SCRIPT = path.join(SCRAPER_DIR, "adlibrary_winning_products.py");
const ADLIBRARY_SEARCH_SCRIPT = path.join(SCRAPER_DIR, "adlibrary_search_one.py");
const FILTER_SCRIPT = path.join(SCRAPER_DIR, "filter_products.py");

// Mismo umbral que dropi_check_products.py (FUZZY_MATCH_THRESHOLD).
const FUZZY_MATCH_THRESHOLD = 70;

// Igual que STOPWORDS/get_search_term en dropi_check_products.py — deriva
// un término de búsqueda a partir del slug de la landing page, o si no hay
// slug útil, de las primeras palabras del texto del anuncio.
const STOPWORDS = new Set([
  "de", "del", "la", "el", "los", "las", "y", "con", "para", "en", "a",
  "un", "una", "por", "su", "sus",
]);

// Facebook Ad Library suele mostrar la MISMA creatividad publicada varias
// veces como anuncios separados (cada uno con su propio library_id) — los
// anunciantes duplican el ad set para que el algoritmo pruebe distintas
// audiencias/ubicaciones. Se agrupan por landing_url + texto para quedarnos
// con un solo resultado por creatividad real (el de mayor days_active),
// marcando cuántas copias existen.
function dedupeAdsByCreative(ads) {
  const groups = new Map();
  for (const ad of ads) {
    const key = ad.landing_url || `${ad.page_name}::${(ad.ad_text || "").slice(0, 80)}`;
    const existing = groups.get(key);
    if (!existing || ad.days_active > existing.days_active) {
      groups.set(key, ad);
    }
  }
  const counts = new Map();
  for (const ad of ads) {
    const key = ad.landing_url || `${ad.page_name}::${(ad.ad_text || "").slice(0, 80)}`;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return [...groups.entries()]
    .map(([key, ad]) => ({ ...ad, variant_count: counts.get(key) }))
    .sort((a, b) => b.days_active - a.days_active);
}

function deriveSearchTerm(landingUrl, adText) {
  const match = /\/products\/([^/?]+)/.exec(landingUrl || "");
  if (match) {
    let slug;
    try {
      slug = decodeURIComponent(match[1]);
    } catch {
      slug = match[1];
    }
    const words = slug
      .split(/[-_]/)
      .filter((w) => w && !/^\d+$/.test(w))
      .filter((w) => !STOPWORDS.has(w.toLowerCase()) && /^[a-zA-ZÀ-ſ]+$/.test(w));
    if (words.length) return words.join(" ");
  }
  const words = (adText || "").match(/\w+/g) || [];
  return words.slice(0, 4).join(" ");
}

let catalogCache = null;
async function loadCatalog() {
  if (catalogCache) return catalogCache;
  const raw = await readFile(CATALOG_CACHE_PATH, "utf-8");
  catalogCache = JSON.parse(raw);
  return catalogCache;
}

// Solo la cuenta de Dropi Chile está conectada (ver dropi_check_products.py).
const VERIFIABLE_COUNTRIES = new Set(["CL"]);

const PORT = process.env.PORT || 3001;
const PYTHON_BIN = process.env.PYTHON_BIN || "python";
const API_KEY = process.env.API_KEY;
const ALLOWED_ORIGINS = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(",")
  : ["http://localhost:3000", "http://localhost:5173"];

const app = express();

app.use(cors({
  origin: ALLOWED_ORIGINS,
  credentials: true,
  optionsSuccessStatus: 200,
}));
app.use(express.json());

function authenticateRequest(req, res, next) {
  if (!API_KEY) {
    return next();
  }
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : authHeader;

  if (!token || token !== API_KEY) {
    return res.status(401).json({ error: "Unauthorized", message: "API key inválida o faltante" });
  }
  next();
}

const scraperLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 1,
  message: "Solo se permite 1 ejecución del scraper por hora",
  standardHeaders: true,
  legacyHeaders: false,
});

const searchLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  message: "Máximo 20 búsquedas por minuto",
  standardHeaders: true,
  legacyHeaders: false,
});

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, timestamp: new Date().toISOString() });
});

app.get("/api/products", async (_req, res) => {
  // dropi_availability.csv es un superset de winning_products_filtered.csv
  // (mismas columnas + dropi_product_name, dropi_sale_price, dropi_stock,
  // dropi_match_score, etc.) — se prioriza si ya existe.
  const csvPath = existsSync(DROPI_CSV_PATH) ? DROPI_CSV_PATH : FILTERED_CSV_PATH;

  if (!existsSync(csvPath)) {
    return res.status(404).json({
      error: "csv_not_found",
      message:
        "Todavía no existe winning_products_filtered.csv. Corre el scraper primero.",
    });
  }

  try {
    const raw = await readFile(csvPath, "utf-8");
    const records = parse(raw, {
      columns: true,
      skip_empty_lines: true,
      bom: true,
    });
    res.json({ rows: records });
  } catch (err) {
    res.status(500).json({ error: "csv_read_failed", message: err.message });
  }
});

app.get("/api/search-adlibrary", searchLimiter, async (req, res) => {
  const keyword = (req.query.keyword || "").toString().trim();
  const country = ((req.query.country || "CL").toString().trim() || "CL").toUpperCase();

  if (!keyword) {
    return res.status(400).json({ error: "missing_keyword", message: "Falta el parámetro keyword." });
  }

  let ads;
  try {
    const { stdout } = await execFileAsync(
      PYTHON_BIN,
      [ADLIBRARY_SEARCH_SCRIPT, keyword, country],
      { cwd: SCRAPER_DIR, maxBuffer: 1024 * 1024 * 20, timeout: 90_000 }
    );
    const parsed = JSON.parse(stdout);
    if (parsed && parsed.error) {
      return res.status(502).json({ error: "adlibrary_failed", message: parsed.error });
    }
    ads = dedupeAdsByCreative(parsed);
  } catch (err) {
    return res.status(500).json({
      error: "adlibrary_failed",
      message: err.stderr || err.stdout || err.message,
    });
  }

  // Cruza cada anuncio contra el catálogo de Dropi, igual que
  // dropi_check_products.py hace en batch para el CSV completo.
  let catalog = [];
  let namesLower = [];
  if (existsSync(CATALOG_CACHE_PATH) && VERIFIABLE_COUNTRIES.has(country)) {
    catalog = await loadCatalog();
    namesLower = catalog.map((p) => (p.name || "").toLowerCase());
  }

  const enrichedAds = ads.map((ad) => {
    if (!catalog.length) {
      return { ...ad, dropi_search_term: "", dropi_found: false };
    }
    const term = deriveSearchTerm(ad.landing_url, ad.ad_text);
    const results = extract(term.toLowerCase(), namesLower, {
      scorer: token_set_ratio,
      returnObjects: false,
    });
    const best = results[0];
    if (best && best[1] >= FUZZY_MATCH_THRESHOLD) {
      const [, score, idx] = best;
      const product = catalog[idx];
      return {
        ...ad,
        dropi_search_term: term,
        dropi_found: true,
        dropi_match_score: Math.round(score),
        dropi_product_name: product.name,
        dropi_provider: product.provider,
        dropi_sale_price: product.sale_price,
        dropi_suggested_price: product.suggested_price,
        dropi_stock: product.stock,
      };
    }
    return { ...ad, dropi_search_term: term, dropi_found: false };
  });

  res.json({ keyword, country, ads: enrichedAds });
});

// Estado en memoria del scraper en curso — permite que el dashboard muestre
// una barra de progreso real en vez de solo un spinner indefinido, leyendo
// las líneas "PROGRESS {...}" que imprime adlibrary_winning_products.py.
let scraperState = {
  running: false,
  phase: "idle", // idle | adlibrary | filter | done | error
  step: 0,
  total: 0,
  niche: null,
  country: null,
  keyword: null,
  error: null,
  startedAt: null,
  finishedAt: null,
};

function runPythonScript(scriptPath, onLine) {
  return new Promise((resolve, reject) => {
    const child = spawn(PYTHON_BIN, [scriptPath], { cwd: SCRAPER_DIR });
    const rl = createInterface({ input: child.stdout });
    let stderr = "";
    rl.on("line", (line) => onLine && onLine(line));
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(stderr || `Proceso terminó con código ${code}`));
    });
  });
}

app.post("/api/run-scraper", scraperLimiter, authenticateRequest, (_req, res) => {
  if (scraperState.running) {
    return res.status(409).json({ error: "already_running", message: "El scraper ya está corriendo." });
  }

  scraperState = {
    running: true,
    phase: "adlibrary",
    step: 0,
    total: 28,
    niche: null,
    country: null,
    keyword: null,
    error: null,
    startedAt: Date.now(),
    finishedAt: null,
  };

  (async () => {
    try {
      await runPythonScript(SCRAPER_SCRIPT, (line) => {
        if (line.startsWith("PROGRESS ")) {
          try {
            const data = JSON.parse(line.slice("PROGRESS ".length));
            scraperState.step = data.step;
            scraperState.total = data.total;
            scraperState.niche = data.niche;
            scraperState.country = data.country;
            scraperState.keyword = data.keyword;
          } catch {
            // línea de progreso corrupta, se ignora
          }
        }
      });

      scraperState.phase = "filter";
      await runPythonScript(FILTER_SCRIPT);

      scraperState.phase = "done";
      scraperState.running = false;
      scraperState.finishedAt = Date.now();
    } catch (err) {
      scraperState.phase = "error";
      scraperState.running = false;
      scraperState.error = err.message;
      scraperState.finishedAt = Date.now();
    }
  })();

  res.status(202).json({ started: true });
});

app.get("/api/run-scraper/status", authenticateRequest, (_req, res) => {
  res.json(scraperState);
});

app.listen(PORT, () => {
  console.log(`Radar COD API escuchando en http://localhost:${PORT}`);
});

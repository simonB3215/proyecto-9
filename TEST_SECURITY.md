# Script de Testing de Seguridad

Este documento contiene comandos para verificar que las medidas de seguridad funcionan correctamente.

## Prerequisitos

- Servidor corriendo en `http://localhost:3001`
- API_KEY configurado: `dev_local_key_12345_change_in_production`
- `curl` instalado (o usar Postman)

---

## 1. Verificar CORS Restrictivo

### Test: Request desde origen no permitido (DEBE FALLAR)

```bash
# Desde cualquier sitio web no en ALLOWED_ORIGINS
# (En el navegador, desde console de developer tools)
fetch('http://localhost:3001/api/health', {
  method: 'GET',
  credentials: 'include'
})
.catch(e => console.log('CORS bloqueado correctamente:', e));
```

**Resultado esperado:** Error de CORS en el navegador.

---

## 2. Verificar Health Check (SIN protección)

### Test: Acceso sin autenticación (DEBE FUNCIONAR)

```bash
curl http://localhost:3001/api/health
```

**Resultado esperado:**
```json
{"ok":true,"timestamp":"2026-07-02T..."}
```

---

## 3. Verificar Autenticación en /api/run-scraper

### Test 1: Sin API Key (DEBE FALLAR)

```bash
curl -X POST http://localhost:3001/api/run-scraper
```

**Resultado esperado:**
```json
{"error":"Unauthorized","message":"API key inválida o faltante"}
```

### Test 2: Con API Key válida (DEBE FUNCIONAR)

```bash
curl -X POST http://localhost:3001/api/run-scraper \
  -H "Authorization: Bearer dev_local_key_12345_change_in_production"
```

**Resultado esperado:**
```json
{"started":true}
```
O si ya está corriendo:
```json
{"error":"already_running","message":"El scraper ya está corriendo."}
```

### Test 3: Con API Key inválida (DEBE FALLAR)

```bash
curl -X POST http://localhost:3001/api/run-scraper \
  -H "Authorization: Bearer wrong_api_key"
```

**Resultado esperado:**
```json
{"error":"Unauthorized","message":"API key inválida o faltante"}
```

---

## 4. Verificar Rate Limiting en /api/search-adlibrary

### Test: 20+ requests en 1 minuto (EL 21º DEBE FALLAR)

```bash
# Script bash para hacer 25 requests rápido
for i in {1..25}; do
  echo "Request $i:"
  curl "http://localhost:3001/api/search-adlibrary?keyword=test&country=CL" \
    -H "Authorization: Bearer dev_local_key_12345_change_in_production" \
    -s | jq '.error'
done
```

**Resultado esperado:**
- Requests 1-20: `null` (sin error)
- Requests 21-25: `"too_many_requests"` (rate limited)

### Test 2: Esperar 1 minuto y reintentar (DEBE FUNCIONAR)

```bash
sleep 61  # Esperar 1 minuto y 1 segundo
curl "http://localhost:3001/api/search-adlibrary?keyword=test&country=CL" \
  -H "Authorization: Bearer dev_local_key_12345_change_in_production"
```

**Resultado esperado:** La solicitud funciona de nuevo.

---

## 5. Verificar Rate Limiting en /api/run-scraper

### Test: Intentar ejecutar 2 veces en 1 hora

```bash
# Primera ejecución (DEBE FUNCIONAR)
curl -X POST http://localhost:3001/api/run-scraper \
  -H "Authorization: Bearer dev_local_key_12345_change_in_production"
# Resultado: {"started":true}

# Segunda ejecución inmediata (DEBE FALLAR con rate limit)
curl -X POST http://localhost:3001/api/run-scraper \
  -H "Authorization: Bearer dev_local_key_12345_change_in_production"
# Resultado: Error 429 - Solo se permite 1 ejecución del scraper por hora
```

**Resultado esperado:** Segundo request rechazado por rate limiting.

---

## 6. Verificar Autenticación en /api/run-scraper/status

### Test 1: Sin API Key (DEBE FALLAR)

```bash
curl http://localhost:3001/api/run-scraper/status
```

**Resultado esperado:**
```json
{"error":"Unauthorized","message":"API key inválida o faltante"}
```

### Test 2: Con API Key válida (DEBE FUNCIONAR)

```bash
curl http://localhost:3001/api/run-scraper/status \
  -H "Authorization: Bearer dev_local_key_12345_change_in_production"
```

**Resultado esperado:**
```json
{"running":false,"phase":"idle","step":0,"total":0,...}
```

---

## 7. Verificar Variables de Entorno (CRÍTICO)

### Test: Verificar que .env no está en git

```bash
git status
# NO debe mostrar scraper/web/server/.env ni scraper/web/client/.env.local
```

**Resultado esperado:** Estos archivos no aparecen (están en .gitignore).

### Test: Verificar contenido de .env.example

```bash
cat scraper/web/server/.env.example
cat scraper/web/client/.env.example
```

**Resultado esperado:** Muestra valores de ejemplo seguros, NO valores reales.

---

## 8. Testing con Cliente React

### Test: Verificar que el cliente envía API Key

1. Abre DevTools del navegador (F12)
2. Ve a la pestaña **Network**
3. Haz clic en "Run Scraper" en la aplicación
4. Busca la solicitud `run-scraper`
5. Ve a **Headers** → **Request Headers**

**Resultado esperado:**
```
Authorization: Bearer dev_local_key_12345_change_in_production
Content-Type: application/json
```

---

## Checklist de Verificación

- [ ] Health check funciona sin autenticación
- [ ] `/api/run-scraper` rechaza sin API Key
- [ ] `/api/run-scraper` rechaza con API Key inválida
- [ ] `/api/run-scraper` funciona con API Key válida
- [ ] `/api/run-scraper/status` rechaza sin API Key
- [ ] `/api/run-scraper/status` funciona con API Key válida
- [ ] `/api/search-adlibrary` tiene rate limiting (20/min)
- [ ] `/api/run-scraper` tiene rate limiting (1/hora)
- [ ] CORS rechaza orígenes no permitidos
- [ ] `.env` y `.env.local` están en `.gitignore`
- [ ] Cliente envía API Key en headers
- [ ] Variables de entorno funcionan correctamente

---

## Troubleshooting

### "API_KEY no está definido"

Verifica que .env existe en `scraper/web/server/`:

```bash
cat scraper/web/server/.env | grep API_KEY
```

Debería mostrar: `API_KEY=dev_local_key_12345_change_in_production`

### "CORS error"

Verifica que los orígenes están en ALLOWED_ORIGINS:

```bash
cat scraper/web/server/.env | grep ALLOWED_ORIGINS
```

Debería incluir tu localhost (p.ej. `http://localhost:5173` para Vite)

### "Rate limit muy restrictivo"

Puedes cambiar los límites en `scraper/web/server/index.js`:

```javascript
// Buscar estas líneas y cambiar los valores:
max: 1,  // Para scraper (cambiar aquí)
max: 20, // Para search (cambiar aquí)
```

---

## Notas

- En producción, cambiar `API_KEY` a un valor seguro
- En producción, cambiar `ALLOWED_ORIGINS` a tu dominio real
- En producción, usar HTTPS (no HTTP)
- En producción, considerar usar JWT en lugar de API key simple


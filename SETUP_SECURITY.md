# Guía de Instalación - Medidas de Seguridad

Sigue estos pasos para activar las medidas de seguridad en tu aplicación.

---

## ✅ Paso 1: Instalar Dependencias

```bash
cd scraper/web/server
npm install
```

**Qué se instala:**
- `express-rate-limit@^7.1.5` - Para limitar requests por IP/ventana de tiempo

---

## ✅ Paso 2: Configurar Variables de Entorno (Servidor)

El archivo `scraper/web/server/.env` ya está creado con valores seguros para desarrollo.

**Verificar:**
```bash
cat scraper/web/server/.env
```

**Esperado:**
```
PORT=3001
PYTHON_BIN=python
API_KEY=dev_local_key_12345_change_in_production
ALLOWED_ORIGINS=http://localhost:3000,http://localhost:5173,http://127.0.0.1:3000,http://127.0.0.1:5173
```

**⚠️ En Producción:** Cambiar `API_KEY` a un valor seguro y único.

---

## ✅ Paso 3: Configurar Variables de Entorno (Cliente)

El archivo `scraper/web/client/.env.local` ya está creado con valores seguros para desarrollo.

**Verificar:**
```bash
cat scraper/web/client/.env.local
```

**Esperado:**
```
VITE_API_KEY=dev_local_key_12345_change_in_production
```

**IMPORTANTE:** Este valor debe COINCIDIR exactamente con `API_KEY` del servidor.

---

## ✅ Paso 4: Iniciar Servidor

```bash
cd scraper/web/server
npm start
```

**Esperado:**
```
Radar COD API escuchando en http://localhost:3001
```

---

## ✅ Paso 5: Iniciar Cliente

En otra terminal:

```bash
cd scraper/web/client
npm run dev
```

**Esperado:**
```
VITE v... ready in ... ms

➜ Local: http://localhost:5173/
```

---

## ✅ Paso 6: Verificar que Funciona

### Test 1: Acceder a Health Check

```bash
curl http://localhost:3001/api/health
```

**Esperado:**
```json
{"ok":true,"timestamp":"2026-07-02T..."}
```

### Test 2: Intentar Ejecutar Scraper SIN autenticación

```bash
curl -X POST http://localhost:3001/api/run-scraper
```

**Esperado (DEBE FALLAR):**
```json
{"error":"Unauthorized","message":"API key inválida o faltante"}
```

### Test 3: Ejecutar Scraper CON autenticación

```bash
curl -X POST http://localhost:3001/api/run-scraper \
  -H "Authorization: Bearer dev_local_key_12345_change_in_production"
```

**Esperado (DEBE FUNCIONAR):**
```json
{"started":true}
```

---

## 📋 Checklist de Verificación

- [ ] `npm install` completado exitosamente en `scraper/web/server`
- [ ] `.env` existe en `scraper/web/server` con valores correctos
- [ ] `.env.local` existe en `scraper/web/client` con valores correctos
- [ ] API_KEY del servidor == VITE_API_KEY del cliente
- [ ] Servidor inicia sin errores
- [ ] Cliente inicia sin errores
- [ ] Health check responde correctamente
- [ ] Sin autenticación, `/api/run-scraper` retorna 401
- [ ] Con autenticación, `/api/run-scraper` funciona
- [ ] CORS rechaza orígenes no permitidos

---

## 🚀 Próximos Pasos (Producción)

Antes de desplegar a producción:

1. **Generar API Key segura:**
   ```bash
   # En terminal Node.js:
   require('crypto').randomBytes(32).toString('hex')
   # O en Python:
   import secrets
   secrets.token_hex(32)
   ```

2. **Configurar ALLOWED_ORIGINS:**
   ```bash
   # .env
   ALLOWED_ORIGINS=https://tudominio.com,https://www.tudominio.com
   ```

3. **Usar HTTPS:**
   - Configurar certificados SSL/TLS
   - Cambiar URLs de `http://` a `https://`

4. **Guardar API_KEY seguro:**
   - No guardar en código
   - Usar variables de entorno del hosting
   - Considerar usar JWT en lugar de API Key simple

5. **Revisar Rate Limiting:**
   - Ajustar límites según carga esperada
   - Considerar usar Redis para rate limiting distribuido

---

## 🆘 Solucionar Problemas

### Error: "Cannot find module 'express-rate-limit'"

**Solución:**
```bash
cd scraper/web/server
npm install
```

### Error: "API_KEY no definido"

**Verificar:**
```bash
# Servidor
cat scraper/web/server/.env

# Cliente
cat scraper/web/client/.env.local
```

Si no existen, copiar desde `.env.example`:
```bash
cp scraper/web/server/.env.example scraper/web/server/.env
cp scraper/web/client/.env.example scraper/web/client/.env.local
```

### Error: CORS bloqueado

**Verificar que el origen está en ALLOWED_ORIGINS:**
```bash
# Si accedes desde http://localhost:5173, debe estar en:
ALLOWED_ORIGINS=http://localhost:3000,http://localhost:5173,...
```

### Cliente no envía API Key

**Verificar:**
1. `.env.local` tiene `VITE_API_KEY` definido
2. El cliente fue reiniciado después de crear `.env.local`
3. DevTools → Network → Headers muestra `Authorization: Bearer ...`

---

## 📚 Documentación Adicional

- `SECURITY_FIXES.md` - Detalles técnicos de los cambios
- `TEST_SECURITY.md` - Comandos para verificar la seguridad
- `scraper/web/server/.env.example` - Ejemplo de variables de servidor
- `scraper/web/client/.env.example` - Ejemplo de variables de cliente

---

## ⏰ Tiempo Estimado

- Instalación: **1 minuto**
- Configuración: **2 minutos**
- Verificación: **5 minutos**
- **Total: ~10 minutos**


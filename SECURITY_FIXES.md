# Actualizaciones de Seguridad - Proyecto-9

**Fecha:** 2026-07-02
**Severidad:** CRÍTICA

## Resumen de Cambios

Se han implementado medidas de seguridad para proteger las APIs públicas contra acceso no autorizado, abuso de recursos y ejecución de código arbitrario.

---

## Vulnerabilidades Corregidas

### 1. ✅ Ejecución de Código Arbitrario en `/api/run-scraper`

**Antes:** Cualquiera podía ejecutar scripts Python en el servidor.

**Ahora:**
- Requiere autenticación con API Key
- Limitado a 1 ejecución por hora
- Respeta el estado de CORS restrictivo

```bash
# Antes (VULNERABLE):
curl -X POST http://localhost:3001/api/run-scraper

# Ahora (PROTEGIDO):
curl -X POST http://localhost:3001/api/run-scraper \
  -H "Authorization: Bearer tu_api_key"
```

### 2. ✅ CORS Sin Restricciones

**Antes:** `app.use(cors())` permitía requests desde cualquier sitio.

**Ahora:**
- Solo permite orígenes configurados en `ALLOWED_ORIGINS`
- Por defecto: `localhost:3000` y `localhost:5173`
- Configurable por variable de entorno

### 3. ✅ Exposición de Estado Interno en `/api/run-scraper/status`

**Antes:** Estado del scraper accesible sin autenticación.

**Ahora:** Requiere API Key válida.

### 4. ✅ Rate Limiting en `/api/search-adlibrary`

**Antes:** Sin límites, vulnerable a DoS.

**Ahora:** Máximo 20 búsquedas por minuto.

---

## Instalación y Configuración

### Paso 1: Instalar Dependencias

```bash
cd scraper/web/server
npm install
# Se agregó: express-rate-limit
```

### Paso 2: Crear Variables de Entorno

**Servidor (`scraper/web/server/.env`):**
```bash
PORT=3001
PYTHON_BIN=python
API_KEY=tu_clave_super_secreta_aqui_cambiar_en_produccion_2024
ALLOWED_ORIGINS=http://localhost:3000,http://localhost:5173
```

**Cliente (`scraper/web/client/.env.local`):**
```bash
VITE_API_KEY=tu_clave_super_secreta_aqui_cambiar_en_produccion_2024
```

**Importante:** 
- `API_KEY` debe ser IDÉNTICO en servidor y cliente
- En producción, usar valores seguros y únicos
- NO subir `.env` a git (ya está en `.gitignore`)

### Paso 3: Iniciar la Aplicación

```bash
# Terminal 1 - Servidor
cd scraper/web/server
npm start

# Terminal 2 - Cliente
cd scraper/web/client
npm run dev
```

---

## Límites de Rate Limiting

| Endpoint | Límite | Ventana |
|----------|--------|---------|
| `/api/run-scraper` | 1 request | 1 hora |
| `/api/search-adlibrary` | 20 requests | 1 minuto |
| Otros | Sin límite | - |

---

## Configuración Avanzada

### Cambiar Orígenes CORS en Producción

```bash
# .env
ALLOWED_ORIGINS=https://tudominio.com,https://api.tudominio.com
```

### Cambiar Número de Búsquedas Permitidas

Editar `scraper/web/server/index.js`, línea con `searchLimiter`:
```javascript
const searchLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 100,  // Cambiar este número
});
```

---

## Testing de Seguridad

### Verificar Autenticación (Debe fallar)

```bash
curl -X POST http://localhost:3001/api/run-scraper
# Debería retornar: 401 Unauthorized
```

### Verificar con Autenticación (Debe funcionar)

```bash
curl -X POST http://localhost:3001/api/run-scraper \
  -H "Authorization: Bearer tu_api_key"
# Debería retornar: 202 Accepted (o 409 si ya está corriendo)
```

### Verificar CORS Restrictivo

Hacer una solicitud desde un sitio no autorizado:
- Debería bloquearse en el navegador
- El servidor rechazará orígenes no permitidos

---

## Cambios en el Código

### Servidor (`scraper/web/server/index.js`)

- ✅ Agregado middleware `authenticateRequest`
- ✅ Configurado CORS restrictivo
- ✅ Agregado rate limiting diferenciado
- ✅ Protegidos endpoints sensibles

### Cliente (`scraper/web/client/src/api.js`)

- ✅ Agregado soporte para enviar API Key en headers
- ✅ Usa variable de entorno `VITE_API_KEY`
- ✅ Función `getHeaders()` reutilizable

### Dependencies

- ✅ Agregado `express-rate-limit@^7.1.5` a package.json

---

## Notas de Seguridad

### En Desarrollo

Si `API_KEY` no está configurado, los endpoints sensibles funcionan sin autenticación.
Para desarrollo local sin seguridad:
```bash
# .env (servidor)
# No definir API_KEY
```

### En Producción

**NUNCA** desplegar sin:
1. ✅ API_KEY definido y seguro
2. ✅ ALLOWED_ORIGINS restringido a dominio propio
3. ✅ HTTPS habilitado
4. ✅ Variables de entorno en servidor seguro (no en código)

---

## Rollback de Cambios

Si necesitas revertir estos cambios:

```bash
git revert <commit_hash>
npm install  # Para remover express-rate-limit
```

---

## Referencias Internas

- Revisión de seguridad completa: `SECURITY_REVIEW.md`
- Ejemplo de configuración: `.env.example` (servidor y cliente)
- Documentación de express-rate-limit: https://github.com/nfriedly/express-rate-limit


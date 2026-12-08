# LIVE BOT MANAGER — base corregida 0.1.1

Monorepo con interfaz React/Vite y API Express. Esta versión corrige los comandos de workspace, añade la ruta raíz de la API y muestra en el panel web si la API responde.

## Estructura
- `apps/API`: API Express.
- `apps/web`: interfaz React + Vite.
- `prisma/schema.prisma`: esquema inicial de usuarios, planes y suscripciones.

## Despliegue en Railway

### Servicio API
1. Conecta el repositorio.
2. Usa la raíz del repositorio como Root Directory (no establezcas `apps/api`).
3. Railway utilizará `railway.json`: instala dependencias, compila la web y arranca `@live-bot-manager/api`.
4. Comprueba `https://TU-API.up.railway.app/health` y `https://TU-API.up.railway.app/`.

### Servicio Web
1. Crea un segundo servicio desde el mismo repositorio.
2. Root Directory: `/`.
3. Build Command: `npm install --include=dev && npm run build --workspace @live-bot-manager/web`.
4. Start Command: `npm run preview --workspace @live-bot-manager/web -- --host 0.0.0.0 --port $PORT`.
5. Añade la variable `VITE_API_URL` con la URL pública del servicio API, sin `/` al final.
6. Añade `WEB_ORIGIN` al servicio API con el dominio público de la web.

> Nota: `VITE_API_URL` se incorpora durante el build. Si la cambias, vuelve a desplegar el servicio Web.

## Desarrollo local
- Node.js 20+
- `npm install`
- `npm run dev`

## Estado real del proyecto
La API ofrece actualmente `/`, `/health`, `/api/v1` y `/api/v1/status`. La interfaz consulta `/health` y muestra el estado de conexión. El esquema Prisma es inicial: todavía faltan migraciones, autenticación, permisos, aislamiento por usuario, gestión real de dispositivos, suscripciones y pagos. No se deben tratar los módulos visuales como funciones ya implementadas.

El laboratorio Android está destinado a pruebas, QA y supervisión autorizada; la plataforma no incluye herramientas para inflar contadores de espectadores ni fabricar interacciones.

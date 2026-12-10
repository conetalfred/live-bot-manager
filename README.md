# LIVE BOT MANAGER

Plataforma SaaS multiusuario para administrar herramientas de TikTok LIVE. Monorepo con React/Vite, API Express y PostgreSQL, preparada para Railway.

## Estado implementado

- Registro e inicio de sesión con contraseñas cifradas y sesiones JWT.
- Cuenta de superadministrador sincronizada mediante variables de Railway.
- Planes mensual y anual en USD, sin prueba gratuita.
- Administración de usuarios, planes y suscripciones manuales.
- Protección de módulos mediante suscripción activa y separación de datos por usuario.
- Gestión de conexiones de TikTok LIVE: crear, listar, iniciar, detener y eliminar conexiones.
- Recepción y almacenamiento de comentarios, regalos, follows, shares y entradas de espectadores.
- Límites de conexiones LIVE e historial de eventos configurables desde el panel de planes (valores iniciales: 1 conexión y 300 eventos).
- Supervisión periódica de suscripción: una conexión LIVE de usuario se detiene cuando su suscripción deja de estar activa.
- Límites de intentos para registro e inicio de sesión y cabeceras básicas de seguridad.
- Verificación automatizada de sintaxis API y compilación web en GitHub Actions.

## Integración TikTok LIVE: limitaciones importantes

La lectura de eventos utiliza `tiktok-live-connector`, una biblioteca comunitaria no oficial que lee el servicio Webcast de TikTok. No está afiliada a TikTok/ByteDance y puede dejar de funcionar si TikTok cambia su protocolo. La conexión inicial requiere que la transmisión esté activa; si se desconecta, el usuario debe volver a iniciarla desde el panel.

Esta versión es de lectura: **no envía comentarios al chat**, no ejecuta respuestas automáticas ni comandos. El envío requiere autenticación de una cuenta emisora y un servicio de firma; no se deben solicitar ni almacenar cookies o contraseñas de TikTok hasta diseñar un flujo seguro y revisar los requisitos aplicables.

Las conexiones activas viven en memoria del proceso API. Un reinicio o redeploy de Railway cierra las conexiones; después del reinicio se deben iniciar nuevamente desde el panel. Para producción con alta disponibilidad se necesita un worker persistente y coordinación de procesos.

## Arquitectura

- `apps/web`: interfaz React + Vite.
- `apps/api`: API Express.
- `apps/api/src/db.js`: PostgreSQL y creación de tablas.
- `apps/api/src/live.js`: ciclo de vida de conexiones TikTok LIVE.
- `apps/api/src/server.js`: autenticación, suscripciones, administración y API LIVE.
- `railway.json`: configuración de despliegue.
- `local-agent/`: agente Windows local para descubrir, iniciar y detener emuladores Android en el propio PC.
- `.github/workflows/verify.yml`: validación de sintaxis y build.

## Variables de entorno

### Servicio API
- `DATABASE_URL`: conexión PostgreSQL de Railway.
- `JWT_SECRET`: secreto aleatorio de al menos 32 caracteres.
- `ADMIN_EMAIL`: correo del superadministrador.
- `ADMIN_PASSWORD`: contraseña del superadministrador.
- `ADMIN_NAME`: nombre visible opcional.
- `WEB_ORIGIN`: dominio público de la web.
- `PGSSL=true`: solo si el proveedor requiere SSL.

### Servicio Web
- `VITE_API_URL`: URL pública del servicio API, sin barra final.

## Endpoints principales

- `GET /health` (liveness del proceso)
- `GET /ready` (readiness de API y conexión PostgreSQL; usado por Railway)
- `GET /api/v1/status`
- `POST /api/v1/auth/register`
- `POST /api/v1/auth/login`
- `GET /api/v1/auth/me`
- `GET /api/v1/plans`
- `GET /api/v1/live/connections`
- `POST /api/v1/live/connections`
- `POST /api/v1/live/connections/:id/start`
- `POST /api/v1/live/connections/:id/stop`
- `GET /api/v1/live/connections/:id/events`
- `DELETE /api/v1/live/connections/:id`

Las rutas LIVE requieren autenticación y suscripción activa, excepto para el superadministrador.

## Despliegue

El servicio API y el servicio Web usan la raíz del repositorio. Railway instala dependencias y construye la aplicación según `railway.json`. La variable `VITE_API_URL` se incorpora durante el build; al cambiarla hay que volver a desplegar la Web.

## Próximas etapas

1. Pruebas reales de conexión con una cuenta pública que esté transmitiendo.
2. Reconexión controlada y worker persistente para reinicios de Railway.
3. Configuración de reglas y respuestas automáticas.
4. Flujo seguro y autorizado para envío de mensajes.
5. Checkout y webhooks de pago; los límites iniciales de conexiones e historial ya se administran desde los planes.
6. LIVE Clipper.
7. Ampliar el agente Android local con instalador guiado y pruebas en Windows.

No se deben presentar módulos pendientes como funciones ya disponibles.

## Laboratorio Android local (primera versión)

El panel web puede comunicarse con `local-agent/agent.py`, un agente Python sin dependencias externas que escucha exclusivamente en `127.0.0.1:8765`. En Windows, instala Python 3 y Android Studio, instala Android Emulator desde SDK Manager, crea AVD distintos en Device Manager y ejecuta `local-agent/start-agent.bat`. Luego abre Laboratorio Android y pulsa Buscar dispositivos. Cada espacio inicia un AVD distinto en puertos separados. Comienza con un emulador; diez simultáneos pueden requerir recursos importantes. Los emuladores y sus datos permanecen en el PC, no en Railway. Esta primera versión administra procesos locales; no instala automáticamente Android Studio ni crea AVD por sí sola.

## Acceso directo ALFRED IOS (iPhone)

La web publica una página de instalación manual en `/alfred-ios.html` y el perfil en `/ALFRED-IOS.mobileconfig`. El perfil agrega un icono web que abre la página principal del servicio. Para actualizar el perfil, reemplaza el archivo en `apps/web/public/` y vuelve a desplegar el servicio Web en Railway.

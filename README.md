# LIVE BOT MANAGER — starter

Base inicial del proyecto: interfaz web adaptable + API Node.js, preparada para desplegar en Railway.

## Requisitos
- Node.js 20+
- PostgreSQL (Railway)
- npm

## Estructura
- `apps/web`: interfaz React + Vite.
- `apps/api`: API Express con endpoint de salud.
- `prisma/schema.prisma`: modelo inicial de usuarios, planes y suscripciones.

## Desarrollo local
1. Copia `.env.example` a `.env` y completa `DATABASE_URL`.
2. Instala dependencias desde la raíz: `npm install`.
3. Ejecuta `npm run dev`.

## Railway
1. Sube este proyecto a un repositorio privado de GitHub.
2. En Railway crea un proyecto desde ese repositorio.
3. Añade un servicio PostgreSQL.
4. Configura `DATABASE_URL` en el servicio API con la referencia de la base de datos.
5. Configura `NODE_ENV=production`.
6. El comando de inicio de la API es `npm run start --workspace apps/api`.

Este starter todavía no procesa pagos ni controla dispositivos. Es la base técnica; antes de producción hay que implementar autenticación segura, permisos, aislamiento de datos por usuario, pagos y pruebas.

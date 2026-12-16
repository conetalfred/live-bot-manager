# Patch Manager API

Node 20+ API para las dos aplicaciones iOS separadas.

## Variables de Railway
- `DATABASE_URL`: referencia a PostgreSQL.
- `PATCH_ADMIN_TOKEN`: secreto aleatorio de administración; nunca incluirlo en la IPA de clientes.
- `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET=patch-files`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`: credenciales S3 del bucket.
- `CORS_ORIGIN`: orígenes permitidos opcionales.

## API
- `GET /health`
- `GET /v1/patches?category=Free%20Fire`
- `GET /v1/patches/:id/download` devuelve URL firmada por 5 minutos.
- `POST /v1/admin/patches` multipart: `name`, `description`, `category`, `route`, `file`.
- `PATCH /v1/admin/patches/:id` actualiza metadatos y `enabled`.
- `PUT /v1/admin/patches/:id/file` reemplaza el archivo y aumenta la versión.
- `DELETE /v1/admin/patches/:id` desactiva el Patch.

Las rutas de administración requieren `Authorization: Bearer <PATCH_ADMIN_TOKEN>`. La exclusividad por ruta se implementa en la app cliente al activar un Patch: solo uno activo por ruta normalizada; rutas distintas pueden coexistir.

## Despliegue
Configurar el servicio Railway `patch-api` con Root Directory `patch-manager-ios/backend`, vincular `DATABASE_URL` al PostgreSQL existente y cargar las credenciales S3 del bucket `patch-files`. No se despliega automáticamente hasta configurar esas variables.

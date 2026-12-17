# Patch Manager iOS

Dos aplicaciones independientes conectadas al mismo backend:
- `ios-admin/`: subir, publicar, editar estado y eliminar Patches.
- `ios-client/`: consultar catálogo, descargar archivos y mantener un Patch activo por ruta normalizada.
- `shared/PatchAPI.swift`: cliente común.
- `backend/`: API Express, PostgreSQL y almacenamiento S3 compatible en Railway.

## Construcción
Requiere macOS, Xcode y XcodeGen. En cada carpeta `ios-admin` y `ios-client`:
```sh
xcodegen generate
xcodebuild -project PatchAdmin.xcodeproj -scheme PatchAdmin -sdk iphoneos -configuration Release CODE_SIGNING_ALLOWED=NO build
```
Para clientes, sustituye PatchAdmin por PatchClient.

## Estado de integración
Las pantallas nativas iniciales y la comunicación HTTP están en el repositorio. El administrador puede subir archivos y gestionar el catálogo. El cliente descarga el archivo y aplica exclusividad local por ruta (solo uno activo por ruta; rutas distintas pueden coexistir). Si la KEY es rechazada o vence, el cliente elimina la sesión guardada y vuelve a pedir una KEY en lugar de dejar visible un catálogo vacío. El catálogo solo muestra archivos publicados desde PATCH MANAGER; los productos de otros módulos de ventas son registros independientes.

**Pendiente antes de considerar la IPA cliente funcional para aplicar modificaciones:** conectar el archivo descargado al motor de importación/aplicación del proyecto fuente 3106. El interruptor actual solo controla el estado local y descarga el archivo; todavía no modifica el contenedor del juego ni de otra aplicación. Tampoco se han generado ni firmado IPA.

El ZIP fuente original 3106 se conserva aparte y no se ha sobrescrito. El trabajo siguiente es integrar su motor de paquetes en el flujo del cliente y preparar las dos compilaciones IPA.

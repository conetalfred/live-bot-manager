# Patch Manager iOS

Proyecto independiente dentro del monorepo `live-bot-manager`. La app original 3106 no se modifica ni se mezcla con la aplicación web existente.

## Componentes
- `backend/`: API Node.js para catálogo de Patches, administración, versiones y almacenamiento de archivos.
- `ios-admin/`: aplicación IPA de administración (pendiente de integración SwiftUI).
- `ios-client/`: aplicación IPA de clientes (pendiente de integración SwiftUI).

Las dos IPA utilizarán el mismo backend. Regla funcional: solo puede estar activo un Patch por ruta; al activar otro Patch con la misma ruta, el cliente desactiva el anterior. Patches con rutas distintas pueden coexistir.

La fuente original 3106 se conserva sin cambios en el ZIP de trabajo entregado en esta conversación; la integración SwiftUI se realizará sobre esa base, no sobre los módulos existentes de LIVE BOT MANAGER.

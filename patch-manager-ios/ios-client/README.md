# IPA Cliente (Patch Client)

App de usuario final para Patch Manager.

## Función

- Validar KEY de acceso
- Mostrar catálogo de patches publicados
- Descargar el archivo del patch
- **Aplicar** el patch usando el motor de `../3106-base/` a través de `Services/PatchApplyService.swift`
- Mantener exclusividad: un solo patch activo por ruta normalizada

## Punto de integración (motor 3106)

```swift
// Después de descargar el archivo a localFileURL:
let result = try PatchApplyService.apply(
    fileURL: localFileURL,
    route: patch.route,          // ruta relativa dentro del contenedor
    category: patch.category     // "Free Fire" o "Free Fire Max"
)
// result.targetPath  → ruta absoluta escrita
// result.backupPath  → backup del original (si se pudo crear)
```

El adaptador resuelve el contenedor con `ContainerStore`, construye la ruta absoluta y llama a `FileReplaceService.replace` (con grant de sandbox y backup).

## Estado

- [x] UI de KEY + catálogo + descarga
- [x] Adaptador `PatchApplyService` creado
- [ ] Fuentes de 3106 incluidas en el target de compilación
- [ ] Llamada real desde el toggle de activación
- [ ] Entitlements + SandboxAccess.prepare()

Ver el README principal de `patch-manager-ios/` para la arquitectura completa.

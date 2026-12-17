import Foundation

/// Adaptador de aplicación de patches.
///
/// Estado actual: modo "descarga + marca activa".
/// Cuando se enlace el motor completo de 3106-base, este servicio
/// escribirá en el contenedor de Free Fire / Free Fire Max.
enum PatchApplyService {

    static let freeFireBundleID = "com.dts.freefireth"
    static let freeFireMaxBundleID = "com.dts.freefiremax"

    enum ApplyError: Error, LocalizedError {
        case engineNotLinked
        case unsupportedCategory(String)
        case emptyPayload
        case replaceFailed(String)

        var errorDescription: String? {
            switch self {
            case .engineNotLinked:
                return "Motor 3106 aún no enlazado en esta build. El paquete se descargó; la escritura en el contenedor requiere compilar con 3106-base."
            case .unsupportedCategory(let c):
                return "Categoría no soportada: \(c)"
            case .emptyPayload:
                return "El archivo del patch está vacío."
            case .replaceFailed(let msg):
                return "Fallo al aplicar: \(msg)"
            }
        }
    }

    struct ApplyResult {
        let targetPath: String
        let bundleID: String
        let bytesWritten: Int64
        let backupPath: String?
        let operation: String
    }

    static func bundleID(forCategory category: String) throws -> String {
        switch category.trimmingCharacters(in: .whitespacesAndNewlines) {
        case "Free Fire": return freeFireBundleID
        case "Free Fire Max": return freeFireMaxBundleID
        default: throw ApplyError.unsupportedCategory(category)
        }
    }

    /// Por ahora valida el archivo y deja constancia.
    /// Cuando 3106 esté en el target, aquí se llamará a FileReplaceService.
    @discardableResult
    static func apply(
        fileURL: URL,
        route: String,
        category: String,
        appDisplayName: String? = nil
    ) throws -> ApplyResult {
        let bundleID = try bundleID(forCategory: category)
        let data = try Data(contentsOf: fileURL)
        guard !data.isEmpty else { throw ApplyError.emptyPayload }

        // Build actual: sin motor 3106 enlazado → no escribe en el contenedor.
        // El archivo queda descargado en Documents de la app.
        throw ApplyError.engineNotLinked
    }
}

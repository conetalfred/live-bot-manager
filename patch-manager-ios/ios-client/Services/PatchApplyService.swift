import Foundation

/// Thin adapter that connects Patch Manager downloads to the 3106 file-replace
/// engine (`3106-base`).
///
/// Design goals:
/// - Keep the client UI simple (KEY + catalog + toggle).
/// - Reuse the proven container resolution + sandbox grant + atomic replace
///   logic from 3106 instead of reimplementing it.
/// - Always request a backup so the user can recover.
///
/// Prerequisites before this can run on device:
/// 1. The client target must compile the required 3106 helpers
///    (SandboxAccess, ContainerStore, FileReplaceService, KernelExploit,
///    GrantRetry, exploit C/ObjC bridge, etc.).
/// 2. Entitlements must include the App Group required by worse_query
///    (`group.com.qingtang.3106` or the one injected at resign time).
/// 3. SandboxAccess.prepare() must be called at launch (see 3106 App.swift).
enum PatchApplyService {

    // Common Free Fire bundle identifiers.
    // Adjust if regional / Max variants differ on the target devices.
    static let freeFireBundleID = "com.dts.freefireth"
    static let freeFireMaxBundleID = "com.dts.freefiremax"

    enum ApplyError: Error, LocalizedError {
        case unsupportedCategory(String)
        case containerNotFound(bundleID: String)
        case emptyPayload
        case protectedPath(String)
        case replaceFailed(String)

        var errorDescription: String? {
            switch self {
            case .unsupportedCategory(let c):
                return "Categoría no soportada: \(c)"
            case .containerNotFound(let id):
                return "No se encontró el contenedor de \(id). ¿Está instalada la app?"
            case .emptyPayload:
                return "El archivo del patch está vacío."
            case .protectedPath(let reason):
                return "Ruta protegida por el sistema: \(reason)"
            case .replaceFailed(let msg):
                return "Fallo al escribir el archivo: \(msg)"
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

    /// Resolves the target app container from the patch category.
    static func bundleID(forCategory category: String) throws -> String {
        switch category.trimmingCharacters(in: .whitespacesAndNewlines) {
        case "Free Fire":
            return freeFireBundleID
        case "Free Fire Max":
            return freeFireMaxBundleID
        default:
            throw ApplyError.unsupportedCategory(category)
        }
    }

    /// Builds the absolute path inside the app container from a normalized route.
    ///
    /// `route` examples coming from the backend:
    ///   - "Documents/some/file.dat"
    ///   - "/Library/Preferences/com.example.plist"
    ///   - "Library/Caches/asset.bin"
    static func absoluteTargetPath(containerRoot: String, route: String) -> String {
        let normalized = route
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        return (containerRoot as NSString).appendingPathComponent(normalized)
    }

    /// Main entry point used by the client toggle.
    ///
    /// - Parameters:
    ///   - fileURL: Local URL of the downloaded patch file.
    ///   - route: Normalized relative path inside the target container.
    ///   - category: "Free Fire" or "Free Fire Max".
    ///   - appDisplayName: Human-readable name for the replace log.
    /// - Returns: Result with the written path and optional backup path.
    @discardableResult
    static func apply(
        fileURL: URL,
        route: String,
        category: String,
        appDisplayName: String? = nil
    ) throws -> ApplyResult {
        let bundleID = try bundleID(forCategory: category)

        guard let containerRoot = ContainerStore.resolveAppContainerPath(bundleID: bundleID) else {
            throw ApplyError.containerNotFound(bundleID: bundleID)
        }

        let targetPath = absoluteTargetPath(containerRoot: containerRoot, route: route)

        let payload: Data
        do {
            payload = try Data(contentsOf: fileURL)
        } catch {
            throw ApplyError.replaceFailed("No se pudo leer el archivo descargado: \(error.localizedDescription)")
        }
        guard !payload.isEmpty else {
            throw ApplyError.emptyPayload
        }

        // Safety: refuse protected system paths (same rails as 3106).
        if let reason = FileReplaceService.blockedSystemPathReason(for: targetPath) {
            throw ApplyError.protectedPath(reason)
        }

        let displayName = appDisplayName
            ?? (category == "Free Fire Max" ? "Free Fire Max" : "Free Fire")

        do {
            let record = try FileReplaceService.replace(
                targetPath: targetPath,
                payload: payload,
                bundleID: bundleID,
                appName: displayName,
                backupRequested: true
            )
            return ApplyResult(
                targetPath: record.targetPath,
                bundleID: record.bundleID,
                bytesWritten: record.replacementSizeBytes,
                backupPath: record.backupPath,
                operation: record.operation.rawValue
            )
        } catch let error as FileReplaceService.FileReplaceError {
            switch error {
            case .protectedSystemPath(let reason):
                throw ApplyError.protectedPath(reason)
            default:
                throw ApplyError.replaceFailed(error.localizedDescription)
            }
        } catch {
            throw ApplyError.replaceFailed(error.localizedDescription)
        }
    }

    /// Restores the previous file from a backup created by a successful apply.
    static func restore(backupPath: String, originalTargetPath: String, bundleID: String, appName: String) throws {
        // Re-use the same log model that 3106 uses for restore.
        let record = FileReplaceService.ReplaceRecord(
            id: UUID(),
            date: Date(),
            bundleID: bundleID,
            appName: appName,
            targetPath: originalTargetPath,
            operation: .replace,
            backupPath: backupPath,
            replacementSizeBytes: 0
        )
        try FileReplaceService.restore(record: record)
    }
}

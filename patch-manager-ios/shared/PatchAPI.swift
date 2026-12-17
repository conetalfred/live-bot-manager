import Foundation

struct PatchRecord: Codable, Identifiable, Hashable {
    let id: String
    var name: String
    var description: String
    var category: String
    var route: String
    var original_filename: String
    var content_type: String?
    var size_bytes: Int?
    var sha256: String?
    var version: Int
    var created_at: String?
    var updated_at: String?
    var enabled: Bool?
}
struct PatchCatalog: Decodable { let patches: [PatchRecord] }
struct KeyRecord: Decodable, Identifiable {
    let id: String
    let key: String
    let label: String?
    let expires_at: String?
    let revoked: Bool
    let created_at: String?
}
struct KeyValidation: Decodable { let valid: Bool; let expires_at: String?; let label: String? }
struct PatchDownload: Decodable { let url: URL; let expiresIn: Int }

enum PatchAPIError: LocalizedError {
    case badResponse
    case server(String)
    var errorDescription: String? {
        switch self {
        case .badResponse: return "Respuesta no válida del servidor."
        case .server(let value): return value
        }
    }
}

final class PatchAPI {
    static let shared = PatchAPI()
    let baseURL = URL(string: "https://patch-api-production-e4edd1b6.up.railway.app")!
    private init() {}

    func catalog(key: String) async throws -> [PatchRecord] {
        var request = URLRequest(url: baseURL.appending(path: "/v1/patches"))
        request.timeoutInterval = 30
        request.setValue(key, forHTTPHeaderField: "X-Access-Key")
        let (data, response) = try await URLSession.shared.data(for: request)
        try validate(response, data: data)
        return try JSONDecoder().decode(PatchCatalog.self, from: data).patches
    }

    func adminCatalog(token: String) async throws -> [PatchRecord] {
        var request = URLRequest(url: baseURL.appending(path: "/v1/admin/patches"))
        request.timeoutInterval = 30
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        let (data, response) = try await URLSession.shared.data(for: request)
        try validate(response, data: data)
        return try JSONDecoder().decode(PatchCatalog.self, from: data).patches
    }

    func validateKey(_ key: String) async throws -> KeyValidation {
        var request = URLRequest(url: baseURL.appending(path: "/v1/keys/validate"))
        request.timeoutInterval = 30
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONSerialization.data(withJSONObject: ["key": key])
        let (data, response) = try await URLSession.shared.data(for: request)
        try validate(response, data: data)
        return try JSONDecoder().decode(KeyValidation.self, from: data)
    }

    func downloadURL(id: String, key: String) async throws -> URL {
        var request = URLRequest(url: baseURL.appending(path: "/v1/patches/\(id)/download"))
        request.timeoutInterval = 30
        request.setValue(key, forHTTPHeaderField: "X-Access-Key")
        let (data, response) = try await URLSession.shared.data(for: request)
        try validate(response, data: data)
        return try JSONDecoder().decode(PatchDownload.self, from: data).url
    }

    func adminKeys(token: String) async throws -> [KeyRecord] {
        var request = URLRequest(url: baseURL.appending(path: "/v1/admin/keys"))
        request.timeoutInterval = 30
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        let (data, response) = try await URLSession.shared.data(for: request)
        try validate(response, data: data)
        struct Response: Decodable { let keys: [KeyRecord] }
        return try JSONDecoder().decode(Response.self, from: data).keys
    }

    func createKey(label: String, days: Int, token: String) async throws -> KeyRecord {
        var request = URLRequest(url: baseURL.appending(path: "/v1/admin/keys"))
        request.timeoutInterval = 30
        request.httpMethod = "POST"
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONSerialization.data(withJSONObject: ["label": label, "days": days])
        let (data, response) = try await URLSession.shared.data(for: request)
        try validate(response, data: data)
        struct Response: Decodable { let key: KeyRecord }
        return try JSONDecoder().decode(Response.self, from: data).key
    }

    func resetKey(id: String, token: String) async throws -> KeyRecord {
        var request = URLRequest(url: baseURL.appending(path: "/v1/admin/keys/\(id)/reset"))
        request.timeoutInterval = 30
        request.httpMethod = "POST"
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        let (data, response) = try await URLSession.shared.data(for: request)
        try validate(response, data: data)
        struct Response: Decodable { let key: KeyRecord }
        return try JSONDecoder().decode(Response.self, from: data).key
    }

    func setKeyRevoked(id: String, revoked: Bool, token: String) async throws {
        var request = URLRequest(url: baseURL.appending(path: "/v1/admin/keys/\(id)"))
        request.timeoutInterval = 30
        request.httpMethod = "PATCH"
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONSerialization.data(withJSONObject: ["revoked": revoked])
        let (data, response) = try await URLSession.shared.data(for: request)
        try validate(response, data: data)
    }

    func deleteKey(id: String, token: String) async throws {
        var request = URLRequest(url: baseURL.appending(path: "/v1/admin/keys/\(id)"))
        request.timeoutInterval = 30
        request.httpMethod = "DELETE"
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        let (data, response) = try await URLSession.shared.data(for: request)
        try validate(response, data: data)
    }

    func updatePatch(id: String, name: String, description: String, category: String, route: String, token: String) async throws {
        var request = URLRequest(url: baseURL.appending(path: "/v1/admin/patches/\(id)"))
        request.timeoutInterval = 30
        request.httpMethod = "PATCH"
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONSerialization.data(withJSONObject: ["name": name, "description": description, "category": category, "route": route])
        let (data, response) = try await URLSession.shared.data(for: request)
        try validate(response, data: data)
    }

    func setEnabled(id: String, enabled: Bool, token: String) async throws {
        var request = URLRequest(url: baseURL.appending(path: "/v1/admin/patches/\(id)"))
        request.timeoutInterval = 30
        request.httpMethod = "PATCH"
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONSerialization.data(withJSONObject: ["enabled": enabled])
        let (data, response) = try await URLSession.shared.data(for: request)
        try validate(response, data: data)
    }

    func delete(id: String, token: String) async throws {
        var request = URLRequest(url: baseURL.appending(path: "/v1/admin/patches/\(id)"))
        request.timeoutInterval = 30
        request.httpMethod = "DELETE"
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        let (data, response) = try await URLSession.shared.data(for: request)
        try validate(response, data: data)
    }

    func upload(name: String, description: String, category: String, route: String, fileURL: URL, token: String) async throws {
        let data = try Data(contentsOf: fileURL)
        let boundary = "Boundary-\(UUID().uuidString)"
        var body = Data()
        func field(_ key: String, _ value: String) {
            body.append("--\(boundary)\r\n".data(using: .utf8)!)
            body.append("Content-Disposition: form-data; name=\"\(key)\"\r\n\r\n\(value)\r\n".data(using: .utf8)!)
        }
        field("name", name); field("description", description); field("category", category); field("route", route)
        body.append("--\(boundary)\r\n".data(using: .utf8)!)
        body.append("Content-Disposition: form-data; name=\"file\"; filename=\"\(fileURL.lastPathComponent)\"\r\n".data(using: .utf8)!)
        body.append("Content-Type: application/octet-stream\r\n\r\n".data(using: .utf8)!)
        body.append(data); body.append("\r\n--\(boundary)--\r\n".data(using: .utf8)!)
        var request = URLRequest(url: baseURL.appending(path: "/v1/admin/patches"))
        request.timeoutInterval = 180
        request.httpMethod = "POST"
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        request.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
        request.httpBody = body
        let (responseData, response) = try await URLSession.shared.data(for: request)
        try validate(response, data: responseData)
    }

    func replacePatchFile(id: String, fileURL: URL, token: String) async throws {
        let data = try Data(contentsOf: fileURL)
        let boundary = "Boundary-\(UUID().uuidString)"
        var body = Data()
        body.append("--\(boundary)\r\n".data(using: .utf8)!)
        body.append("Content-Disposition: form-data; name=\"file\"; filename=\"\(fileURL.lastPathComponent)\"\r\n".data(using: .utf8)!)
        body.append("Content-Type: application/octet-stream\r\n\r\n".data(using: .utf8)!)
        body.append(data)
        body.append("\r\n--\(boundary)--\r\n".data(using: .utf8)!)
        var request = URLRequest(url: baseURL.appending(path: "/v1/admin/patches/\(id)/file"))
        request.timeoutInterval = 30
        request.httpMethod = "PUT"
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        request.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
        request.httpBody = body
        let (responseData, response) = try await URLSession.shared.data(for: request)
        try validate(response, data: responseData)
    }

    private func validate(_ response: URLResponse, data: Data) throws {
        guard let http = response as? HTTPURLResponse else { throw PatchAPIError.badResponse }
        guard (200..<300).contains(http.statusCode) else {
            let payload = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
            let message = payload?["error"] as? String ?? "Respuesta HTTP no válida"
            if http.statusCode == 401 { throw PatchAPIError.server("Token de administrador incorrecto. Comprueba el token configurado en el servidor.") }
            if http.statusCode == 403 { throw PatchAPIError.server("Acceso denegado. La KEY no es válida o no tiene permisos.") }
            if http.statusCode == 503 && message == "admin_not_configured" { throw PatchAPIError.server("El servidor todavía no tiene configurado PATCH_ADMIN_TOKEN.") }
            if http.statusCode == 413 { throw PatchAPIError.server("El archivo supera el límite permitido de 100 MB.") }
            throw PatchAPIError.server("HTTP \(http.statusCode): \(message)")
        }
    }
}

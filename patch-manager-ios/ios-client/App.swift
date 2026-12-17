import SwiftUI

@main
struct PatchClientApp: App {
    var body: some Scene { WindowGroup { ClientView() } }
}

struct ClientView: View {
    @AppStorage("patch.customer.key") private var accessKey = ""
    @AppStorage("patch.active.routes") private var activeRoutesJSON = "{}"
    @State private var patches: [PatchRecord] = []
    @State private var activeByRoute: [String: String] = [:]
    @State private var enteredKey = ""
    @State private var keyValid = false
    @State private var keyLabel = ""
    @State private var expiresAt = ""
    @State private var category = "Todos"
    @State private var busyID: String?
    @State private var loading = false
    @State private var error: String?
    @State private var downloaded: Set<String> = []
    private let red = Color(red: 0.10, green: 0.39, blue: 1.0)
    private let panel = Color(red: 0.075, green: 0.105, blue: 0.16)

    private var visiblePatches: [PatchRecord] {
        category == "Todos" ? patches : patches.filter { $0.category == category }
    }

    var body: some View {
        NavigationStack {
            ZStack {
                Color.black.ignoresSafeArea()
                if keyValid { catalogView } else { keyView }
                if loading || busyID != nil {
                    ProgressView().tint(red).padding(22).background(panel, in: RoundedRectangle(cornerRadius: 16))
                }
            }
            .preferredColorScheme(.dark)
            .task {
                if let data = activeRoutesJSON.data(using: .utf8), let saved = try? JSONDecoder().decode([String: String].self, from: data) { activeByRoute = saved }
                if !accessKey.isEmpty { await authenticate(accessKey) }
            }
            .onChange(of: activeByRoute) { value in
                if let data = try? JSONEncoder().encode(value) { activeRoutesJSON = String(data: data, encoding: .utf8) ?? "{}" }
            }
            .alert("Patch Manager", isPresented: Binding(get: { error != nil }, set: { if !$0 { error = nil } })) {
                Button("OK", role: .cancel) { error = nil }
            } message: { Text(error ?? "") }
        }
    }

    private var keyView: some View {
        VStack(spacing: 22) {
            Spacer()
            AsyncImage(url: URL(string: "https://raw.githubusercontent.com/conetalfred/live-bot-manager/main/apps/web/public/assets/alfred_ios/icons/logo.webp")) { phase in
                if let image = phase.image { image.resizable().scaledToFit() }
                else { Text("A").font(.system(size: 48, weight: .black, design: .rounded)).foregroundStyle(.blue) }
            }.frame(width: 100, height: 82)
            VStack(spacing: 7) {
                Text("PATCH MANAGER").font(.system(size: 29, weight: .heavy, design: .rounded)).foregroundStyle(.white)
                Text("ACCESO PRIVADO · FREE FIRE").font(.caption.bold()).tracking(1.5).foregroundStyle(.gray)
            }
            VStack(alignment: .leading, spacing: 14) {
                Label("Activar acceso", systemImage: "key.fill").font(.headline).foregroundStyle(.white)
                SecureField("Introduce tu KEY", text: $enteredKey)
                    .textInputAutocapitalization(.characters).autocorrectionDisabled()
                    .padding(16).background(Color.black, in: RoundedRectangle(cornerRadius: 13))
                    .overlay(RoundedRectangle(cornerRadius: 13).stroke(.white.opacity(0.1), lineWidth: 1))
                Button { Task { await authenticate(enteredKey) } } label: {
                    Label("VERIFICAR KEY", systemImage: "lock.open.fill").font(.headline)
                        .frame(maxWidth: .infinity).padding(.vertical, 15)
                }.buttonStyle(.borderedProminent).tint(red).disabled(enteredKey.trimmingCharacters(in: .whitespaces).isEmpty || loading)
                Text("Tu KEY es personal y tiene una fecha de vencimiento.").font(.caption).foregroundStyle(.gray)
            }
            .padding(20).background(panel, in: RoundedRectangle(cornerRadius: 20))
            .overlay(RoundedRectangle(cornerRadius: 20).stroke(.white.opacity(0.07), lineWidth: 1))
            Spacer()
            Text("PATCH MANAGER · CLIENT").font(.caption2.bold()).tracking(2).foregroundStyle(.gray)
        }.padding(22)
    }

    private var catalogView: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                HStack(alignment: .center) {
                    VStack(alignment: .leading, spacing: 5) {
                        Text("PATCH MANAGER").font(.system(size: 26, weight: .heavy, design: .rounded)).foregroundStyle(.white)
                        Text("FREE FIRE  ·  FREE FIRE MAX").font(.caption.bold()).tracking(1).foregroundStyle(.gray)
                    }
                    Spacer()
                    AsyncImage(url: URL(string: "https://raw.githubusercontent.com/conetalfred/live-bot-manager/main/apps/web/public/assets/alfred_ios/icons/logo.webp")) { phase in
                        if let image = phase.image { image.resizable().scaledToFit() }
                        else { Text("A").font(.system(size: 32, weight: .black)).foregroundStyle(red) }
                    }.frame(width: 64, height: 56)
                }.padding(.top, 10)
                HStack(spacing: 10) {
                    Image(systemName: "checkmark.seal.fill").foregroundStyle(.green)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(keyLabel.isEmpty ? "Acceso activo" : keyLabel).font(.subheadline.bold()).foregroundStyle(.white)
                        Text(expiresAt.isEmpty ? "KEY verificada" : "Vence: " + expiresAt).font(.caption).foregroundStyle(.gray)
                    }
                    Spacer()
                    Button("Salir") { accessKey = ""; keyValid = false; patches = []; enteredKey = "" }
                        .font(.caption.bold()).foregroundStyle(red)
                }.padding(14).background(panel, in: RoundedRectangle(cornerRadius: 14))
                HStack {
                    Label("Patches disponibles", systemImage: "bolt.fill").font(.headline).foregroundStyle(.white)
                    Spacer()
                    Button { Task { await refresh() } } label: { Image(systemName: "arrow.clockwise").foregroundStyle(red).font(.title3) }
                }
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        filterChip("Todos")
                        filterChip("Free Fire")
                        filterChip("Free Fire Max")
                    }
                }
                if visiblePatches.isEmpty {
                    VStack(spacing: 12) {
                        Image(systemName: "square.stack.3d.up").font(.system(size: 42)).foregroundStyle(red)
                        Text("No hay Patches").font(.title3.bold()).foregroundStyle(.white)
                        Text("Todavía no hay archivos publicados en esta categoría.").font(.subheadline).foregroundStyle(.gray).multilineTextAlignment(.center)
                        Button("Actualizar catálogo") { Task { await refresh() } }.buttonStyle(.bordered).tint(red)
                    }.frame(maxWidth: .infinity).padding(.vertical, 44)
                } else {
                    ForEach(visiblePatches) { patch in patchCard(patch) }
                }
            }.padding(18)
        }
        .refreshable { await refresh() }
    }

    private func filterChip(_ title: String) -> some View {
        Button { category = title } label: {
            Text(title).font(.caption.bold()).padding(.horizontal, 15).padding(.vertical, 10)
                .foregroundStyle(category == title ? .white : .gray)
                .background(category == title ? red : panel, in: Capsule())
        }.buttonStyle(.plain)
    }

    private func patchCard(_ patch: PatchRecord) -> some View {
        let routeKey = normalizedRoute(patch.route)
        let isActive = activeByRoute[routeKey] == patch.id
        return VStack(alignment: .leading, spacing: 13) {
            HStack(alignment: .top, spacing: 12) {
                ZStack {
                    RoundedRectangle(cornerRadius: 12).fill(red.opacity(0.15)).frame(width: 48, height: 48)
                    Image(systemName: "shippingbox.fill").font(.title2).foregroundStyle(red)
                }
                VStack(alignment: .leading, spacing: 4) {
                    Text(patch.name).font(.headline).foregroundStyle(.white)
                    Text(patch.category.uppercased()).font(.caption2.bold()).tracking(1).foregroundStyle(red)
                }
                Spacer()
                Text("v\(patch.version)").font(.caption.monospaced()).foregroundStyle(.gray)
            }
            if !patch.description.isEmpty { Text(patch.description).font(.subheadline).foregroundStyle(.secondary) }
            HStack {
                Image(systemName: "point.topleft.down.curvedto.point.bottomright.up").foregroundStyle(.gray)
                Text(patch.route).font(.caption.monospaced()).foregroundStyle(.gray).lineLimit(2)
            }
            HStack {
                Label(downloaded.contains(patch.id) ? "Descargado" : "Listo para descargar", systemImage: downloaded.contains(patch.id) ? "checkmark.circle.fill" : "icloud.and.arrow.down")
                    .font(.caption).foregroundStyle(downloaded.contains(patch.id) ? .green : .gray)
                Spacer()
                Button { Task { await toggle(patch) } } label: {
                    Text(isActive ? "DESACTIVAR" : "DESCARGAR Y ACTIVAR")
                        .font(.caption.bold()).padding(.horizontal, 14).padding(.vertical, 11)
                }.buttonStyle(.borderedProminent).tint(isActive ? .gray : red)
            }
        }
        .padding(16).background(panel, in: RoundedRectangle(cornerRadius: 18))
        .overlay(RoundedRectangle(cornerRadius: 18).stroke(isActive ? Color.green.opacity(0.7) : .white.opacity(0.07), lineWidth: 1))
    }

    private func normalizedRoute(_ route: String) -> String { "/" + route.split(separator: "/").joined(separator: "/") }

    @MainActor private func authenticate(_ key: String) async {
        loading = true
        defer { loading = false }
        do {
            let result = try await PatchAPI.shared.validateKey(key.trimmingCharacters(in: .whitespacesAndNewlines))
            guard result.valid else { throw PatchAPIError.server("KEY inválida o vencida.") }
            accessKey = key.trimmingCharacters(in: .whitespacesAndNewlines)
            enteredKey = accessKey
            keyLabel = result.label ?? ""
            expiresAt = result.expires_at ?? ""
            keyValid = true
            await refresh()
        } catch { self.error = error.localizedDescription; keyValid = false }
    }

    @MainActor private func refresh() async {
        do { patches = try await PatchAPI.shared.catalog(key: accessKey) }
        catch { self.error = error.localizedDescription; if (error as? PatchAPIError)?.localizedDescription.contains("403") == true { keyValid = false } }
    }

    private func toggle(_ patch: PatchRecord) async {
        let routeKey = normalizedRoute(patch.route)
        if activeByRoute[routeKey] == patch.id {
            activeByRoute.removeValue(forKey: routeKey)
            return
        }
        busyID = patch.id
        defer { busyID = nil }
        do {
            let url = try await PatchAPI.shared.downloadURL(id: patch.id, key: accessKey)
            var request = URLRequest(url: url)
            request.timeoutInterval = 180
            let (data, response) = try await URLSession.shared.data(for: request)
            guard (response as? HTTPURLResponse).map({ (200..<300).contains($0.statusCode) }) == true else { throw PatchAPIError.server("No se pudo descargar el archivo.") }
            let safeName = URL(fileURLWithPath: patch.original_filename).lastPathComponent
            let destination = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appending(path: safeName)
            try data.write(to: destination, options: .atomic)
            downloaded.insert(patch.id)
            // Solo puede quedar un Patch activo por ruta; otras rutas no se afectan.
            activeByRoute[routeKey] = patch.id
        } catch { self.error = error.localizedDescription }
    }
}

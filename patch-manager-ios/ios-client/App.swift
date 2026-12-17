import SwiftUI

@main
struct PatchClientApp: App {
    init() {
        // Inicializa el backend de sandbox de 3106 (kernel / bad_query / worse_query).
        // Debe ejecutarse antes de cualquier resolve/replace de contenedor.
        SandboxAccess.prepare()
    }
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
    @State private var selectedTab = 1
    @State private var busyID: String?
    @State private var loading = false
    @State private var error: String?
    @State private var downloaded: Set<String> = []
    private let red = Color(red: 0.96, green: 0.10, blue: 0.18)
    private let panel = Color.primary

    private var visiblePatches: [PatchRecord] {
        category == "Todos" ? patches : patches.filter { $0.category == category }
    }

    var body: some View {
        GeometryReader { geometry in
            ZStack {
                Color(red: 0.965, green: 0.97, blue: 0.98).ignoresSafeArea()
                AsyncImage(url: URL(string: "https://raw.githubusercontent.com/conetalfred/live-bot-manager/main/apps/web/public/assets/alfred_ios/icons/logo.webp")) { phase in
                    if let image = phase.image {
                        image.resizable().scaledToFit()
                    }
                }
                .frame(width: min(geometry.size.width * 0.92, 520),
                       height: min(geometry.size.height * 0.62, 520))
                .opacity(0.13)
                .blur(radius: 0.6)
                .allowsHitTesting(false)
                .accessibilityHidden(true)
                Group {
                    if keyValid {
                        catalogView
                    } else {
                        keyView
                            .frame(maxWidth: 520)
                            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .center)
                    }
                }
                .frame(width: geometry.size.width, height: geometry.size.height)
                if loading || busyID != nil {
                    ProgressView().tint(red).padding(22).background(panel, in: RoundedRectangle(cornerRadius: 16))
                }
            }
            .frame(width: geometry.size.width, height: geometry.size.height)
        }
        .ignoresSafeArea(.all)
        .preferredColorScheme(.light)
        .task {
            if let data = activeRoutesJSON.data(using: .utf8), let saved = try? JSONDecoder().decode([String: String].self, from: data) { activeByRoute = saved }
            if !accessKey.isEmpty { await authenticate(accessKey) }
        }
        .task(id: keyValid) {
            guard keyValid else { return }
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 30_000_000_000)
                if !Task.isCancelled { await refresh() }
            }
        }
        .onChange(of: activeByRoute) { value in
            if let data = try? JSONEncoder().encode(value) { activeRoutesJSON = String(data: data, encoding: .utf8) ?? "{}" }
        }
        .alert("Patch Manager", isPresented: Binding(get: { error != nil }, set: { if !$0 { error = nil } })) {
            Button("OK", role: .cancel) { error = nil }
        } message: { Text(error ?? "") }
    }

    private var keyView: some View {
        VStack(spacing: 16) {
            Spacer()
            AsyncImage(url: URL(string: "https://raw.githubusercontent.com/conetalfred/live-bot-manager/main/apps/web/public/assets/alfred_ios/icons/logo.webp")) { phase in
                if let image = phase.image { image.resizable().scaledToFit() }
                else { Text("A").font(.system(size: 48, weight: .black, design: .rounded)).foregroundStyle(red) }
            }.frame(width: 76, height: 66)
            VStack(spacing: 7) {
                Text("PATCH MANAGER").font(.system(size: 29, weight: .heavy, design: .rounded)).foregroundStyle(.white)
                Text("ACCESO PRIVADO · FREE FIRE").font(.caption.bold()).tracking(1.5).foregroundStyle(.secondary)
            }
            VStack(alignment: .leading, spacing: 14) {
                Label("Activar acceso", systemImage: "key.fill").font(.headline).foregroundStyle(.white)
                SecureField("Introduce tu KEY", text: $enteredKey)
                    .textInputAutocapitalization(.characters).autocorrectionDisabled()
                    .padding(16).background(Color(red: 0.97, green: 0.97, blue: 0.98), in: RoundedRectangle(cornerRadius: 13))
                    .overlay(RoundedRectangle(cornerRadius: 13).stroke(.black.opacity(0.1), lineWidth: 1))
                Button { Task { await authenticate(enteredKey) } } label: {
                    Label("VERIFICAR KEY", systemImage: "lock.open.fill").font(.headline)
                        .frame(maxWidth: .infinity).padding(.vertical, 15)
                }.buttonStyle(.borderedProminent).tint(red).disabled(enteredKey.trimmingCharacters(in: .whitespaces).isEmpty || loading)
                Text("Tu KEY es personal y tiene una fecha de vencimiento.").font(.caption).foregroundStyle(.gray)
            }
            .padding(16).background(panel, in: RoundedRectangle(cornerRadius: 18))
            .overlay(RoundedRectangle(cornerRadius: 18).stroke(.white.opacity(0.09), lineWidth: 1))
            Spacer()
            Text("PATCH MANAGER · CLIENT").font(.caption2.bold()).tracking(2).foregroundStyle(.gray)
        }.padding(22)
    }

    private var catalogView: some View {
        VStack(spacing: 0) {
            Group {
                if selectedTab == 0 { homeContent }
                else if selectedTab == 1 { packagesContent }
                else { settingsContent }
            }
            HStack(spacing: 5) {
                navigationItem("Inicio", icon: "house.fill", index: 0)
                navigationItem("Paquetes", icon: "shippingbox.fill", index: 1)
                navigationItem("Ajustes", icon: "gearshape.fill", index: 2)
            }
            .padding(7)
            .background(Color.white, in: RoundedRectangle(cornerRadius: 20))
            .overlay(RoundedRectangle(cornerRadius: 20).stroke(.white.opacity(0.13), lineWidth: 1))
            .padding(.horizontal, 12).padding(.top, 7).padding(.bottom, 7)
        }
        .background(Color(red: 0.965, green: 0.97, blue: 0.98))
    }

    private func navigationItem(_ title: String, icon: String, index: Int) -> some View {
        Button { selectedTab = index } label: {
            VStack(spacing: 5) {
                Image(systemName: icon).font(.system(size: 19, weight: .semibold))
                Text(title).font(.caption2.weight(.semibold))
            }
            .foregroundStyle(selectedTab == index ? red : .gray)
            .frame(maxWidth: .infinity).padding(.vertical, 10)
            .background(selectedTab == index ? red.opacity(0.16) : .clear, in: Capsule())
        }.buttonStyle(.plain)
    }

    private var homeContent: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                brandHeader
                VStack(alignment: .leading, spacing: 10) {
                    Text("BIENVENIDO").font(.caption.bold()).tracking(2).foregroundStyle(red)
                    Text("Tus patches, siempre actualizados.").font(.system(size: 24, weight: .bold, design: .rounded)).foregroundStyle(.white)
                    Text("Explora el catálogo y descarga los paquetes disponibles para tu juego.").font(.subheadline).foregroundStyle(.gray)
                    Button { selectedTab = 1 } label: {
                        Label("VER PAQUETES", systemImage: "shippingbox.fill").frame(maxWidth: .infinity).padding(.vertical, 14)
                    }.buttonStyle(.borderedProminent).tint(red)
                }.padding(20).background(panel, in: RoundedRectangle(cornerRadius: 20))
                HStack(spacing: 12) {
                    homeStat("PAQUETES", value: String(patches.count), icon: "shippingbox.fill")
                    homeStat("KEY", value: "ACTIVA", icon: "checkmark.seal.fill")
                }
                VStack(alignment: .leading, spacing: 12) {
                    Text("PAQUETES RECIENTES").font(.caption.bold()).tracking(1.3).foregroundStyle(.gray)
                    ForEach(Array(patches.prefix(3))) { patch in
                        HStack(spacing: 12) {
                            Image(systemName: "cloud.fill").foregroundStyle(red).font(.title2)
                            VStack(alignment: .leading, spacing: 3) {
                                Text(patch.name).font(.subheadline.bold()).foregroundStyle(.white)
                                Text("v\(patch.version) · \(patch.category)").font(.caption).foregroundStyle(.gray)
                            }
                            Spacer()
                        }.padding(14).background(panel, in: RoundedRectangle(cornerRadius: 15))
                    }
                    if patches.isEmpty { Text("No hay paquetes publicados todavía.").foregroundStyle(.gray).frame(maxWidth: .infinity).padding(25) }
                }
            }
            .padding(14)
            .frame(maxWidth: 900)
            .frame(maxWidth: .infinity)
        }
    }

    private var brandHeader: some View {
        HStack(spacing: 12) {
            AsyncImage(url: URL(string: "https://raw.githubusercontent.com/conetalfred/live-bot-manager/main/apps/web/public/alfred-ios-icon.png")) { phase in
                if let image = phase.image { image.resizable().scaledToFit() }
                else { Text("A").font(.system(size: 34, weight: .black)).foregroundStyle(red) }
            }.frame(width: 58, height: 54)
            VStack(alignment: .leading, spacing: 3) {
                Text("PATCH MANAGER").font(.system(size: 22, weight: .heavy, design: .rounded)).foregroundStyle(.white)
                Text("FREE FIRE · FREE FIRE MAX").font(.caption2.bold()).tracking(1).foregroundStyle(.gray)
            }
            Spacer()
            Button { Task { await refresh() } } label: {
                Image(systemName: "arrow.clockwise").foregroundStyle(red).font(.title3)
            }
        }.padding(.top, 12).padding(.horizontal, 18)
    }

    private func homeStat(_ title: String, value: String, icon: String) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Image(systemName: icon).foregroundStyle(red)
            Text(value).font(.title2.bold()).foregroundStyle(.white)
            Text(title).font(.caption2.bold()).foregroundStyle(.gray)
        }.frame(maxWidth: .infinity, alignment: .leading).padding(15).background(panel, in: RoundedRectangle(cornerRadius: 16))
    }

    private var settingsContent: some View {
        ScrollView {
            VStack(spacing: 14) {
                brandHeader
                HStack {
                    Image(systemName: "key.fill").foregroundStyle(red).font(.title2)
                    VStack(alignment: .leading, spacing: 4) {
                        Text(keyLabel.isEmpty ? "Acceso activo" : keyLabel).font(.headline).foregroundStyle(.white)
                        Text(expiresAt.isEmpty ? "KEY verificada" : "Vence: " + expiresAt).font(.caption).foregroundStyle(.gray)
                    }
                    Spacer()
                    Image(systemName: "checkmark.seal.fill").foregroundStyle(.green)
                }.padding(17).background(panel, in: RoundedRectangle(cornerRadius: 17))
                settingLine("Idioma", value: "Español", icon: "character")
                settingLine("Apariencia", value: "Claro", icon: "sun.max.fill")
                settingLine("Modo de activación", value: "Modo remoto", icon: "switch.2")
                settingLine("Dispositivo", value: UIDevice.current.model, icon: "iphone")
                Button(role: .destructive) {
                    accessKey = ""; keyValid = false; patches = []; enteredKey = ""
                } label: {
                    Label("Cerrar sesión", systemImage: "rectangle.portrait.and.arrow.right").frame(maxWidth: .infinity).padding(16)
                }.background(panel, in: RoundedRectangle(cornerRadius: 16))
            }
            .padding(14)
            .frame(maxWidth: 900)
            .frame(maxWidth: .infinity)
        }
    }

    private func settingLine(_ title: String, value: String, icon: String) -> some View {
        HStack(spacing: 12) {
            Image(systemName: icon).foregroundStyle(red).frame(width: 40, height: 40).background(red.opacity(0.12), in: RoundedRectangle(cornerRadius: 12))
            VStack(alignment: .leading, spacing: 3) {
                Text(title).foregroundStyle(.white).font(.subheadline.bold())
                Text(value).foregroundStyle(.gray).font(.caption)
            }
            Spacer()
            Image(systemName: "chevron.right").foregroundStyle(.gray).font(.caption)
        }.padding(15).background(panel, in: RoundedRectangle(cornerRadius: 16))
    }

    private var packagesContent: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                HStack(alignment: .center) {
                    VStack(alignment: .leading, spacing: 5) {
                        Text("PATCH MANAGER").font(.system(size: 22, weight: .heavy, design: .rounded)).foregroundStyle(.white)
                        Text("FREE FIRE  ·  FREE FIRE MAX").font(.caption.bold()).tracking(1).foregroundStyle(.gray)
                    }
                    Spacer()
                    AsyncImage(url: URL(string: "https://raw.githubusercontent.com/conetalfred/live-bot-manager/main/apps/web/public/alfred-ios-icon.png")) { phase in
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
                Text("Los paquetes se descargan en Archivos, dentro de Patch Manager. iOS no permite modificar directamente los archivos de otras aplicaciones.")
                    .font(.caption).foregroundStyle(.gray).fixedSize(horizontal: false, vertical: true)
                    .padding(12).frame(maxWidth: .infinity, alignment: .leading)
                    .background(panel, in: RoundedRectangle(cornerRadius: 12))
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
            }
            .padding(13)
            .frame(maxWidth: 900)
            .frame(maxWidth: .infinity)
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
        return HStack(spacing: 16) {
            Image(systemName: "cloud.fill").font(.system(size: 24, weight: .semibold)).foregroundStyle(red).frame(width: 42)
            VStack(alignment: .leading, spacing: 5) {
                Text(patch.name).font(.headline).foregroundStyle(.white)
                Text("v\(patch.version)  ·  \(patch.category)").font(.caption).foregroundStyle(.gray)
                if !patch.description.isEmpty { Text(patch.description).font(.caption2).foregroundStyle(.secondary).lineLimit(2) }
            }
            Spacer(minLength: 4)
            Button { Task { await toggle(patch) } } label: {
                Image(systemName: isActive ? "checkmark.icloud.fill" : "icloud.and.arrow.down")
                    .font(.system(size: 25, weight: .medium)).foregroundStyle(isActive ? .green : red)
                    .frame(width: 42, height: 48)
            }
            .accessibilityLabel(isActive ? "Desactivar y eliminar archivo" : "Descargar paquete")
            .buttonStyle(.plain).disabled(busyID == patch.id)
        }
        .padding(13).background(panel, in: RoundedRectangle(cornerRadius: 17))
        .overlay(RoundedRectangle(cornerRadius: 17).stroke(isActive ? Color.green.opacity(0.7) : red.opacity(0.16), lineWidth: 1))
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
        } catch {
            accessKey = ""; keyValid = false; patches = []; enteredKey = ""
            self.error = error.localizedDescription
        }
    }

    @MainActor private func refresh() async {
        do { patches = try await PatchAPI.shared.catalog(key: accessKey) }
        catch {
            let message = error.localizedDescription
            if message.contains("HTTP 401") || message.contains("HTTP 403") {
                accessKey = ""; keyValid = false; patches = []; enteredKey = ""; keyLabel = ""; expiresAt = ""
            }
            self.error = message
        }
    }

    private func packageURL(for patch: PatchRecord) throws -> URL {
        let fileName = URL(fileURLWithPath: patch.original_filename).lastPathComponent
        guard !fileName.isEmpty, fileName != ".", fileName != ".." else {
            throw PatchAPIError.server("El nombre del archivo descargado no es válido.")
        }
        return FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appending(path: fileName)
    }

    private func removeDownloadedPackage(for patch: PatchRecord) throws {
        let destination = try packageURL(for: patch)
        if FileManager.default.fileExists(atPath: destination.path) {
            try FileManager.default.removeItem(at: destination)
        }
        downloaded.remove(patch.id)
    }

    private func toggle(_ patch: PatchRecord) async {
        let routeKey = normalizedRoute(patch.route)
        if activeByRoute[routeKey] == patch.id {
            // Desactivar: por ahora solo quitamos el estado local y el archivo
            // descargado. La restauración del original usa el backup de 3106
            // si se guardó en el apply anterior.
            do {
                try removeDownloadedPackage(for: patch)
                activeByRoute.removeValue(forKey: routeKey)
            } catch { self.error = error.localizedDescription }
            return
        }
        busyID = patch.id
        defer { busyID = nil }
        do {
            // Al cambiar de Patch en la misma ruta, retirar el paquete anterior.
            if let previousID = activeByRoute[routeKey],
               let previousPatch = patches.first(where: { $0.id == previousID }) {
                try removeDownloadedPackage(for: previousPatch)
            }
            let url = try await PatchAPI.shared.downloadURL(id: patch.id, key: accessKey)
            var request = URLRequest(url: url)
            request.timeoutInterval = 180
            let (data, response) = try await URLSession.shared.data(for: request)
            guard (response as? HTTPURLResponse).map({ (200..<300).contains($0.statusCode) }) == true else {
                throw PatchAPIError.server("No se pudo descargar el archivo.")
            }
            guard !data.isEmpty else {
                throw PatchAPIError.server("El servidor devolvió un archivo vacío.")
            }
            let destination = try packageURL(for: patch)
            try data.write(to: destination, options: .atomic)
            downloaded.insert(patch.id)

            // Aplicar dentro del contenedor de Free Fire / Free Fire Max
            // usando el motor de 3106 (SandboxAccess + FileReplaceService).
            let result = try PatchApplyService.apply(
                fileURL: destination,
                route: patch.route,
                category: patch.category,
                appDisplayName: patch.name
            )
            activeByRoute[routeKey] = patch.id
            #if DEBUG
            print("Patch aplicado: \(result.targetPath) (\(result.bytesWritten) bytes) backup=\(result.backupPath ?? "nil")")
            #endif
        } catch {
            self.error = error.localizedDescription
        }
    }
}

// Build includes Files app access for downloaded Patch Manager packages.
// Rebuild after Info.plist XcodeGen path correction.

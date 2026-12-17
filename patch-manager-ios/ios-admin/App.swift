import SwiftUI
import UniformTypeIdentifiers

@main
struct PatchAdminApp: App {
    var body: some Scene { WindowGroup { AdminView() } }
}

struct AdminView: View {
    @State private var token = ""
    @State private var patches: [PatchRecord] = []
    @State private var keys: [KeyRecord] = []
    @State private var name = ""
    @State private var detail = ""
    @State private var route = ""
    @State private var category = "Free Fire"
    @State private var selectedFile: URL?
    @State private var showImporter = false
    @State private var importingForEdit = false
    @State private var editingPatch: PatchRecord?
    @State private var editName = ""
    @State private var editDetail = ""
    @State private var editRoute = ""
    @State private var editCategory = "Free Fire"
    @State private var editFile: URL?
    @State private var showKeys = false
    @State private var keyLabel = ""
    @State private var keyDays = 30
    @State private var generatedKey: String?
    @State private var keyToDelete: KeyRecord?
    @State private var busy = false
    @State private var connected = false
    @State private var error: String?
    private let red = Color(red: 0.96, green: 0.10, blue: 0.18)
    private let panel = Color.primary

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
                VStack(spacing: 0) {
                    header
                    if connected {
                        ScrollView {
                            VStack(alignment: .leading, spacing: 12) {
                                if showKeys { keysPanel } else { uploadPanel; patchesPanel }
                            }
                            .frame(maxWidth: 900)
                            .frame(maxWidth: .infinity)
                            .padding(.horizontal, geometry.size.width > 700 ? 22 : 12)
                            .padding(.top, 8)
                            .padding(.bottom, 24)
                        }
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                        HStack(spacing: 8) {
                            tabButton("Inicio", icon: "house.fill", selected: !showKeys) { showKeys = false }
                            tabButton("KEYs", icon: "key.fill", selected: showKeys) { showKeys = true; Task { await loadKeys() } }
                        }
                        .padding(7)
                        .background(Color.white, in: RoundedRectangle(cornerRadius: 20))
                        .overlay(RoundedRectangle(cornerRadius: 20).stroke(.black.opacity(0.12), lineWidth: 1))
                        .padding(.horizontal, 12).padding(.top, 7).padding(.bottom, 7)
                    } else {
                        loginView
                            .frame(maxWidth: 520)
                            .frame(maxWidth: 520)
                            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .center)
                            .padding(.horizontal, 18).padding(.vertical, 24)
                    }
                }
                .frame(width: geometry.size.width, height: geometry.size.height)
                if busy {
                    VStack(spacing: 10) {
                        ProgressView().tint(.white)
                        Text("Procesando…").font(.caption.bold()).foregroundStyle(.white)
                    }
                    .padding(.horizontal, 22).padding(.vertical, 16)
                    .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 16))
                }
            }
        }
        .ignoresSafeArea(.all)
        .preferredColorScheme(.light)
        .fileImporter(isPresented: $showImporter, allowedContentTypes: [.item], allowsMultipleSelection: false) { result in
            switch result {
            case .success(let urls):
                if importingForEdit { editFile = urls.first }
                else { selectedFile = urls.first }
            case .failure(let e):
                error = "No se pudo abrir o leer el archivo: " + e.localizedDescription
            }
            importingForEdit = false
        }
        .sheet(item: $editingPatch) { _ in editSheet }
        .alert("NEX Patches", isPresented: Binding(get: { error != nil }, set: { if !$0 { error = nil } })) {
            Button("OK", role: .cancel) { error = nil }
        } message: { Text(error ?? "") }
        .confirmationDialog("Eliminar esta KEY permanentemente?", isPresented: Binding(get: { keyToDelete != nil }, set: { if !$0 { keyToDelete = nil } }), titleVisibility: .visible) {
            Button("Eliminar definitivamente", role: .destructive) { if let key = keyToDelete { Task { await deleteKey(key) } }; keyToDelete = nil }
            Button("Cancelar", role: .cancel) { keyToDelete = nil }
        } message: { Text("Esta acción borra el registro y no se puede deshacer.") }
        .alert("KEY creada o reseteada", isPresented: Binding(get: { generatedKey != nil }, set: { if !$0 { generatedKey = nil } })) {
            Button("Copiar y cerrar") { if let key = generatedKey { UIPasteboard.general.string = key }; generatedKey = nil }
            Button("Cerrar", role: .cancel) { generatedKey = nil }
        } message: { Text(generatedKey ?? "") }
    }

    private var loginView: some View {
        VStack(alignment: .leading, spacing: 15) {
            HStack(spacing: 10) {
                Image(systemName: "lock.shield.fill").font(.title2).foregroundStyle(red)
                    .frame(width: 44, height: 44).background(red.opacity(0.14), in: RoundedRectangle(cornerRadius: 13))
                VStack(alignment: .leading, spacing: 3) {
                    Text("Acceso seguro").font(.headline).foregroundStyle(.white)
                    Text("Conecta con el panel de administración").font(.caption).foregroundStyle(.secondary)
                }
                Spacer()
            }
            SecureField("Token de administrador", text: $token)
                .textInputAutocapitalization(.never).autocorrectionDisabled()
                .padding(14).background(Color(red: 0.97, green: 0.97, blue: 0.98), in: RoundedRectangle(cornerRadius: 12))
                .overlay(RoundedRectangle(cornerRadius: 12).stroke(.white.opacity(0.1), lineWidth: 1))
            Button { Task { await connect() } } label: {
                Label("CONECTAR AL SERVIDOR", systemImage: "bolt.horizontal.circle.fill")
                    .font(.subheadline.bold()).frame(maxWidth: .infinity).padding(.vertical, 14)
            }.buttonStyle(.borderedProminent).tint(red)
                .disabled(token.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || busy)
            Text("El token autentica únicamente las operaciones de administración.")
                .font(.caption2).foregroundStyle(.gray)
        }.padding(18).background(panel, in: RoundedRectangle(cornerRadius: 18))
            .overlay(RoundedRectangle(cornerRadius: 18).stroke(.white.opacity(0.08), lineWidth: 1))
    }

    private var header: some View {
        HStack(spacing: 11) {
            AsyncImage(url: URL(string: "https://raw.githubusercontent.com/conetalfred/live-bot-manager/main/apps/web/public/assets/alfred_ios/icons/logo.webp")) { phase in
                if let image = phase.image { image.resizable().scaledToFit() }
                else { Text("A").font(.system(size: 27, weight: .black)).foregroundStyle(red) }
            }.frame(width: 42, height: 42)
            VStack(alignment: .leading, spacing: 2) {
                Text("NEX PATCHES").font(.system(size: 19, weight: .black, design: .rounded)).tracking(0.7).foregroundStyle(.white)
                Text(connected ? "ADMINISTRACIÓN · EN LÍNEA" : "SECURE PACKAGE STUDIO")
                    .font(.system(size: 9, weight: .bold)).tracking(1.3).foregroundStyle(connected ? .green : .gray)
            }
            Spacer()
            if connected {
                Button { Task { await refreshAll() } } label: {
                    Image(systemName: "arrow.clockwise").foregroundStyle(.white).frame(width: 36, height: 36).background(.white.opacity(0.08), in: Circle())
                }
                Button { connected = false; patches = []; keys = [] } label: {
                    Image(systemName: "rectangle.portrait.and.arrow.right").foregroundStyle(red).frame(width: 36, height: 36).background(red.opacity(0.12), in: Circle())
                }
            } else {
                Text("ADMIN").font(.caption2.bold()).tracking(1).foregroundStyle(red)
                    .padding(.horizontal, 10).padding(.vertical, 7).background(red.opacity(0.12), in: Capsule())
            }
        }.padding(.horizontal, 16).padding(.top, 7).padding(.bottom, 9).background(Color.white)
    }

    private func panelCard<Content: View>(@ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 12, content: content).padding(12)
            .background(panel, in: RoundedRectangle(cornerRadius: 17))
            .overlay(RoundedRectangle(cornerRadius: 20).stroke(.white.opacity(0.07), lineWidth: 1))
    }
    private func sectionTitle(_ title: String, icon: String) -> some View {
        Label(title, systemImage: icon).font(.headline).foregroundStyle(.white)
    }
    private func tabButton(_ title: String, icon: String, selected: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Label(title, systemImage: icon).font(.subheadline.bold()).frame(maxWidth: .infinity).padding(.vertical, 14)
                .foregroundStyle(selected ? .white : .gray)
                .background(selected ? red : panel, in: RoundedRectangle(cornerRadius: 13))
        }.buttonStyle(.plain)
    }
    private func input(_ title: String, text: Binding<String>, axis: Axis = .horizontal) -> some View {
        TextField(title, text: text, axis: axis).padding(14).background(Color(red: 0.97, green: 0.97, blue: 0.98), in: RoundedRectangle(cornerRadius: 12))
            .foregroundStyle(.white).tint(red)
    }

    private var uploadPanel: some View {
        panelCard {
            sectionTitle("Publicar nuevo Patch", icon: "shippingbox.fill")
            input("Nombre del Patch", text: $name)
            input("Ruta de destino (ej. files/patch)", text: $route)
            input("Descripción para el usuario", text: $detail)
            VStack(alignment: .leading, spacing: 8) {
                Text("JUEGO").font(.caption.bold()).foregroundStyle(.gray)
                Picker("Juego", selection: $category) {
                    Text("Free Fire").tag("Free Fire")
                    Text("Free Fire MAX").tag("Free Fire Max")
                }.pickerStyle(.segmented).tint(red)
            }
            Button { importingForEdit = false; showImporter = true } label: {
                HStack(spacing: 12) {
                    Image(systemName: "doc.badge.plus").font(.title2)
                    VStack(alignment: .leading, spacing: 3) {
                        Text(selectedFile?.lastPathComponent ?? "Seleccionar archivo").font(.subheadline.bold()).lineLimit(1)
                        Text(selectedFile == nil ? "Explora Archivos en tu iPhone" : "Archivo listo para subir").font(.caption).foregroundStyle(.white.opacity(0.7))
                    }
                    Spacer()
                    Image(systemName: "folder").font(.title3)
                }.foregroundStyle(red).padding(16).frame(maxWidth: .infinity, alignment: .leading)
                    .background(red.opacity(0.12), in: RoundedRectangle(cornerRadius: 14))
                    .overlay(RoundedRectangle(cornerRadius: 14).stroke(red.opacity(0.55), style: StrokeStyle(lineWidth: 1, dash: [6,4])))
            }.buttonStyle(.plain)
            Button { upload() } label: {
                Label("PUBLICAR EN CATÁLOGO", systemImage: "arrow.up.circle.fill").font(.headline)
                    .frame(maxWidth: .infinity).padding(.vertical, 15)
            }.buttonStyle(.borderedProminent).tint(red).disabled(busy || token.isEmpty || selectedFile == nil || name.trimmingCharacters(in: .whitespaces).isEmpty || route.trimmingCharacters(in: .whitespaces).isEmpty)
        }
    }

    private var patchesPanel: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text("PATCHES PUBLICADOS").font(.headline).foregroundStyle(.white)
                Spacer()
                Button { Task { await refreshAll() } } label: { Image(systemName: "arrow.clockwise").foregroundStyle(red) }
            }
            if patches.isEmpty {
                panelCard { Text("Todavía no hay patches.").foregroundStyle(.gray).frame(maxWidth: .infinity).padding(12) }
            }
            ForEach(patches) { patch in
                panelCard {
                    HStack(spacing: 12) {
                        Image(systemName: "cube.transparent").font(.title2).foregroundStyle(red).frame(width: 48, height: 48).background(red.opacity(0.13), in: RoundedRectangle(cornerRadius: 13))
                        VStack(alignment: .leading, spacing: 5) {
                            Text(patch.name).font(.headline).foregroundStyle(.white)
                            Text("ID \(patch.id.prefix(8))...").font(.caption2).foregroundStyle(.gray)
                        }
                        Spacer()
                        Text(patch.enabledLabel).font(.caption.bold()).foregroundStyle((patch.enabled ?? true) ? .green : .orange)
                    }
                    Divider().overlay(.white.opacity(0.1))
                    HStack { Text("SECCIÓN").font(.caption2.bold()).foregroundStyle(.gray); Spacer(); Text(patch.category).foregroundStyle(.white) }
                    HStack { Text("VERSIÓN").font(.caption2.bold()).foregroundStyle(.gray); Spacer(); Text("v\(patch.version)").foregroundStyle(.green).bold() }
                    HStack { Text("TAMAÑO").font(.caption2.bold()).foregroundStyle(.gray); Spacer(); Text(ByteCountFormatter.string(fromByteCount: Int64(patch.size_bytes ?? 0), countStyle: .file)).foregroundStyle(.white) }
                    HStack { Text("RUTA").font(.caption2.bold()).foregroundStyle(.gray); Spacer(); Text(patch.route).font(.caption.monospaced()).foregroundStyle(.white).lineLimit(1) }
                    HStack(spacing: 10) {
                        Button {
                            editName = patch.name
                            editDetail = patch.description
                            editRoute = patch.route
                            editCategory = patch.category
                            editFile = nil
                            editingPatch = patch
                        } label: {
                            Label("Editar", systemImage: "pencil").frame(maxWidth: .infinity).padding(.vertical, 9)
                        }.buttonStyle(.bordered).tint(.white)
                        Button(role: .destructive) { Task { await remove(patch) } } label: {
                            Label("Eliminar", systemImage: "trash").frame(maxWidth: .infinity).padding(.vertical, 9)
                        }.buttonStyle(.bordered)
                    }
                    Toggle("Visible para usuarios", isOn: Binding(
                        get: { patch.enabled ?? true },
                        set: { value in Task { await change(patch, enabled: value) } }
                    )).tint(red)
                }
            }
        }
    }

    private var keysPanel: some View {
        VStack(alignment: .leading, spacing: 14) {
            panelCard {
                sectionTitle("Crear KEY de acceso", icon: "key.horizontal.fill")
                input("Nombre o cliente (opcional)", text: $keyLabel)
                VStack(alignment: .leading, spacing: 8) {
                    Text("DURACIÓN PERSONALIZADA").font(.caption.bold()).foregroundStyle(.gray)
                    HStack(spacing: 12) {
                        TextField("Días", value: $keyDays, format: .number)
                            .keyboardType(.numberPad)
                            .font(.title3.bold())
                            .foregroundStyle(.white)
                            .padding(14)
                            .background(Color.black, in: RoundedRectangle(cornerRadius: 12))
                        Text("días").font(.subheadline.bold()).foregroundStyle(.gray)
                        Stepper("", value: $keyDays, in: 1...3650).labelsHidden().tint(red)
                    }
                    Text("Puedes asignar entre 1 y 3650 días a cada KEY.").font(.caption).foregroundStyle(.gray)
                }
                Button { Task { await createKey() } } label: {
                    Label("GENERAR KEY INDIVIDUAL", systemImage: "plus.circle.fill").frame(maxWidth: .infinity).padding(.vertical, 14)
                }.buttonStyle(.borderedProminent).tint(red).disabled(token.isEmpty || busy)
            }
            HStack { Text("KEY DE USUARIOS").font(.headline); Spacer(); Button { Task { await loadKeys() } } label: { Image(systemName: "arrow.clockwise").foregroundStyle(red) } }.foregroundStyle(.white)
            ForEach(keys) { key in
                panelCard {
                    HStack(alignment: .top) {
                        VStack(alignment: .leading, spacing: 5) {
                            Text(key.label?.isEmpty == false ? key.label! : "Usuario sin nombre").font(.headline).foregroundStyle(.white)
                            Text(key.key).font(.caption.monospaced()).foregroundStyle(red)
                            Text("Vence: \(key.expires_at ?? "—")").font(.caption).foregroundStyle(.gray)
                        }
                        Spacer()
                        Text(key.revoked ? "REVOCADA" : "ACTIVA").font(.caption2.bold())
                            .foregroundStyle(key.revoked ? .orange : .green)
                            .padding(.horizontal, 9).padding(.vertical, 5)
                            .background((key.revoked ? Color.orange : Color.green).opacity(0.12), in: Capsule())
                    }
                    HStack(spacing: 7) {
                        Button { UIPasteboard.general.string = key.key; error = "KEY copiada al portapapeles." } label: {
                            Label("Copiar", systemImage: "doc.on.doc").font(.caption.bold()).frame(maxWidth: .infinity).padding(.vertical, 10)
                        }.buttonStyle(.bordered).tint(.white)
                        Button { Task { await rotate(key) } } label: {
                            Label("Resetear", systemImage: "arrow.clockwise").font(.caption.bold()).frame(maxWidth: .infinity).padding(.vertical, 10)
                        }.buttonStyle(.bordered).tint(red)
                        Button { Task { await setRevoked(key, revoked: !key.revoked) } } label: {
                            Label(key.revoked ? "Reactivar" : "Revocar", systemImage: key.revoked ? "checkmark.circle" : "hand.raised.fill")
                                .font(.caption.bold()).frame(maxWidth: .infinity).padding(.vertical, 10)
                        }.buttonStyle(.bordered).tint(key.revoked ? .green : .orange)
                        Button(role: .destructive) { keyToDelete = key } label: {
                            Image(systemName: "trash").frame(width: 36).padding(.vertical, 10)
                        }.buttonStyle(.bordered)
                    }
                }
            }
        }
    }

    private var editSheet: some View {
        NavigationStack {
            Form {
                Section("Información del paquete") {
                    TextField("Nombre", text: $editName)
                    TextField("Descripción", text: $editDetail, axis: .vertical)
                    TextField("Ruta de destino", text: $editRoute)
                    Picker("Sección", selection: $editCategory) {
                        Text("FREE FIRE").tag("Free Fire")
                        Text("FREE FIRE MAX").tag("Free Fire Max")
                    }
                }
                Section("Archivo del paquete") {
                    Button { importingForEdit = true; showImporter = true } label: {
                        Label(editFile?.lastPathComponent ?? "Seleccionar archivo nuevo (opcional)", systemImage: "folder")
                    }
                    Text("Al seleccionar otro archivo se publicará una nueva versión del mismo paquete.").font(.caption).foregroundStyle(.secondary)
                }
            }
            .navigationTitle("Editar paquete")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancelar") { editingPatch = nil } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Guardar") { Task { await saveEdit() } }
                        .disabled(editName.trimmingCharacters(in: .whitespaces).isEmpty || editRoute.trimmingCharacters(in: .whitespaces).isEmpty || busy)
                }
            }
        }.preferredColorScheme(.dark)
    }

    private func saveEdit() async {
        guard let patch = editingPatch else { return }
        busy = true
        do {
            try await PatchAPI.shared.updatePatch(id: patch.id, name: editName, description: editDetail, category: editCategory, route: editRoute, token: token)
            if let file = editFile {
                let access = file.startAccessingSecurityScopedResource()
                defer { if access { file.stopAccessingSecurityScopedResource() } }
                try await PatchAPI.shared.replacePatchFile(id: patch.id, fileURL: file, token: token)
            }
            editingPatch = nil
            editFile = nil
            await refresh()
        } catch { self.error = error.localizedDescription }
        busy = false
    }

    @MainActor private func connect() async {
        let cleanToken = token.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !cleanToken.isEmpty else { return }
        busy = true
        defer { busy = false }
        do {
            async let loadedPatches = PatchAPI.shared.adminCatalog(token: cleanToken)
            async let loadedKeys = PatchAPI.shared.adminKeys(token: cleanToken)
            patches = try await loadedPatches
            keys = try await loadedKeys
            connected = true
        } catch {
            connected = false
            self.error = error.localizedDescription
        }
    }

    @MainActor private func refreshAll() async {
        guard connected else { return }
        busy = true
        defer { busy = false }
        do {
            async let loadedPatches = PatchAPI.shared.adminCatalog(token: token)
            async let loadedKeys = PatchAPI.shared.adminKeys(token: token)
            patches = try await loadedPatches
            keys = try await loadedKeys
        } catch { self.error = error.localizedDescription }
    }
    @MainActor private func refresh() async {
        do { patches = try await PatchAPI.shared.adminCatalog(token: token) }
        catch {
            let message = error.localizedDescription
            if message.contains("HTTP 401") { connected = false }
            self.error = message
        }
    }
    @MainActor private func loadKeys() async {
        guard !token.isEmpty else { return }
        do { keys = try await PatchAPI.shared.adminKeys(token: token) }
        catch {
            let message = error.localizedDescription
            if message.contains("HTTP 401") { connected = false }
            self.error = message
        }
    }
    private func upload() {
        guard let file = selectedFile, connected else { return }
        busy = true
        Task {
            let access = file.startAccessingSecurityScopedResource()
            let copyURL = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString + "-" + file.lastPathComponent)
            defer {
                if access { file.stopAccessingSecurityScopedResource() }
                try? FileManager.default.removeItem(at: copyURL)
            }
            do {
                // Files/iCloud providers require coordinated reads before copying a picked URL.
                var coordinationError: NSError?
                var copyError: Error?
                let coordinator = NSFileCoordinator(filePresenter: nil)
                coordinator.coordinate(readingItemAt: file, options: [], error: &coordinationError) { readableURL in
                    do {
                        try FileManager.default.copyItem(at: readableURL, to: copyURL)
                    } catch {
                        copyError = error
                    }
                }
                if let coordinationError { throw coordinationError }
                if let copyError { throw copyError }
                guard FileManager.default.fileExists(atPath: copyURL.path),
                      let attributes = try? FileManager.default.attributesOfItem(atPath: copyURL.path),
                      (attributes[.size] as? NSNumber)?.intValue ?? 0 > 0 else {
                    throw PatchAPIError.server("No se pudo leer el archivo seleccionado o está vacío.")
                }
                try await PatchAPI.shared.upload(name: name, description: detail, category: category, route: route, fileURL: copyURL, token: token)
                name = ""; detail = ""; route = ""; selectedFile = nil
                await refresh()
            } catch { self.error = "No se pudo publicar el archivo: " + error.localizedDescription }
            busy = false
        }
    }
    private func change(_ patch: PatchRecord, enabled: Bool) async {
        do { try await PatchAPI.shared.setEnabled(id: patch.id, enabled: enabled, token: token); await refresh() }
        catch { self.error = error.localizedDescription }
    }
    private func remove(_ patch: PatchRecord) async {
        do { try await PatchAPI.shared.delete(id: patch.id, token: token); await refresh() }
        catch { self.error = error.localizedDescription }
    }
    private func createKey() async {
        busy = true
        do { let item = try await PatchAPI.shared.createKey(label: keyLabel, days: keyDays, token: token); generatedKey = item.key; keyLabel = ""; await loadKeys() }
        catch { self.error = error.localizedDescription }
        busy = false
    }
    private func rotate(_ key: KeyRecord) async {
        busy = true
        defer { busy = false }
        do {
            let fresh = try await PatchAPI.shared.resetKey(id: key.id, token: token)
            generatedKey = fresh.key
            await loadKeys()
        } catch { self.error = error.localizedDescription }
    }
    private func setRevoked(_ key: KeyRecord, revoked: Bool) async {
        do { try await PatchAPI.shared.setKeyRevoked(id: key.id, revoked: revoked, token: token); await loadKeys() }
        catch { self.error = error.localizedDescription }
    }
    private func deleteKey(_ key: KeyRecord) async {
        do { try await PatchAPI.shared.deleteKey(id: key.id, token: token); await loadKeys() }
        catch { self.error = error.localizedDescription }
    }
}

private extension PatchRecord {
    var enabledLabel: String { (enabled ?? true) ? "PUBLICADO" : "OCULTO" }
}

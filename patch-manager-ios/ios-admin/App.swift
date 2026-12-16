import SwiftUI
import UniformTypeIdentifiers

@main
struct PatchAdminApp: App {
    var body: some Scene { WindowGroup { AdminView() } }
}

struct AdminView: View {
    @State private var token = ""
    @State private var patches: [PatchRecord] = []
    @State private var name = ""
    @State private var detail = ""
    @State private var route = ""
    @State private var category = "Free Fire"
    @State private var selectedFile: URL?
    @State private var showImporter = false
    @State private var busy = false
    @State private var error: String?

    private let red = Color(red: 1, green: 0.12, blue: 0.18)
    var body: some View {
        NavigationStack {
            ZStack {
                Color.black.ignoresSafeArea()
                ScrollView {
                    VStack(alignment: .leading, spacing: 18) {
                        header
                        GroupBox("Acceso administrador") {
                            SecureField("Token de administrador", text: $token)
                                .textInputAutocapitalization(.never)
                                .autocorrectionDisabled()
                        }.tint(red)
                        GroupBox("Subir Patch") {
                            VStack(spacing: 12) {
                                field("Nombre", text: $name)
                                field("Ruta del Patch", text: $route)
                                field("Descripción", text: $detail)
                                Picker("Categoría", selection: $category) {
                                    Text("Free Fire").tag("Free Fire")
                                    Text("Free Fire Max").tag("Free Fire Max")
                                }
                                Button { showImporter = true } label: {
                                    Label(selectedFile?.lastPathComponent ?? "Seleccionar archivo", systemImage: "doc.badge.plus")
                                        .frame(maxWidth: .infinity)
                                }
                                .buttonStyle(.bordered)
                                Button(action: upload) {
                                    Label("PUBLICAR PATCH", systemImage: "arrow.up.circle.fill")
                                        .frame(maxWidth: .infinity).padding(.vertical, 7)
                                }
                                .buttonStyle(.borderedProminent).tint(red).disabled(busy || token.isEmpty || selectedFile == nil || name.isEmpty || route.isEmpty)
                            }.padding(.vertical, 6)
                        }.tint(red)
                        HStack {
                            Text("PATCHES PUBLICADOS").font(.headline).foregroundStyle(.white)
                            Spacer()
                            Button { Task { await refresh() } } label: { Image(systemName: "arrow.clockwise") }
                        }
                        ForEach(patches) { patch in
                            VStack(alignment: .leading, spacing: 8) {
                                HStack {
                                    VStack(alignment: .leading, spacing: 3) {
                                        Text(patch.name).font(.headline).foregroundStyle(.white)
                                        Text(patch.category).font(.caption).foregroundStyle(.gray)
                                    }
                                    Spacer()
                                    Text("v\(patch.version)").font(.caption.monospaced()).foregroundStyle(red)
                                }
                                Text(patch.route).font(.caption.monospaced()).foregroundStyle(.gray)
                                HStack {
                                    Button("Activar en catálogo") { Task { await change(patch, enabled: true) } }.buttonStyle(.bordered).tint(.green)
                                    Button("Ocultar") { Task { await change(patch, enabled: false) } }.buttonStyle(.bordered).tint(.orange)
                                    Spacer()
                                    Button(role: .destructive) { Task { await remove(patch) } } label: { Image(systemName: "trash") }
                                }
                            }
                            .padding(14).background(Color(white: 0.09), in: RoundedRectangle(cornerRadius: 14))
                            .overlay(RoundedRectangle(cornerRadius: 14).stroke(red.opacity(0.55), lineWidth: 1))
                        }
                    }.padding()
                }
            }
            .preferredColorScheme(.dark)
            .fileImporter(isPresented: $showImporter, allowedContentTypes: [.data]) { result in
                if case .success(let url) = result { selectedFile = url }
                if case .failure(let e) = result { error = e.localizedDescription }
            }
            .task { if !token.isEmpty { await refresh() } }
            .alert("Patch Manager", isPresented: Binding(get: { error != nil }, set: { if !$0 { error = nil } })) {
                Button("OK", role: .cancel) { error = nil }
            } message: { Text(error ?? "") }
        }
    }

    private var header: some View {
        HStack(spacing: 12) {
            Image(systemName: "shield.lefthalf.filled").font(.system(size: 30, weight: .bold)).foregroundStyle(red)
            VStack(alignment: .leading) {
                Text("PATCH MANAGER").font(.title2.bold()).foregroundStyle(.white)
                Text("PANEL DE ADMINISTRACIÓN").font(.caption).foregroundStyle(.gray)
            }
        }.padding(.vertical, 8)
    }
    private func field(_ title: String, text: Binding<String>) -> some View {
        TextField(title, text: text).textFieldStyle(.roundedBorder)
    }
    @MainActor private func refresh() async {
        do { patches = try await PatchAPI.shared.adminCatalog(token: token) } catch { self.error = error.localizedDescription }
    }
    private func upload() {
        guard let file = selectedFile else { return }
        busy = true
        Task {
            do {
                let access = file.startAccessingSecurityScopedResource()
                defer { if access { file.stopAccessingSecurityScopedResource() } }
                try await PatchAPI.shared.upload(name: name, description: detail, category: category, route: route, fileURL: file, token: token)
                name = ""; detail = ""; route = ""; selectedFile = nil
                await refresh()
            } catch { self.error = error.localizedDescription }
            busy = false
        }
    }
    private func change(_ patch: PatchRecord, enabled: Bool) {
        Task { do { try await PatchAPI.shared.setEnabled(id: patch.id, enabled: enabled, token: token); await refresh() } catch { self.error = error.localizedDescription } }
    }
    private func remove(_ patch: PatchRecord) {
        Task { do { try await PatchAPI.shared.delete(id: patch.id, token: token); await refresh() } catch { self.error = error.localizedDescription } }
    }
}

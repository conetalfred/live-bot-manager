import SwiftUI
import UniformTypeIdentifiers

@main
struct PatchClientApp: App {
    var body: some Scene { WindowGroup { ClientView() } }
}

struct ClientView: View {
    @State private var patches: [PatchRecord] = []
    @State private var activeByRoute: [String: String] = [:]
    @State private var downloaded: Set<String> = []
    @State private var busyID: String?
    @State private var error: String?
    private let red = Color(red: 1, green: 0.12, blue: 0.18)

    var body: some View {
        NavigationStack {
            ZStack {
                Color.black.ignoresSafeArea()
                ScrollView {
                    VStack(alignment: .leading, spacing: 16) {
                        HStack {
                            VStack(alignment: .leading, spacing: 4) {
                                Text("PATCH MANAGER").font(.title2.bold()).foregroundStyle(.white)
                                Text("FREE FIRE • FREE FIRE MAX").font(.caption).foregroundStyle(.gray)
                            }
                            Spacer()
                            Image(systemName: "flame.fill").font(.largeTitle).foregroundStyle(red)
                        }.padding(.top, 12)
                        HStack(spacing: 10) {
                            Image(systemName: "bolt.fill").foregroundStyle(red)
                            Text("Patches disponibles").font(.headline).foregroundStyle(.white)
                            Spacer()
                            Button { Task { await refresh() } } label: { Image(systemName: "arrow.clockwise").foregroundStyle(.white) }
                        }
                        ForEach(patches) { patch in
                            patchCard(patch)
                        }
                        if patches.isEmpty {
                            ContentUnavailableView("No hay Patches", systemImage: "square.stack.3d.up", description: Text("Desliza hacia abajo o actualiza para consultar el catálogo."))
                                .foregroundStyle(.white)
                        }
                    }.padding()
                }
                if busyID != nil { ProgressView().tint(red).padding(20).background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 16)) }
            }
            .preferredColorScheme(.dark)
            .task { await refresh() }
            .alert("Patch Manager", isPresented: Binding(get: { error != nil }, set: { if !$0 { error = nil } })) {
                Button("OK", role: .cancel) { error = nil }
            } message: { Text(error ?? "") }
        }
    }

    private func patchCard(_ patch: PatchRecord) -> some View {
        let isActive = activeByRoute[patch.route] == patch.id
        return VStack(alignment: .leading, spacing: 10) {
            HStack {
                Image(systemName: "shippingbox.fill").font(.title2).foregroundStyle(red)
                VStack(alignment: .leading, spacing: 3) {
                    Text(patch.name).font(.headline).foregroundStyle(.white)
                    Text(patch.category).font(.caption).foregroundStyle(.gray)
                }
                Spacer()
                Text("v\(patch.version)").font(.caption.monospaced()).foregroundStyle(red)
            }
            if !patch.description.isEmpty { Text(patch.description).font(.subheadline).foregroundStyle(.secondary) }
            Text(patch.route).font(.caption.monospaced()).foregroundStyle(.gray).lineLimit(2)
            HStack {
                Label(downloaded.contains(patch.id) ? "Descargado" : "Disponible", systemImage: downloaded.contains(patch.id) ? "checkmark.circle.fill" : "cloud")
                    .font(.caption).foregroundStyle(downloaded.contains(patch.id) ? .green : .secondary)
                Spacer()
                Button {
                    Task { await activate(patch) }
                } label: {
                    Text(isActive ? "ACTIVO" : "ACTIVAR")
                        .font(.caption.bold()).padding(.horizontal, 18).padding(.vertical, 9)
                }
                .buttonStyle(.borderedProminent).tint(isActive ? .green : red)
            }
        }
        .padding(14)
        .background(Color(white: 0.09), in: RoundedRectangle(cornerRadius: 15))
        .overlay(RoundedRectangle(cornerRadius: 15).stroke(red.opacity(0.55), lineWidth: 1))
    }

    @MainActor private func refresh() async {
        do { patches = try await PatchAPI.shared.catalog() }
        catch { self.error = error.localizedDescription }
    }

    private func activate(_ patch: PatchRecord) async {
        if activeByRoute[patch.route] == patch.id {
            activeByRoute.removeValue(forKey: patch.route)
            return
        }
        busyID = patch.id
        defer { busyID = nil }
        do {
            let url = try await PatchAPI.shared.downloadURL(id: patch.id)
            let (data, _) = try await URLSession.shared.data(from: url)
            let safeName = URL(fileURLWithPath: patch.original_filename).lastPathComponent
            let destination = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appending(path: safeName)
            try data.write(to: destination, options: .atomic)
            downloaded.insert(patch.id)
            // Exclusividad: solo un Patch activo por ruta. Rutas diferentes permanecen activas.
            activeByRoute[patch.route] = patch.id
        } catch { self.error = error.localizedDescription }
    }
}

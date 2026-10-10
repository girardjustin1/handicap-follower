import RoarCaptureCore
import SwiftUI

/// The menu-bar panel.
struct MenuView: View {
    @ObservedObject var model: CaptureModel
    @State private var newChannel = ""

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            header
            Divider()
            stats
            Divider()
            channelsEditor
            Divider()
            permissions
            Divider()
            actions
        }
        .padding(14)
        .frame(width: 340)
    }

    private var header: some View {
        HStack(spacing: 8) {
            Circle().fill(model.axTrusted && model.storeError == nil ? Color.green : Color.orange).frame(width: 9, height: 9)
            Text(model.statusLine).font(.headline)
            Spacer()
            Text("ROAR Capture").font(.caption).foregroundStyle(.secondary)
        }
    }

    private var stats: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("Captured today: \(model.capturedToday)  ·  total \(model.total)").font(.subheadline)
            if let m = model.last {
                Text("Last: #\(m.channel ?? "?") · \(m.author ?? "?")").font(.caption).foregroundStyle(.secondary)
                Text(m.body.truncated(140)).font(.caption).lineLimit(3)
            } else {
                Text("Nothing captured yet.").font(.caption).foregroundStyle(.secondary)
            }
            Text("Strategy A (Accessibility): \(model.axTrusted ? "on" : "needs permission")").font(.caption2).foregroundStyle(.secondary)
            Text("Strategy B (notification DB): \(model.dbStatus.summary)").font(.caption2).foregroundStyle(.secondary).lineLimit(3)
            if let e = model.storeError { Text("Store error: \(e)").font(.caption2).foregroundStyle(.red) }
            if !model.lastEvent.isEmpty { Text(model.lastEvent).font(.caption2).foregroundStyle(.secondary) }
        }
    }

    private var channelsEditor: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("Keep channels whose name contains (whole words; case and emoji ignored)").font(.caption).foregroundStyle(.secondary)
            ForEach(model.channels, id: \.self) { c in
                HStack {
                    Text(c).font(.callout)
                    Spacer()
                    Button { model.channels.removeAll { $0 == c } } label: { Image(systemName: "minus.circle") }
                        .buttonStyle(.borderless)
                        .help("Stop keeping channels matching \(c)")
                }
            }
            HStack {
                TextField("add a word or name, e.g. soccer", text: $newChannel)
                    .textFieldStyle(.roundedBorder)
                    .onSubmit(add)
                Button("Add", action: add).disabled(ChannelFilter.normalize(newChannel).isEmpty)
            }
            Button("Reset to defaults (\(ChannelFilter.defaults.joined(separator: ", ")))") { model.channels = ChannelFilter.defaults }
                .buttonStyle(.borderless).font(.caption)
            Toggle("Test mode (keep ROAR Capture's own test notifications)", isOn: $model.testMode).font(.caption)
        }
    }

    private func add() {
        let c = newChannel.trimmingCharacters(in: .whitespaces).trimmingCharacters(in: CharacterSet(charactersIn: "#"))
        guard !ChannelFilter.normalize(c).isEmpty, !model.channels.contains(c) else { return }
        model.channels.append(c)
        newChannel = ""
    }

    private var permissions: some View {
        VStack(alignment: .leading, spacing: 6) {
            if !model.axTrusted {
                Button("Grant Accessibility…") { model.requestAccessibility() }
            }
            if case .ok = model.dbStatus {} else {
                Button("Grant Full Disk Access… (optional)") { model.requestFullDiskAccess() }
            }
            Toggle("Launch at login", isOn: Binding(get: { model.launchAtLogin }, set: { model.setLaunchAtLogin($0) }))
            if let e = model.launchAtLoginError { Text(e).font(.caption2).foregroundStyle(.red) }
        }
    }

    private var actions: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Button("Export CSV…") { model.exportCSV() }
                Button("Open data folder") { model.openDataFolder() }
            }
            HStack {
                Button("Send test notification") { Task { _ = await model.sendTestNotification() } }
                Button("Open log") { model.openLog() }
            }
            Toggle("Debug: log Notification Center trees", isOn: $model.debugDumps).font(.caption)
            HStack {
                Spacer()
                Button("Quit") { NSApp.terminate(nil) }.keyboardShortcut("q")
            }
        }
    }
}

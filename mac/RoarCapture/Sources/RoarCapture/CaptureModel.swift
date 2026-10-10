import AppKit
import Combine
import RoarCaptureCore
import ServiceManagement
import UserNotifications

/// Everything the menu shows, and the two capture strategies behind it.
@MainActor
final class CaptureModel: ObservableObject {
    static let shared = CaptureModel()

    @Published private(set) var axTrusted = AXCapture.isTrusted
    @Published private(set) var dbStatus: NotificationDB.Status = .notReadable("not checked yet")
    @Published private(set) var capturedToday = 0
    @Published private(set) var total = 0
    @Published private(set) var last: MessageStore.Row?
    @Published private(set) var storeError: String?
    @Published var lastEvent: String = ""
    @Published var channels: [String] { didSet { saveSettings(); filterChanged() } }
    @Published var testMode: Bool { didSet { saveSettings(); filterChanged() } }
    @Published var debugDumps: Bool { didSet { saveSettings(); ax.debugDumps = debugDumps } }
    @Published private(set) var launchAtLogin = SMAppService.mainApp.status == .enabled
    @Published var launchAtLoginError: String?

    let ax = AXCapture()
    private(set) var store: MessageStore?
    private var recent = RecentSet()
    private var dbTimer: Timer?
    private var trustTimer: Timer?
    private var lastDBRead: Date?
    /// Test notifications are accepted for this long after "Send test notification", even with test mode off.
    private var testUntil: Date?
    /// Called for every stored message (the self-test waits on this).
    var onStored: ((CapturedMessage) -> Void)?

    private let defaults = UserDefaults.standard

    init() {
        channels = (UserDefaults.standard.array(forKey: "channels") as? [String]) ?? ChannelFilter.defaults
        testMode = UserDefaults.standard.bool(forKey: "testMode")
        debugDumps = UserDefaults.standard.bool(forKey: "debugDumps")
        do {
            store = try MessageStore()
        } catch {
            storeError = "\(error)"
            log("✗ cannot open \(MessageStore.defaultPath.path): \(error)")
        }
        ax.debugDumps = debugDumps
        ax.onNotification = { [weak self] n in self?.handle(n, source: .accessibility) }
        ax.onDebugTree = { tree in log("AX tree with notification(s):\n\(tree)") }
    }

    var filter: ChannelFilter {
        ChannelFilter(channels: channels, testMode: testMode || (testUntil.map { $0 > Date() } ?? false))
    }

    var statusLine: String {
        if storeError != nil { return "Can't open the message store" }
        if !axTrusted { return "Needs permission" }
        return "Capturing"
    }

    func start() {
        log("ROAR Capture \(Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "?") starting · bundle \(Bundle.main.bundleIdentifier ?? "none") · \(Bundle.main.bundlePath)")
        log("Accessibility: \(axTrusted ? "granted" : "NOT granted — strategy A is off until it is")")
        // Ask once, on the first launch: the system prompt opens the Accessibility pane.
        if !axTrusted, !defaults.bool(forKey: "promptedAccessibility"), !CommandLine.arguments.contains("--no-prompt"), !CommandLine.arguments.contains("--self-test") {
            defaults.set(true, forKey: "promptedAccessibility")
            AXCapture.requestTrust()
        }
        log("store: \(MessageStore.defaultPath.path)")
        ax.start()
        refreshCounts()
        pollDatabase()
        dbTimer = Timer.scheduledTimer(withTimeInterval: 30, repeats: true) { [weak self] _ in Task { @MainActor in self?.pollDatabase() } }
        trustTimer = Timer.scheduledTimer(withTimeInterval: 2, repeats: true) { [weak self] _ in Task { @MainActor in self?.checkTrust() } }
        UNUserNotificationCenter.current().delegate = NotificationDelegate.shared
    }

    private func checkTrust() {
        let t = AXCapture.isTrusted
        if t != axTrusted {
            axTrusted = t
            log("Accessibility is now \(t ? "granted — capturing" : "revoked")")
            if t { ax.stop(); ax.start() }
        }
    }

    private func filterChanged() { recent = RecentSet() }

    private func saveSettings() {
        defaults.set(channels, forKey: "channels")
        defaults.set(testMode, forKey: "testMode")
        defaults.set(debugDumps, forKey: "debugDumps")
    }

    // MARK: capture

    func handle(_ n: RawNotification, source: CaptureSource) {
        guard recent.insert("\(source.rawValue)\u{1F}" + RecentSet.key(n)) else { return }
        let isCandidate = AppIds.isDiscord(bundleId: n.bundleId, appName: n.appName) || n.bundleId == AppIds.roarCapture || n.title == TestNotification.title
            || (n.bundleId == nil && n.appName == nil && DiscordOrigin.serverShapes.contains(DiscordTitle.parse(title: n.title, subtitle: n.subtitle, body: n.body).format))
        guard let m = Pipeline.process(n, source: source, filter: filter) else {
            if isCandidate { log("skipped (\(source.rawValue)) \(n.bundleId ?? n.appName ?? "?") — channel not in the filter: \(n.title.truncated(80))") }
            return
        }
        guard let store else { return }
        do {
            switch try store.insert(m) {
            case .inserted:
                log("captured (\(source.rawValue)) \(m.channel.map { "#\($0)" } ?? "#?") · \(m.author ?? "?") · \(m.body.truncated(80)) · raw \(m.raw.truncated(300))")
                lastEvent = "Captured from #\(m.channel ?? "?")"
                refreshCounts()
                onStored?(m)
            case .duplicate:
                break
            }
        } catch {
            log("✗ store insert: \(error)")
        }
    }

    func refreshCounts() {
        guard let store else { return }
        capturedToday = (try? store.countSince(Calendar.current.startOfDay(for: Date()))) ?? 0
        total = (try? store.count()) ?? 0
        last = try? store.latest()
    }

    func pollDatabase() {
        let ids = AppIds.discordVariants.union(filter.testMode ? [AppIds.roarCapture] : [])
        // First read looks back two days; after that, a little overlap with the last read.
        let since = (lastDBRead ?? Date().addingTimeInterval(-2 * 86400)).addingTimeInterval(-120)
        let started = Date()
        Task.detached(priority: .utility) {
            let (status, notes) = NotificationDB.read(bundleIds: ids, since: since)
            await MainActor.run {
                if status != self.dbStatus { log("notification database (B): \(status.summary)") }
                self.dbStatus = status
                if case .ok = status { self.lastDBRead = started }
                for n in notes { self.handle(n, source: .database) }
            }
        }
    }

    // MARK: menu actions

    func requestAccessibility() {
        AXCapture.requestTrust()
        openSettings("x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility")
    }

    func requestFullDiskAccess() {
        openSettings("x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles")
    }

    private func openSettings(_ s: String) {
        if let u = URL(string: s) { NSWorkspace.shared.open(u) }
    }

    func openDataFolder() {
        NSWorkspace.shared.open(MessageStore.defaultDirectory)
    }

    func openLog() {
        NSWorkspace.shared.open(URL(fileURLWithPath: log.path))
    }

    func exportCSV() {
        guard let store else { return }
        let panel = NSSavePanel()
        panel.nameFieldStringValue = "roar-capture-\(ISO8601DateFormatter().string(from: Date()).prefix(10)).csv"
        panel.allowedContentTypes = [.commaSeparatedText]
        NSApp.activate(ignoringOtherApps: true)
        guard panel.runModal() == .OK, let url = panel.url else { return }
        do {
            let (csv, n) = try store.exportCSV(filter: ChannelFilter(channels: channels, testMode: testMode))
            try csv.write(to: url, atomically: true, encoding: .utf8)
            lastEvent = "Exported \(n) message\(n == 1 ? "" : "s")"
            log("exported \(n) row(s) to \(url.path)")
        } catch {
            lastEvent = "Export failed: \(error)"
        }
    }

    func setLaunchAtLogin(_ on: Bool) {
        do {
            if on { try SMAppService.mainApp.register() } else { try SMAppService.mainApp.unregister() }
            launchAtLoginError = nil
        } catch {
            launchAtLoginError = "\(error.localizedDescription)"
            log("launch at login \(on ? "register" : "unregister") failed: \(error)")
        }
        launchAtLogin = SMAppService.mainApp.status == .enabled
    }

    // MARK: test notification

    /// Posts a local notification shaped like a Discord one; returns its unique body.
    func sendTestNotification() async -> Result<String, Error> {
        testUntil = Date().addingTimeInterval(120)
        let token = String(UUID().uuidString.prefix(8))
        let body = TestNotification.body(token: token)
        let center = UNUserNotificationCenter.current()
        center.delegate = NotificationDelegate.shared
        do {
            var settings = await center.notificationSettings()
            if settings.authorizationStatus == .notDetermined {
                log("asking for permission to post notifications (System prompt: ROAR Capture would like to send notifications)")
                // The prompt waits for a click; don't wait forever.
                let answered = try await withTimeout(seconds: 60) { try await center.requestAuthorization(options: [.alert]) }
                guard answered != nil else { throw TestError.promptUnanswered }
                settings = await center.notificationSettings()
            }
            log("notification settings: authorization \(settings.authorizationStatus.rawValue) (2 = authorized) · alert style \(settings.alertStyle.rawValue) (0 none, 1 banner, 2 alert) · alerts \(settings.alertSetting.rawValue) · in Notification Center \(settings.notificationCenterSetting.rawValue) (2 = enabled)")
            guard settings.authorizationStatus == .authorized || settings.authorizationStatus == .provisional else { throw TestError.notificationsDenied }
            let content = UNMutableNotificationContent()
            content.title = TestNotification.title
            content.body = body
            try await center.add(UNNotificationRequest(identifier: "roar-capture-test-\(token)", content: content, trigger: nil))
            log("posted test notification \(token)")
            lastEvent = "Test notification sent"
            return .success(body)
        } catch {
            log("✗ test notification: \(error)")
            lastEvent = "Test notification failed: \(error.localizedDescription)"
            return .failure(error)
        }
    }

    enum TestError: LocalizedError {
        case notificationsDenied, promptUnanswered
        var errorDescription: String? {
            switch self {
            case .notificationsDenied:
                return "Notifications are not allowed for ROAR Capture (System Settings › Notifications › ROAR Capture › Allow notifications, style Banners)."
            case .promptUnanswered:
                return "The \"ROAR Capture would like to send notifications\" prompt was not answered within 60 s — click Allow, then try again."
            }
        }
    }
}

/// The operation's result, or nil if it took longer than `seconds` (the operation keeps running).
func withTimeout<T: Sendable>(seconds: Double, _ op: @escaping @Sendable () async throws -> T) async throws -> T? {
    try await withThrowingTaskGroup(of: T?.self) { group in
        group.addTask { try await op() }
        group.addTask { try await Task.sleep(nanoseconds: UInt64(seconds * 1e9)); return nil }
        let first = try await group.next() ?? nil
        group.cancelAll()
        return first
    }
}

/// Shows our own notifications as banners even though the app is "active" (it is an agent).
final class NotificationDelegate: NSObject, UNUserNotificationCenterDelegate {
    static let shared = NotificationDelegate()
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification, withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler([.banner, .list])
    }
}

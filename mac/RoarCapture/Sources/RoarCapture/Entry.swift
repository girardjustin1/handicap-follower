import AppKit
import RoarCaptureCore
import SwiftUI

@main
enum Entry {
    static func main() {
        let args = CommandLine.arguments
        if args.contains("--self-test") {
            SelfTest.launch(timeout: Double(value(after: "--timeout", in: args) ?? "") ?? 20)
        }
        if args.contains("--dump-ax") {
            dumpAX()
            exit(0)
        }
        if args.contains("--check-db") {
            let (status, notes) = NotificationDB.read(bundleIds: AppIds.discordVariants)
            print("notification database (B): \(status.summary)")
            for n in notes.suffix(5) { print("  \(n.title.truncated(60)) — \(n.body.truncated(80))") }
            exit(0)
        }
        RoarCaptureApp.main()
    }

    static func value(after flag: String, in args: [String]) -> String? {
        guard let i = args.firstIndex(of: flag), i + 1 < args.count else { return nil }
        return args[i + 1]
    }

    /// Print Notification Center's current tree (minus desktop widgets) and what it parses to.
    static func dumpAX() {
        guard AXCapture.isTrusted else {
            print("Accessibility permission is not granted to this process — nothing can be read.")
            exit(1)
        }
        guard let pid = AXCapture.notificationCenterPid() else { print("Notification Center is not running"); exit(1) }
        let app = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(app, 1)
        let windows = (AXCapture.attr(app, kAXWindowsAttribute) as? [AXUIElement]) ?? []
        print("Notification Center pid \(pid): \(windows.count) window(s)")
        for w in windows {
            if AXCapture.isWidgetWindow(w) { print("(desktop-widget window skipped: \(AXCapture.string(w, kAXTitleAttribute) ?? "?"))"); continue }
            let node = AXCapture.snapshot(w, depth: 0)
            print(node.dump())
            for n in AXExtract.notifications(in: node) {
                let o = DiscordTitle.parse(title: n.title, subtitle: n.subtitle, body: n.body)
                print("→ notification app=\(n.bundleId ?? n.appName ?? "?") title=\(n.title) subtitle=\(n.subtitle) body=\(n.body.truncated(100)) · parsed \(o.format): author=\(o.author ?? "-") channel=\(o.channel ?? "-") server=\(o.server ?? "-")")
            }
        }
    }
}

struct RoarCaptureApp: App {
    @NSApplicationDelegateAdaptor(AppDelegate.self) private var delegate
    @StateObject private var model = CaptureModel.shared

    var body: some Scene {
        MenuBarExtra {
            MenuView(model: model)
        } label: {
            Image(systemName: model.axTrusted ? "bubble.left.and.text.bubble.right.fill" : "exclamationmark.bubble")
                .accessibilityLabel("ROAR Capture: \(model.statusLine)")
        }
        .menuBarExtraStyle(.window)
    }
}

final class AppDelegate: NSObject, NSApplicationDelegate {
    func applicationDidFinishLaunching(_ notification: Notification) {
        MainActor.assumeIsolated { CaptureModel.shared.start() }
    }
}

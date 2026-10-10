import AppKit
import RoarCaptureCore

/// `RoarCapture --self-test`: post a Discord-shaped notification from this app and check that
/// strategy A reads it back off the screen. Exits 0 (captured) or 1 (with the exact reason).
/// The log is also written to ~/Library/Logs/ROAR Capture/capture.log.
enum SelfTest {
    static func launch(timeout: TimeInterval) -> Never {
        log.echo = true
        let app = NSApplication.shared
        app.setActivationPolicy(.accessory)
        let delegate = Delegate(timeout: timeout)
        app.delegate = delegate
        app.run()
        exit(2) // not reached: the delegate exits
    }

    static func finish(_ code: Int32, _ message: String) -> Never {
        log(message)
        log("self-test \(code == 0 ? "PASSED" : "FAILED") (exit \(code)) · log: \(log.path)")
        log.flush()
        exit(code)
    }

    final class Delegate: NSObject, NSApplicationDelegate {
        let timeout: TimeInterval
        init(timeout: TimeInterval) { self.timeout = timeout }

        func applicationDidFinishLaunching(_ notification: Notification) {
            Task { @MainActor in await self.run() }
        }

        @MainActor
        func run() async {
            let bundle = Bundle.main
            log("self-test · bundle id \(bundle.bundleIdentifier ?? "none (not running from RoarCapture.app)") · \(bundle.bundlePath)")
            let (dbStatus, _) = NotificationDB.read(bundleIds: AppIds.discordVariants)
            log("strategy B (notification database): \(dbStatus.summary)")

            guard AXCapture.isTrusted else {
                SelfTest.finish(1, """
                FAIL: Accessibility permission is not granted to ROAR Capture (\(bundle.bundleIdentifier ?? "?") at \(bundle.bundlePath)). \
                Strategy A cannot read notifications until it is. Grant it: System Settings › Privacy & Security › Accessibility › \
                turn on ROAR Capture (use + to add /Applications/RoarCapture.app if it is not listed), then run the self-test again. \
                Note: when this binary is started from a terminal, macOS checks the terminal app's permission instead.
                """)
            }
            log("Accessibility: granted")

            let model = CaptureModel.shared
            model.ax.debugDumps = true // for this run only (not saved)
            var captured: CapturedMessage?
            var expectedBody = ""
            model.onStored = { m in if !expectedBody.isEmpty, m.body == expectedBody { captured = m } }
            model.start()

            switch await model.sendTestNotification() {
            case .failure(let e):
                SelfTest.finish(1, "FAIL: could not post the test notification — \(e.localizedDescription) Strategy A itself was not tested.")
            case .success(let body):
                expectedBody = body
            }
            let deadline = Date().addingTimeInterval(timeout)
            while captured == nil, Date() < deadline {
                try? await Task.sleep(nanoseconds: 250_000_000)
            }
            guard let m = captured else {
                SelfTest.finish(1, """
                FAIL: the test notification was posted but strategy A did not read it within \(Int(timeout)) s. \
                Is a Focus mode on, or are ROAR Capture's notifications set to "None" instead of Banners? \
                The Notification Center trees seen are in the log (debug dumps were on). Last scan found \(model.ax.lastScanCount) notification(s).
                """)
            }
            log("captured: app=\(m.app) channel=\(m.channel ?? "-") author=\(m.author ?? "-") server=\(m.server ?? "-") body=\(m.body)")
            let ok = m.channel.map { ChannelFilter.normalize($0) } == "nfl-picks" && m.author == "TestCapper" && m.server == "ROAR Test"
            // The test row is not a real pick: remove it so it never reaches the engine.
            try? model.store?.delete(hashes: [m.hash])
            if !ok {
                SelfTest.finish(1, "FAIL: captured, but the title was not parsed as expected (author TestCapper, #nfl-picks, ROAR Test). raw: \(m.raw)")
            }
            SelfTest.finish(0, "PASS: strategy A captured the test notification and parsed it (author, channel, server). Test row removed from the store.")
        }
    }
}

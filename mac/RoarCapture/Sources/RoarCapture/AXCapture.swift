import AppKit
import ApplicationServices
import RoarCaptureCore

/// Strategy A: read notifications off Notification Center's Accessibility tree.
///
/// Notification Center (`com.apple.notificationcenterui`) draws banners, alerts and its
/// history list in its own windows. With Accessibility permission we observe that process
/// (window / element created, layout changed) and also poll it once a second while a banner
/// can be on screen, copy its tree into `AXNode`s and hand every notification found to
/// `onNotification`. Nothing is clicked, dismissed or changed — read only.
final class AXCapture {
    var onNotification: ((RawNotification) -> Void)?
    /// Called with a dump of each tree that held a notification, when debug dumps are on.
    var onDebugTree: ((String) -> Void)?
    var debugDumps = false

    private var observer: AXObserver?
    private var observedPid: pid_t = 0
    private var appElement: AXUIElement?
    private var timer: Timer?
    private var pendingScan = false
    private(set) var lastScanCount = 0
    private(set) var running = false

    static var isTrusted: Bool { AXIsProcessTrusted() }

    /// Shows the system "would like to control this computer" prompt (once per signature).
    @discardableResult
    static func requestTrust() -> Bool {
        let key = kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String
        return AXIsProcessTrustedWithOptions([key: true] as CFDictionary)
    }

    static func notificationCenterPid() -> pid_t? {
        NSRunningApplication.runningApplications(withBundleIdentifier: AppIds.notificationCenter).first?.processIdentifier
    }

    func start() {
        guard !running else { return }
        running = true
        attach()
        timer = Timer.scheduledTimer(withTimeInterval: 1.0, repeats: true) { [weak self] _ in self?.scan(reason: "poll") }
        NSWorkspace.shared.notificationCenter.addObserver(self, selector: #selector(appLaunched(_:)), name: NSWorkspace.didLaunchApplicationNotification, object: nil)
    }

    func stop() {
        running = false
        timer?.invalidate()
        timer = nil
        detach()
        NSWorkspace.shared.notificationCenter.removeObserver(self)
    }

    @objc private func appLaunched(_ n: Notification) {
        guard let app = n.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication, app.bundleIdentifier == AppIds.notificationCenter else { return }
        log("Notification Center restarted (pid \(app.processIdentifier)) — re-attaching")
        detach()
        attach()
    }

    private func attach() {
        guard AXCapture.isTrusted, let pid = AXCapture.notificationCenterPid() else { return }
        let app = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(app, 0.5)
        appElement = app
        observedPid = pid
        var obs: AXObserver?
        let cb: AXObserverCallback = { _, _, _, refcon in
            guard let refcon else { return }
            let me = Unmanaged<AXCapture>.fromOpaque(refcon).takeUnretainedValue()
            me.scheduleScan()
        }
        guard AXObserverCreate(pid, cb, &obs) == .success, let obs else {
            log("AXObserverCreate failed for Notification Center pid \(pid) — polling only")
            return
        }
        let refcon = Unmanaged.passUnretained(self).toOpaque()
        var added: [String] = []
        for name in [kAXWindowCreatedNotification, kAXCreatedNotification, kAXLayoutChangedNotification, kAXValueChangedNotification, kAXUIElementDestroyedNotification] {
            if AXObserverAddNotification(obs, app, name as CFString, refcon) == .success { added.append(name as String) }
        }
        CFRunLoopAddSource(CFRunLoopGetMain(), AXObserverGetRunLoopSource(obs), .defaultMode)
        observer = obs
        log("observing Notification Center pid \(pid): \(added.joined(separator: ", "))")
    }

    private func detach() {
        if let obs = observer { CFRunLoopRemoveSource(CFRunLoopGetMain(), AXObserverGetRunLoopSource(obs), .defaultMode) }
        observer = nil
        appElement = nil
        observedPid = 0
    }

    private func scheduleScan() {
        guard !pendingScan else { return }
        pendingScan = true
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { [weak self] in
            self?.pendingScan = false
            self?.scan(reason: "event")
        }
    }

    /// Copy the tree and extract notifications. Cheap when nothing is on screen: desktop-widget
    /// windows (Notification Center hosts them too) are skipped after two levels.
    func scan(reason: String) {
        guard running, AXCapture.isTrusted else { return }
        if appElement == nil || AXCapture.notificationCenterPid() != observedPid { detach(); attach() }
        guard let app = appElement else { return }
        let windows = (Self.attr(app, kAXWindowsAttribute) as? [AXUIElement]) ?? []
        var found = 0
        for w in windows {
            if Self.isWidgetWindow(w) { continue }
            let node = Self.snapshot(w, depth: 0)
            let notes = AXExtract.notifications(in: node)
            if notes.isEmpty { continue }
            found += notes.count
            if debugDumps { onDebugTree?(node.dump()) }
            for n in notes { onNotification?(n) }
        }
        lastScanCount = found
    }

    // MARK: AX helpers

    static func attr(_ e: AXUIElement, _ name: String) -> AnyObject? {
        var v: AnyObject?
        return AXUIElementCopyAttributeValue(e, name as CFString, &v) == .success ? v : nil
    }

    static func string(_ e: AXUIElement, _ name: String) -> String? {
        guard let v = attr(e, name) else { return nil }
        if let s = v as? String { return s }
        if let a = v as? NSAttributedString { return a.string }
        if let n = v as? NSNumber { return n.stringValue }
        return nil
    }

    static func isWidgetWindow(_ w: AXUIElement) -> Bool {
        for c in (attr(w, kAXChildrenAttribute) as? [AXUIElement]) ?? [] {
            for g in (attr(c, kAXChildrenAttribute) as? [AXUIElement]) ?? [] {
                if (string(g, kAXIdentifierAttribute) ?? "").hasPrefix("widget-") { return true }
            }
        }
        return false
    }

    static func snapshot(_ e: AXUIElement, depth: Int) -> AXNode {
        var n = AXNode(
            role: string(e, kAXRoleAttribute) ?? "?",
            subrole: string(e, kAXSubroleAttribute),
            identifier: string(e, kAXIdentifierAttribute),
            title: string(e, kAXTitleAttribute),
            description: string(e, kAXDescriptionAttribute),
            value: string(e, kAXValueAttribute),
            stackingIdentifier: string(e, "AXStackingIdentifier")
        )
        guard depth < 16 else { return n }
        let kids = (attr(e, kAXChildrenAttribute) as? [AXUIElement]) ?? []
        n.children = kids.prefix(300).map { snapshot($0, depth: depth + 1) }
        return n
    }
}

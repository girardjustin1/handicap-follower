import CryptoKit
import Foundation

/// Raw notification → stored message: parse the Discord title, filter, hash.
public enum Pipeline {
    /// hash(app + title + body + minute). The minute is when macOS delivered it if we know
    /// (strategy B), else when we saw it. Strategy A and B seeing the same message in
    /// different minutes are caught by the store's near-duplicate check instead.
    public static func hash(app: String, title: String, body: String, at date: Date) -> String {
        let minute = Int(date.timeIntervalSince1970 / 60)
        let key = "\(app)\u{1F}\(title)\u{1F}\(body)\u{1F}\(minute)"
        return SHA256.hash(data: Data(key.utf8)).map { String(format: "%02x", $0) }.joined()
    }

    /// nil when the filter rejects it (not Discord, or not a selected channel).
    public static func process(_ n: RawNotification, source: CaptureSource, filter: ChannelFilter, now: Date = Date()) -> CapturedMessage? {
        let origin = DiscordTitle.parse(title: n.title, subtitle: n.subtitle, body: n.body)
        guard filter.accepts(n, origin: origin) else { return nil }
        var raw = n.raw
        let isTest = n.bundleId == AppIds.roarCapture || n.title == TestNotification.title
        let app: String
        if isTest {
            app = AppIds.roarCapture
        } else if let b = n.bundleId {
            app = b
        } else if AppIds.isDiscord(bundleId: nil, appName: n.appName) {
            app = AppIds.discord
        } else {
            // Accepted by the filter on its title's shape alone (see ChannelFilter.accepts).
            app = AppIds.discord
            raw["app_inferred"] = "title-shape"
        }
        raw["title"] = n.title
        raw["subtitle"] = n.subtitle
        raw["body"] = n.body
        raw["bundle_id"] = n.bundleId ?? ""
        raw["app_name"] = n.appName ?? ""
        raw["parse_format"] = origin.format
        if let t = origin.thread { raw["thread"] = t }
        if isTest { raw["test"] = "true" }
        return CapturedMessage(
            capturedAt: now,
            deliveredAt: n.deliveredAt,
            source: source,
            app: app,
            server: origin.server,
            channel: origin.channel,
            author: origin.author,
            title: n.title,
            body: origin.body,
            raw: jsonObject(raw),
            hash: hash(app: app, title: n.title, body: n.body, at: n.deliveredAt ?? now)
        )
    }

    /// A string dictionary as compact JSON text with sorted keys.
    public static func jsonObject(_ d: [String: String]) -> String {
        guard let data = try? JSONSerialization.data(withJSONObject: d, options: [.sortedKeys]) else { return "{}" }
        return String(decoding: data, as: UTF8.self)
    }
}

/// Short-lived memory of what was just seen, so a banner read on every poll for its ~5 s on
/// screen (and again when Notification Center's list is opened) is processed once.
public struct RecentSet: Sendable {
    private var seen: [String: Date] = [:]
    public let window: TimeInterval

    public init(window: TimeInterval = 15 * 60) { self.window = window }

    /// Key ignores time: the same app/title/body inside the window is the same notification.
    public static func key(_ n: RawNotification) -> String {
        "\(n.bundleId ?? n.appName ?? "")\u{1F}\(n.title)\u{1F}\(n.subtitle)\u{1F}\(n.body)"
    }

    /// true the first time a key is seen inside the window.
    public mutating func insert(_ key: String, now: Date = Date()) -> Bool {
        seen = seen.filter { now.timeIntervalSince($0.value) < window }
        if seen[key] != nil { return false }
        seen[key] = now
        return true
    }
}

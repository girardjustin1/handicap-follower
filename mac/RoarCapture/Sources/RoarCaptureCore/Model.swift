import Foundation

/// Which capture path saw a notification.
public enum CaptureSource: String, Sendable, Codable {
    /// Accessibility: read off a banner / the Notification Center list as it was shown.
    case accessibility = "A"
    /// The notification database (usernoted), which needs Full Disk Access.
    case database = "B"
}

/// One notification as read off the screen or out of the notification database —
/// before it is parsed into author / channel / server.
public struct RawNotification: Sendable, Equatable {
    /// Bundle id of the app that posted it (e.g. com.hnc.Discord), when known.
    public var bundleId: String?
    /// The app's display name (e.g. "Discord"), when known.
    public var appName: String?
    public var title: String
    public var subtitle: String
    public var body: String
    /// When macOS delivered it (strategy B knows this; banners only show "now").
    public var deliveredAt: Date?
    /// Everything the reader saw, for debugging formats we did not expect.
    public var raw: [String: String]

    public init(bundleId: String?, appName: String?, title: String, subtitle: String = "", body: String, deliveredAt: Date? = nil, raw: [String: String] = [:]) {
        self.bundleId = bundleId
        self.appName = appName
        self.title = title
        self.subtitle = subtitle
        self.body = body
        self.deliveredAt = deliveredAt
        self.raw = raw
    }
}

/// A notification ready to store: parsed, filtered, hashed.
public struct CapturedMessage: Sendable, Equatable {
    public var capturedAt: Date
    public var deliveredAt: Date?
    public var source: CaptureSource
    public var app: String
    public var server: String?
    public var channel: String?
    public var author: String?
    public var title: String
    public var body: String
    /// JSON object text: the raw strings plus the parse result.
    public var raw: String
    public var hash: String

    public init(capturedAt: Date, deliveredAt: Date?, source: CaptureSource, app: String, server: String?, channel: String?, author: String?, title: String, body: String, raw: String, hash: String) {
        self.capturedAt = capturedAt
        self.deliveredAt = deliveredAt
        self.source = source
        self.app = app
        self.server = server
        self.channel = channel
        self.author = author
        self.title = title
        self.body = body
        self.raw = raw
        self.hash = hash
    }
}

public enum AppIds {
    public static let discord = "com.hnc.Discord"
    /// Discord's beta builds post under their own bundle ids.
    public static let discordVariants: Set<String> = ["com.hnc.Discord", "com.hnc.DiscordPTB", "com.hnc.DiscordCanary"]
    public static let roarCapture = "app.roarbet.capture"
    public static let notificationCenter = "com.apple.notificationcenterui"

    public static func isDiscord(bundleId: String?, appName: String?) -> Bool {
        if let b = bundleId, discordVariants.contains(b) { return true }
        if let n = appName?.lowercased(), n == "discord" || n.hasPrefix("discord ") { return true }
        return false
    }
}

/// The notification "Send test notification" / --self-test posts. Shaped like a Discord one.
public enum TestNotification {
    public static let title = "TestCapper (#nfl-picks, ROAR Test)"
    public static func body(token: String) -> String { "Cowboys -3 (-110) 2u. Bet link: https://tail.link/test · \(token)" }
}

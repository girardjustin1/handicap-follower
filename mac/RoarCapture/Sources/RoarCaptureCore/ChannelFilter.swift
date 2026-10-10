import Foundation

/// Which channels are kept. Matching is loose: case, emoji, "#" and punctuation are ignored,
/// so the filter "nfl-picks" keeps "#🏈-nfl-picks", "NFL Picks", "nfl_picks" and "vip-nfl-picks",
/// but not "nfl-picksx" or "nfl" (whole words only).
public struct ChannelFilter: Sendable, Equatable {
    /// Cody Brown's pick channels (#🏈-nfl-picks, NBA/WNBA, MLB, …): names containing any of
    /// these words. Notifications carry channel names, not ids; the owner can edit the list.
    public static let defaults = ["nfl", "nba", "wnba", "mlb", "picks"]

    public var channels: [String]
    /// Test mode also keeps ROAR Capture's own test notifications.
    public var testMode: Bool

    public init(channels: [String] = ChannelFilter.defaults, testMode: Bool = false) {
        self.channels = channels
        self.testMode = testMode
    }

    /// "#🏈-NFL Picks!" → "nfl-picks": lowercase ASCII letters and digits, everything else a single "-".
    public static func normalize(_ s: String) -> String {
        var out = ""
        var dash = false
        for scalar in s.lowercased().unicodeScalars {
            if scalar.isASCII, CharacterSet.alphanumerics.contains(scalar) {
                out.unicodeScalars.append(scalar)
                dash = false
            } else if !dash, !out.isEmpty {
                out.append("-")
                dash = true
            }
        }
        while out.hasSuffix("-") { out.removeLast() }
        return out
    }

    /// Whole-word containment on normalized strings: "nfl-picks" is in "vip-nfl-picks" but not in "nfl-picksx".
    static func containsWords(_ haystack: String, _ needle: String) -> Bool {
        guard !needle.isEmpty, !haystack.isEmpty else { return false }
        return "-\(haystack)-".contains("-\(needle)-")
    }

    public var normalized: [String] { channels.map(Self.normalize).filter { !$0.isEmpty } }

    /// A parsed channel name is matched against the filter; when the title could not be parsed
    /// (channel nil) the title + subtitle text is searched instead, so an unknown shape is not lost.
    public func matches(channel: String?, fallbackText: String) -> Bool {
        let wanted = normalized
        if wanted.isEmpty { return false }
        if let channel {
            let c = Self.normalize(channel)
            return wanted.contains { c == $0 || Self.containsWords(c, $0) }
        }
        let t = Self.normalize(fallbackText)
        return wanted.contains { Self.containsWords(t, $0) }
    }

    /// Should this notification be stored at all?
    public func accepts(_ n: RawNotification, origin: DiscordOrigin) -> Bool {
        let fromRoar = n.bundleId == AppIds.roarCapture || n.title == TestNotification.title
        if fromRoar { return testMode && matches(channel: origin.channel, fallbackText: n.title + " " + n.subtitle) }
        if AppIds.isDiscord(bundleId: n.bundleId, appName: n.appName) {
            return matches(channel: origin.channel, fallbackText: n.title + " " + n.subtitle)
        }
        // macOS 27's Notification Center does not say which app posted a notification. A
        // notification from an unknown app is kept only if its title has Discord's server-message
        // shape and names a selected channel.
        if n.bundleId == nil, n.appName == nil, DiscordOrigin.serverShapes.contains(origin.format), let ch = origin.channel {
            return matches(channel: ch, fallbackText: "")
        }
        return false
    }
}

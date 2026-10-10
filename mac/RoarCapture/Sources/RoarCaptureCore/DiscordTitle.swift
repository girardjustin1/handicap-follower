import Foundation

/// What a Discord notification's strings say about where the message came from.
///
/// Discord's macOS notifications are not documented and have changed over the years, so
/// this parses defensively and always says which shape it recognised (`format`); the raw
/// strings are stored next to the result.
///
///   "Author (#channel, Server)"          → server message (the usual shape)
///   "Author (thread, #channel)"          → message in a thread
///   "#channel (Server)" + "Author: text" → channel-first shape (author in the body)
///   "Author" + subtitle "#channel"       → channel in the subtitle
///   "Author"                             → DM or a shape we don't know (channel nil)
public struct DiscordOrigin: Sendable, Equatable {
    /// Formats that only a Discord server message produces (used when the app is unknown).
    public static let serverShapes: Set<String> = ["author-channel-server", "author-thread-channel", "channel-server-author-body"]

    public var author: String?
    /// Channel name without the leading "#" (emoji kept, e.g. "🏈-nfl-picks").
    public var channel: String?
    public var server: String?
    public var thread: String?
    /// The message text with any "Author: " prefix that was used for the author removed.
    public var body: String
    public var format: String

    public init(author: String?, channel: String?, server: String?, thread: String? = nil, body: String, format: String) {
        self.author = author
        self.channel = channel
        self.server = server
        self.thread = thread
        self.body = body
        self.format = format
    }
}

public enum DiscordTitle {
    public static func parse(title rawTitle: String, subtitle rawSubtitle: String = "", body rawBody: String) -> DiscordOrigin {
        let title = clean(rawTitle)
        let subtitle = clean(rawSubtitle)
        let body = rawBody.trimmingCharacters(in: .whitespacesAndNewlines)

        if let (outer, inner) = splitTrailingParens(title) {
            let parts = splitOnce(inner, ", ")
            if let (a, b) = parts {
                if a.hasPrefix("#") {
                    // "Author (#channel, Server)" — or "#channel (#…)" which never happens; outer is the author.
                    if outer.hasPrefix("#") && !b.hasPrefix("#") {
                        // "#channel (#sub, Server)" — not seen; treat outer as channel-ish author-less.
                        return DiscordOrigin(author: nil, channel: stripHash(a), server: b, body: body, format: "channel-first-nested")
                    }
                    return DiscordOrigin(author: nonEmpty(outer), channel: stripHash(a), server: nonEmpty(b), body: body, format: "author-channel-server")
                }
                if b.hasPrefix("#") {
                    // "Author (thread, #channel)"
                    return DiscordOrigin(author: nonEmpty(outer), channel: stripHash(b), server: nil, thread: nonEmpty(a), body: body, format: "author-thread-channel")
                }
            }
            if outer.hasPrefix("#") {
                // "#channel (Server)" with "Author: message" in the body
                let (author, text) = authorPrefix(body)
                return DiscordOrigin(author: author, channel: stripHash(outer), server: nonEmpty(inner), body: text, format: author == nil ? "channel-server" : "channel-server-author-body")
            }
            if inner.hasPrefix("#") {
                // "Author (#channel)"
                return DiscordOrigin(author: nonEmpty(outer), channel: stripHash(inner), server: nil, body: body, format: "author-channel")
            }
            // "Author (Group DM name)" or a shape we don't know.
            if subtitle.hasPrefix("#") {
                return DiscordOrigin(author: nonEmpty(outer), channel: stripHash(subtitle), server: nonEmpty(inner), body: body, format: "author-server-subtitle-channel")
            }
            return DiscordOrigin(author: nonEmpty(outer), channel: nil, server: nil, body: body, format: "author-parenthetical")
        }

        if title.hasPrefix("#") {
            let (author, text) = authorPrefix(body)
            return DiscordOrigin(author: author, channel: stripHash(title), server: nonEmpty(subtitle), body: text, format: "channel-title")
        }
        if subtitle.hasPrefix("#") {
            // "Author" + "#channel" (+ maybe ", Server" / " • Server" in the subtitle)
            let sub = stripHash(subtitle)
            if let (ch, sv) = splitOnce(sub, ", ") ?? splitOnce(sub, " • ") ?? splitOnce(sub, " | ") {
                return DiscordOrigin(author: nonEmpty(title), channel: ch, server: nonEmpty(sv), body: body, format: "author-subtitle-channel-server")
            }
            return DiscordOrigin(author: nonEmpty(title), channel: sub, server: nil, body: body, format: "author-subtitle-channel")
        }
        if !subtitle.isEmpty {
            // "Server" title, a subtitle without "#", "Author: text" body — keep everything, channel unknown.
            let (author, text) = authorPrefix(body)
            if let author {
                return DiscordOrigin(author: author, channel: nil, server: nonEmpty(title), body: text, format: "server-title-author-body")
            }
        }
        return DiscordOrigin(author: nonEmpty(title), channel: nil, server: nil, body: body, format: title.isEmpty ? "empty-title" : "title-only")
    }

    // MARK: helpers

    /// Collapse whitespace; drop invisible direction marks Discord sometimes adds.
    static func clean(_ s: String) -> String {
        let stripped = s.unicodeScalars.filter { !["\u{200E}", "\u{200F}", "\u{202A}", "\u{202B}", "\u{202C}", "\u{2068}", "\u{2069}"].contains(String($0)) }
        return String(String.UnicodeScalarView(stripped))
            .replacingOccurrences(of: "\\s+", with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespaces)
    }

    /// "Bob (VIP) (#nfl-picks, Server)" → ("Bob (VIP)", "#nfl-picks, Server"): the last balanced group.
    static func splitTrailingParens(_ s: String) -> (String, String)? {
        guard s.hasSuffix(")") else { return nil }
        let chars = Array(s)
        var depth = 0
        var i = chars.count - 1
        while i >= 0 {
            if chars[i] == ")" { depth += 1 }
            if chars[i] == "(" {
                depth -= 1
                if depth == 0 { break }
            }
            i -= 1
        }
        guard i > 0, depth == 0 else { return nil }
        let outer = String(chars[0..<i]).trimmingCharacters(in: .whitespaces)
        let inner = String(chars[(i + 1)..<(chars.count - 1)]).trimmingCharacters(in: .whitespaces)
        guard !outer.isEmpty, !inner.isEmpty else { return nil }
        return (outer, inner)
    }

    static func splitOnce(_ s: String, _ sep: String) -> (String, String)? {
        guard let r = s.range(of: sep) else { return nil }
        let a = String(s[..<r.lowerBound]).trimmingCharacters(in: .whitespaces)
        let b = String(s[r.upperBound...]).trimmingCharacters(in: .whitespaces)
        guard !a.isEmpty, !b.isEmpty else { return nil }
        return (a, b)
    }

    static func stripHash(_ s: String) -> String {
        var t = s.trimmingCharacters(in: .whitespaces)
        while t.hasPrefix("#") { t.removeFirst() }
        return t.trimmingCharacters(in: .whitespaces)
    }

    static func nonEmpty(_ s: String) -> String? {
        let t = s.trimmingCharacters(in: .whitespaces)
        return t.isEmpty ? nil : t
    }

    /// "Author: message" → ("Author", "message"). Only short, single-line prefixes count.
    static func authorPrefix(_ body: String) -> (String?, String) {
        guard let r = body.range(of: ": ") else { return (nil, body) }
        let name = String(body[..<r.lowerBound])
        guard !name.isEmpty, name.count <= 40, !name.contains("\n"), !name.contains("http") else { return (nil, body) }
        return (name, String(body[r.upperBound...]))
    }
}

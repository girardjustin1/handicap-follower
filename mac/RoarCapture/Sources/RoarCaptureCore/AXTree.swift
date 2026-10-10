import Foundation

/// A snapshot of part of an Accessibility tree, as plain values. The app copies Notification
/// Center's live AXUIElements into this; everything below is pure and unit-tested.
public struct AXNode: Sendable, Equatable, Codable {
    public var role: String
    public var subrole: String?
    public var identifier: String?
    public var title: String?
    public var description: String?
    public var value: String?
    /// Notification Center sets this on each notification: the posting app's bundle id
    /// (sometimes as "bundleIdentifier=com.x.y,threadIdentifier=…").
    public var stackingIdentifier: String?
    public var children: [AXNode]

    public init(role: String, subrole: String? = nil, identifier: String? = nil, title: String? = nil, description: String? = nil, value: String? = nil, stackingIdentifier: String? = nil, children: [AXNode] = []) {
        self.role = role
        self.subrole = subrole
        self.identifier = identifier
        self.title = title
        self.description = description
        self.value = value
        self.stackingIdentifier = stackingIdentifier
        self.children = children
    }

    /// Indented one-line-per-node dump for the debug log.
    public func dump(indent: Int = 0, maxDepth: Int = 20) -> String {
        var s = String(repeating: "  ", count: indent) + role
        for (k, v) in [("subrole", subrole), ("id", identifier), ("title", title), ("desc", description), ("value", value), ("stack", stackingIdentifier)] {
            if let v, !v.isEmpty { s += " \(k)=\(v.prefix(160).replacingOccurrences(of: "\n", with: "⏎"))" }
        }
        guard indent < maxDepth else { return s }
        return ([s] + children.map { $0.dump(indent: indent + 1, maxDepth: maxDepth) }).joined(separator: "\n")
    }
}

public enum AXExtract {
    /// Identifier prefixes of desktop widgets (they live in Notification Center's process too).
    static func isWidget(_ n: AXNode) -> Bool {
        (n.identifier ?? "").hasPrefix("widget-") || n.subrole == "AXHostingView" && n.children.contains { ($0.identifier ?? "").hasPrefix("widget-") }
    }

    /// A node that is one notification (banner, alert, or a row in the Notification Center list).
    static func isNotification(_ n: AXNode) -> Bool {
        if let s = n.subrole, s.hasPrefix("AXNotificationCenter"), !s.hasSuffix("Stack") { return true }
        if let s = n.stackingIdentifier, !s.isEmpty, n.role == "AXGroup" || n.role == "AXButton" { return true }
        return false
    }

    /// "bundleIdentifier=com.hnc.Discord,threadIdentifier=…" or "com.hnc.Discord" → "com.hnc.Discord".
    public static func bundleId(fromStacking s: String?) -> String? {
        guard var s = s?.trimmingCharacters(in: .whitespaces), !s.isEmpty else { return nil }
        if let r = s.range(of: "bundleIdentifier=") {
            s = String(s[r.upperBound...])
        }
        let id = s.prefix { $0 != "," && $0 != " " && $0 != ";" }
        return id.isEmpty ? nil : String(id)
    }

    static let timeLike: [NSRegularExpression] = [
        "^now$", "^\\d+\\s?(s|m|h|d|w|min|mins|hr|hrs)( ago)?$", "^\\d{1,2}:\\d{2}(\\s?[AaPp][Mm])?$", "^(yesterday|today)$",
        "^(mon|tue|wed|thu|fri|sat|sun)[a-z]*$", "^\\d+ (second|minute|hour|day)s? ago$",
    ].map { try! NSRegularExpression(pattern: $0, options: [.caseInsensitive]) }

    static func isTimeLike(_ s: String) -> Bool {
        let r = NSRange(s.startIndex..., in: s)
        return timeLike.contains { $0.firstMatch(in: s, range: r) != nil }
    }

    /// Static text under a notification, in reading order, not descending into nested notifications.
    static func texts(_ n: AXNode, isRoot: Bool = true) -> [(id: String?, text: String)] {
        if !isRoot && isNotification(n) { return [] }
        var out: [(String?, String)] = []
        if n.role == "AXStaticText" || n.role == "AXTextArea" || n.role == "AXTextField" {
            let t = (n.value ?? n.title ?? n.description ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            if !t.isEmpty { out.append((n.identifier, t)) }
        }
        for c in n.children { out.append(contentsOf: texts(c, isRoot: false)) }
        return out
    }

    /// One notification node → its strings.
    public static func notification(from n: AXNode) -> RawNotification? {
        let bundle = bundleId(fromStacking: n.stackingIdentifier)
        let all = texts(n)
        var raw: [String: String] = [
            "ax_role": n.role, "ax_subrole": n.subrole ?? "", "ax_description": n.description ?? "",
            "ax_stacking": n.stackingIdentifier ?? "", "ax_texts": all.map { "\($0.id ?? "-")=\($0.text)" }.joined(separator: " | "),
        ]
        // Identified texts (title / subtitle / body) when Notification Center labels them.
        func byId(_ names: [String]) -> String? {
            all.first { t in names.contains { ($0 == (t.id ?? "").lowercased()) } }?.text
        }
        var title = byId(["title"])
        var subtitle = byId(["subtitle"])
        var body = byId(["body", "message"])
        var appName: String?
        let descParts = splitTopLevel(n.description ?? "")
        // macOS 27 describes a notification as "Title, Body"; older versions as "App, Title, Body".
        // The first part is the app's name only when it isn't the title.
        let firstLooksLikeTitle = descParts.first.map { DiscordTitle.parse(title: $0, body: "").channel != nil } ?? false
        if descParts.count >= 3, !firstLooksLikeTitle, let first = descParts.first, !first.isEmpty, first.count <= 40, first != title, first != all.first?.text {
            appName = first
        }
        // An app icon labelled with the app's name, if Notification Center exposes one.
        if appName == nil, let icon = n.children.first(where: { $0.role == "AXImage" && !($0.description ?? "").isEmpty })?.description, icon.count <= 40 {
            appName = icon
        }

        if title == nil && body == nil {
            var ordered = all.map(\.text).filter { !isTimeLike($0) }
            // Banners sometimes start with the app's name.
            if let f = ordered.first, ordered.count > 1, f.caseInsensitiveCompare(appName ?? "\u{0}") == .orderedSame || f.caseInsensitiveCompare("Discord") == .orderedSame {
                appName = f
                ordered.removeFirst()
            }
            switch ordered.count {
            case 0:
                // Only a description: "Title, Body…" (macOS 27) or "App, Title, Body…" (older).
                if descParts.count >= 3, appName != nil, appName == descParts[0] {
                    title = descParts[1]
                    body = descParts[2...].joined(separator: ", ")
                    raw["ax_from"] = "description"
                } else if descParts.count >= 2 {
                    title = descParts[0]
                    body = descParts[1...].joined(separator: ", ")
                    raw["ax_from"] = "description"
                }
            case 1: title = ordered[0]; body = ""
            case 2: title = ordered[0]; body = ordered[1]
            default:
                title = ordered[0]
                subtitle = ordered[1..<(ordered.count - 1)].joined(separator: " ")
                body = ordered[ordered.count - 1]
            }
        }
        guard let t = title, !(t.isEmpty && (body ?? "").isEmpty) else { return nil }
        raw["ax_from"] = raw["ax_from"] ?? "texts"
        return RawNotification(bundleId: bundle, appName: appName, title: t, subtitle: subtitle ?? "", body: body ?? "", raw: raw)
    }

    /// Every notification visible in a Notification Center snapshot (banners and the open list).
    public static func notifications(in root: AXNode) -> [RawNotification] {
        var out: [RawNotification] = []
        func walk(_ n: AXNode) {
            if isWidget(n) || n.role == "AXMenuBar" { return }
            if isNotification(n) {
                let nested = n.children.contains(where: containsNotification)
                if !nested, let r = notification(from: n) { out.append(r); return }
            }
            n.children.forEach(walk)
        }
        walk(root)
        return out
    }

    /// "App, Bob (#ch, Server), body, more" → ["App", "Bob (#ch, Server)", "body", "more"]: commas inside parentheses don't split.
    static func splitTopLevel(_ s: String) -> [String] {
        var parts: [String] = []
        var cur = ""
        var depth = 0
        var chars = Array(s)[...]
        while let c = chars.first {
            chars = chars.dropFirst()
            if c == "(" { depth += 1 }
            if c == ")" { depth = max(0, depth - 1) }
            if c == ",", depth == 0, chars.first == " " {
                parts.append(cur)
                cur = ""
                chars = chars.dropFirst()
                continue
            }
            cur.append(c)
        }
        parts.append(cur)
        return parts
    }

    static func containsNotification(_ n: AXNode) -> Bool {
        isNotification(n) || n.children.contains(where: containsNotification)
    }
}

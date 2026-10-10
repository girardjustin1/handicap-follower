import Foundation

/// The app's own SQLite database: `~/Library/Application Support/ROAR Capture/messages.sqlite`.
/// The engine (`pnpm discord-import`) opens it read-only; WAL mode lets both run at once.
public final class MessageStore {
    public static var defaultDirectory: URL {
        FileManager.default.homeDirectoryForCurrentUser
            .appendingPathComponent("Library/Application Support/ROAR Capture", isDirectory: true)
    }
    public static var defaultPath: URL { defaultDirectory.appendingPathComponent("messages.sqlite") }

    /// The same app/title/body seen again within this many seconds is the same notification
    /// (e.g. strategy A caught the banner and strategy B finds it in the database later).
    public static let nearDuplicateWindow: TimeInterval = 15 * 60

    public enum InsertResult: Equatable { case inserted, duplicate }

    public let db: SQLiteDB

    public static let schema = """
    create table if not exists messages (
      id integer primary key autoincrement,
      captured_at text not null,              -- ISO 8601 UTC, when this app saw it
      delivered_at text,                      -- when macOS delivered it (strategy B), else null
      source text not null check (source in ('A', 'B')),
      app text not null,                      -- bundle id (com.hnc.Discord)
      server text,
      channel text,                           -- without '#', emoji kept
      author text,
      title text not null,
      body text not null,
      raw text not null default '{}',         -- JSON object: the raw strings + parse format
      hash text not null unique,              -- sha256(app, title, body, minute)
      exported_at text,
      synced_at text
    );
    create index if not exists messages_captured_at on messages (captured_at);
    create index if not exists messages_lookup on messages (app, title, body);
    """

    public init(path: URL = MessageStore.defaultPath) throws {
        try FileManager.default.createDirectory(at: path.deletingLastPathComponent(), withIntermediateDirectories: true)
        db = try SQLiteDB(path: path.path)
        try db.exec("pragma journal_mode = wal; pragma synchronous = normal;")
        try db.exec(Self.schema)
    }

    public static func iso(_ d: Date) -> String {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        f.timeZone = TimeZone(identifier: "UTC")
        return f.string(from: d)
    }

    public static func date(_ s: String?) -> Date? {
        guard let s else { return nil }
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f.date(from: s) ?? ISO8601DateFormatter().date(from: s)
    }

    @discardableResult
    public func insert(_ m: CapturedMessage) throws -> InsertResult {
        let anchor = m.deliveredAt ?? m.capturedAt
        let lo = Self.iso(anchor.addingTimeInterval(-Self.nearDuplicateWindow))
        let hi = Self.iso(anchor.addingTimeInterval(Self.nearDuplicateWindow))
        let near = try db.query(
            "select id from messages where app = ? and title = ? and body = ? and coalesce(delivered_at, captured_at) between ? and ? limit 1",
            [.text(m.app), .text(m.title), .text(m.body), .text(lo), .text(hi)])
        if !near.isEmpty { return .duplicate }
        let n = try db.run(
            """
            insert or ignore into messages (captured_at, delivered_at, source, app, server, channel, author, title, body, raw, hash)
            values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            [.text(Self.iso(m.capturedAt)), m.deliveredAt.map { .text(Self.iso($0)) } ?? .null, .text(m.source.rawValue), .text(m.app),
             m.server.map { .text($0) } ?? .null, m.channel.map { .text($0) } ?? .null, m.author.map { .text($0) } ?? .null,
             .text(m.title), .text(m.body), .text(m.raw), .text(m.hash)])
        return n > 0 ? .inserted : .duplicate
    }

    public struct Row: Equatable, Sendable {
        public var id: Int64
        public var capturedAt: String
        public var deliveredAt: String?
        public var source: String
        public var app: String
        public var server: String?
        public var channel: String?
        public var author: String?
        public var title: String
        public var body: String
        public var raw: String
        public var hash: String
        public var exportedAt: String?
        public var syncedAt: String?
    }

    private func row(_ r: [String: SQLiteDB.Value]) -> Row {
        Row(id: r["id"]?.int ?? 0, capturedAt: r["captured_at"]?.string ?? "", deliveredAt: r["delivered_at"]?.string, source: r["source"]?.string ?? "",
            app: r["app"]?.string ?? "", server: r["server"]?.string, channel: r["channel"]?.string, author: r["author"]?.string,
            title: r["title"]?.string ?? "", body: r["body"]?.string ?? "", raw: r["raw"]?.string ?? "{}", hash: r["hash"]?.string ?? "",
            exportedAt: r["exported_at"]?.string, syncedAt: r["synced_at"]?.string)
    }

    public func all(limit: Int = 10_000) throws -> [Row] {
        try db.query("select * from messages order by captured_at desc, id desc limit ?", [.int(Int64(limit))]).map(row)
    }

    public func latest() throws -> Row? {
        try db.query("select * from messages order by captured_at desc, id desc limit 1").first.map(row)
    }

    /// Rows captured since local midnight.
    public func countSince(_ d: Date) throws -> Int {
        Int(try db.query("select count(*) as n from messages where captured_at >= ?", [.text(Self.iso(d))]).first?["n"]?.int ?? 0)
    }

    public func count() throws -> Int {
        Int(try db.query("select count(*) as n from messages").first?["n"]?.int ?? 0)
    }

    public func delete(hashes: [String]) throws {
        for h in hashes { try db.run("delete from messages where hash = ?", [.text(h)]) }
    }

    // MARK: CSV

    public static let csvColumns = ["id", "captured_at", "delivered_at", "source", "app", "server", "channel", "author", "title", "body", "hash"]

    static func csvField(_ s: String?) -> String {
        guard let s else { return "" }
        if s.contains(where: { $0 == "," || $0 == "\"" || $0 == "\n" || $0 == "\r" }) {
            return "\"" + s.replacingOccurrences(of: "\"", with: "\"\"") + "\""
        }
        return s
    }

    /// CSV of the rows whose channel passes `filter` (oldest first). Marks them exported.
    public func exportCSV(filter: ChannelFilter, markExported: Bool = true, now: Date = Date()) throws -> (csv: String, count: Int) {
        let rows = try all(limit: 1_000_000).reversed().filter { r in
            filter.matches(channel: r.channel, fallbackText: r.title)
        }
        var lines = [Self.csvColumns.joined(separator: ",")]
        for r in rows {
            lines.append([String(r.id), r.capturedAt, r.deliveredAt, r.source, r.app, r.server, r.channel, r.author, r.title, r.body, r.hash].map(Self.csvField).joined(separator: ","))
        }
        if markExported {
            let stamp = Self.iso(now)
            for r in rows { try db.run("update messages set exported_at = ? where id = ?", [.text(stamp), .int(r.id)]) }
        }
        return (lines.joined(separator: "\r\n") + "\r\n", rows.count)
    }
}

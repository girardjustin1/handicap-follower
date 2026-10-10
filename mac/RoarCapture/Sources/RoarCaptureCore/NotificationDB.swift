import Foundation

/// Strategy B: macOS's own notification database, kept by `usernoted` under
/// `~/Library/Group Containers/group.com.apple.usernoted/`. It is protected by TCC, so it can
/// only be read with Full Disk Access, and its path and format are private and change between
/// macOS versions — nothing here assumes them blindly:
///
///  * `discover` looks for SQLite files under the container and keeps the ones that have an
///    app table and a record table (the shape used since macOS 10.15: `app(app_id, identifier)`,
///    `record(rec_id, app_id, data, delivered_date, …)`).
///  * `RecordDecoder` reads a record's `data` blob — a binary plist (`req.titl / subt / body`),
///    or an NSKeyedArchiver archive — and returns whatever title / subtitle / body it finds.
///  * Anything else is reported as an unknown format, with the tables and columns it saw.
public enum NotificationDB {
    public static var containerURL: URL {
        FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Group Containers/group.com.apple.usernoted", isDirectory: true)
    }

    public enum Status: Equatable, Sendable {
        /// The container can't be listed: Full Disk Access is not granted (or the folder is gone).
        case notReadable(String)
        /// Readable, but no SQLite file looks like a notification database.
        case noDatabase(String)
        /// A database was found but its tables or records are not a format we can decode.
        case unknownFormat(String)
        case ok(path: String, records: Int)

        public var summary: String {
            switch self {
            case .notReadable(let s): return "not readable — \(s)"
            case .noDatabase(let s): return "no notification database found — \(s)"
            case .unknownFormat(let s): return "unknown format — \(s)"
            case .ok(let p, let n): return "readable: \(p) (\(n) Discord record\(n == 1 ? "" : "s"))"
            }
        }
    }

    static let sqliteMagic = Data("SQLite format 3\u{0}".utf8)

    /// Every SQLite file under `root` (depth ≤ 4), probed by its header — names differ by version.
    public static func sqliteFiles(under root: URL) throws -> [URL] {
        let fm = FileManager.default
        guard let e = fm.enumerator(at: root, includingPropertiesForKeys: [.isRegularFileKey, .fileSizeKey], options: [.skipsPackageDescendants]) else {
            throw SQLiteDB.Failure(description: "cannot enumerate \(root.path)")
        }
        var out: [URL] = []
        for case let url as URL in e {
            if e.level > 4 { e.skipDescendants(); continue }
            let name = url.lastPathComponent
            if name.hasSuffix("-wal") || name.hasSuffix("-shm") || name.hasSuffix("-journal") { continue }
            guard (try? url.resourceValues(forKeys: [.isRegularFileKey]).isRegularFile) == true else { continue }
            guard let h = try? FileHandle(forReadingFrom: url) else { continue }
            let head = (try? h.read(upToCount: 16)) ?? Data()
            try? h.close()
            if head == sqliteMagic { out.append(url) }
        }
        return out.sorted { $0.path < $1.path }
    }

    /// Copy a (possibly locked, WAL-mode) database and its -wal / -shm into a temp folder and open the copy.
    public static func openCopy(_ url: URL) throws -> (SQLiteDB, URL) {
        let fm = FileManager.default
        let dir = fm.temporaryDirectory.appendingPathComponent("roar-capture-db-\(UUID().uuidString)", isDirectory: true)
        try fm.createDirectory(at: dir, withIntermediateDirectories: true)
        let dest = dir.appendingPathComponent(url.lastPathComponent)
        try fm.copyItem(at: url, to: dest)
        for suffix in ["-wal", "-shm"] {
            let side = URL(fileURLWithPath: url.path + suffix)
            if fm.fileExists(atPath: side.path) { try? fm.copyItem(at: side, to: URL(fileURLWithPath: dest.path + suffix)) }
        }
        return (try SQLiteDB(path: dest.path), dir)
    }

    public struct Layout: Equatable, Sendable {
        public var appTable: String
        public var appIdColumn: String
        public var identifierColumn: String
        public var recordTable: String
        public var recordAppColumn: String
        public var dataColumn: String
        public var deliveredColumn: String?
        public var recordIdColumn: String
    }

    /// Which tables/columns hold apps and records, if this database has them.
    public static func layout(of db: SQLiteDB) throws -> Layout? {
        let tables = try db.tables()
        guard tables.contains("app"), tables.contains("record") else { return nil }
        let appCols = try db.columns("app")
        let recCols = try db.columns("record")
        guard let appId = appCols.first(where: { $0 == "app_id" }) ?? appCols.first,
              let ident = appCols.first(where: { $0 == "identifier" }) ?? appCols.first(where: { $0.contains("ident") }),
              recCols.contains(appId) || recCols.contains("app_id"),
              let data = recCols.first(where: { $0 == "data" }) else { return nil }
        let delivered = recCols.first(where: { $0 == "delivered_date" }) ?? recCols.first(where: { $0.contains("date") })
        let recId = recCols.first(where: { $0 == "rec_id" }) ?? "rowid"
        return Layout(appTable: "app", appIdColumn: appId, identifierColumn: ident, recordTable: "record",
                      recordAppColumn: recCols.contains(appId) ? appId : "app_id", dataColumn: data, deliveredColumn: delivered, recordIdColumn: recId)
    }

    /// Find the database, read every record for `bundleIds` delivered after `since`.
    public static func read(root: URL = containerURL, bundleIds: Set<String>, since: Date? = nil) -> (Status, [RawNotification]) {
        let files: [URL]
        do {
            // Listing the container is exactly what TCC blocks without Full Disk Access.
            _ = try FileManager.default.contentsOfDirectory(atPath: root.path)
            files = try sqliteFiles(under: root)
        } catch {
            return (.notReadable("\(root.path): \((error as NSError).localizedDescription) — grant Full Disk Access"), [])
        }
        if files.isEmpty { return (.noDatabase("\(root.path) has no SQLite files"), []) }
        var seenShapes: [String] = []
        for f in files {
            do {
                let (db, tmp) = try openCopy(f)
                defer { try? FileManager.default.removeItem(at: tmp) }
                guard let l = try layout(of: db) else {
                    seenShapes.append("\(f.lastPathComponent): tables \(try db.tables().sorted().joined(separator: ","))")
                    continue
                }
                let ids = bundleIds.map { "'\($0.replacingOccurrences(of: "'", with: "''"))'" }.joined(separator: ",")
                var sql = "select r.\(l.recordIdColumn) as rid, r.\(l.dataColumn) as data, a.\(l.identifierColumn) as ident"
                if let d = l.deliveredColumn { sql += ", r.\(d) as delivered" }
                sql += " from \(l.recordTable) r join \(l.appTable) a on a.\(l.appIdColumn) = r.\(l.recordAppColumn) where a.\(l.identifierColumn) in (\(ids))"
                if let d = l.deliveredColumn, let since { sql += " and r.\(d) >= \(since.timeIntervalSinceReferenceDate)" }
                sql += " order by rid"
                let rows = try db.query(sql)
                var out: [RawNotification] = []
                var undecodable = 0
                for r in rows {
                    guard let blob = r["data"]?.data, var n = RecordDecoder.decode(blob) else { undecodable += 1; continue }
                    n.bundleId = n.bundleId ?? r["ident"]?.string
                    if n.deliveredAt == nil, let d = r["delivered"]?.double { n.deliveredAt = Date(timeIntervalSinceReferenceDate: d) }
                    n.raw["db_record"] = r["rid"]?.string ?? ""
                    n.raw["db_file"] = f.path
                    out.append(n)
                }
                if !rows.isEmpty && out.isEmpty {
                    return (.unknownFormat("\(f.path): \(rows.count) record(s), none decodable (encrypted or a new encoding)"), [])
                }
                return (.ok(path: f.path, records: out.count), out)
            } catch {
                seenShapes.append("\(f.lastPathComponent): \(error)")
            }
        }
        return (.unknownFormat("no app/record tables in \(files.count) SQLite file(s): \(seenShapes.prefix(4).joined(separator: "; "))"), [])
    }
}

/// Decodes one notification record blob.
public enum RecordDecoder {
    static let titleKeys = ["titl", "title", "NSTitle"]
    static let subtitleKeys = ["subt", "subtitle", "NSSubtitle"]
    static let bodyKeys = ["body", "informativeText", "message", "NSInformativetext"]
    static let appKeys = ["app", "bundleIdentifier", "bundle_id"]
    static let dateKeys = ["date", "deliveredDate", "delivered_date"]

    public static func decode(_ data: Data) -> RawNotification? {
        guard let top = try? PropertyListSerialization.propertyList(from: data, options: [], format: nil) else { return nil }
        let obj: Any
        if let d = top as? [String: Any], d["$archiver"] != nil, let resolved = KeyedArchive.resolve(d) {
            obj = resolved
        } else {
            obj = top
        }
        // The request dictionary holds the content on every version seen so far; look there first.
        let scope: Any = (obj as? [String: Any])?["req"] ?? obj
        let title = find(scope, titleKeys) as? String ?? find(obj, titleKeys) as? String
        let body = find(scope, bodyKeys) as? String ?? find(obj, bodyKeys) as? String
        guard title != nil || body != nil else { return nil }
        let subtitle = find(scope, subtitleKeys) as? String ?? ""
        let app = (obj as? [String: Any]).flatMap { $0["app"] as? String } ?? find(obj, appKeys) as? String
        var date: Date?
        if let v = (obj as? [String: Any])?["date"] ?? find(obj, dateKeys) {
            if let d = v as? Date { date = d } else if let n = v as? NSNumber { date = Date(timeIntervalSinceReferenceDate: n.doubleValue) }
        }
        return RawNotification(bundleId: app, appName: nil, title: title ?? "", subtitle: subtitle, body: body ?? "", deliveredAt: date, raw: ["decoder": top is [String: Any] && (top as! [String: Any])["$archiver"] != nil ? "keyed-archive" : "plist"])
    }

    /// Breadth-first: the first value under any of `keys`.
    static func find(_ root: Any, _ keys: [String]) -> Any? {
        var queue: [Any] = [root]
        var steps = 0
        while !queue.isEmpty, steps < 5000 {
            steps += 1
            let cur = queue.removeFirst()
            if let d = cur as? [String: Any] {
                for k in keys { if let v = d[k], !(v is [String: Any]), !(v is [Any]) { return v } }
                queue.append(contentsOf: d.keys.sorted().compactMap { d[$0] })
            } else if let a = cur as? [Any] {
                queue.append(contentsOf: a)
            }
        }
        return nil
    }
}

/// A minimal NSKeyedArchiver reader: turns `$objects` / `$top` into plain dictionaries,
/// arrays and strings without instantiating any class (so unknown private classes are fine).
enum KeyedArchive {
    /// The integer inside a CFKeyedArchiverUID. Foundation does not expose it, but its
    /// description is stable: "<CFKeyedArchiverUID 0x…>{value = 7}".
    static func uid(_ v: Any) -> Int? {
        let t = String(describing: type(of: v))
        guard t.contains("UID") || t.contains("CFType") else { return nil }
        let s = String(describing: v)
        guard s.contains("CFKeyedArchiverUID"), let r = s.range(of: "value = ") else { return nil }
        return Int(s[r.upperBound...].prefix { $0.isNumber })
    }

    static func resolve(_ archive: [String: Any]) -> Any? {
        guard let objects = archive["$objects"] as? [Any], let top = archive["$top"] as? [String: Any] else { return nil }
        var cache: [Int: Any] = [:]
        func value(_ v: Any, depth: Int) -> Any {
            if depth > 40 { return "" }
            if let i = uid(v) { return object(i, depth: depth + 1) }
            if let a = v as? [Any] { return a.map { value($0, depth: depth + 1) } }
            return v
        }
        func object(_ i: Int, depth: Int) -> Any {
            if let c = cache[i] { return c }
            guard i >= 0, i < objects.count else { return "" }
            let o = objects[i]
            if let s = o as? String, s == "$null" { return "" }
            guard let d = o as? [String: Any] else { cache[i] = o; return o }
            if let keys = d["NS.keys"] as? [Any], let vals = d["NS.objects"] as? [Any] {
                var out: [String: Any] = [:]
                for (k, v) in zip(keys, vals) { out[String(describing: value(k, depth: depth))] = value(v, depth: depth) }
                cache[i] = out
                return out
            }
            if let vals = d["NS.objects"] as? [Any] {
                let out = vals.map { value($0, depth: depth) }
                cache[i] = out
                return out
            }
            if let s = d["NS.string"] as? String { cache[i] = s; return s }
            if let t = d["NS.time"] as? Double { let dt = Date(timeIntervalSinceReferenceDate: t); cache[i] = dt; return dt }
            var out: [String: Any] = [:]
            for (k, v) in d where k != "$class" { out[k] = value(v, depth: depth) }
            cache[i] = out
            return out
        }
        if let root = top["root"] { return value(root, depth: 0) }
        var out: [String: Any] = [:]
        for (k, v) in top { out[k] = value(v, depth: 0) }
        return out
    }
}

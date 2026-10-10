import Foundation
import SQLite3

/// A very small wrapper over the SQLite C API (the macOS SDK's libsqlite3).
public final class SQLiteDB {
    public enum Value: Equatable, Sendable {
        case null, int(Int64), double(Double), text(String), blob(Data)
        public var string: String? { if case .text(let s) = self { return s }; if case .int(let i) = self { return String(i) }; if case .double(let d) = self { return String(d) }; return nil }
        public var int: Int64? { if case .int(let i) = self { return i }; if case .double(let d) = self { return Int64(d) }; if case .text(let s) = self { return Int64(s) }; return nil }
        public var double: Double? { if case .double(let d) = self { return d }; if case .int(let i) = self { return Double(i) }; return nil }
        public var data: Data? { if case .blob(let d) = self { return d }; if case .text(let s) = self { return Data(s.utf8) }; return nil }
    }

    public struct Failure: Error, CustomStringConvertible {
        public let description: String
    }

    let handle: OpaquePointer
    public let path: String

    public init(path: String, readOnly: Bool = false) throws {
        var db: OpaquePointer?
        let flags = readOnly ? SQLITE_OPEN_READONLY : (SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE)
        let rc = sqlite3_open_v2(path, &db, flags | SQLITE_OPEN_FULLMUTEX, nil)
        guard rc == SQLITE_OK, let db else {
            let msg = db.map { String(cString: sqlite3_errmsg($0)) } ?? "code \(rc)"
            if let db { sqlite3_close(db) }
            throw Failure(description: "open \(path): \(msg)")
        }
        handle = db
        self.path = path
        sqlite3_busy_timeout(db, 3000)
    }

    deinit { sqlite3_close(handle) }

    private static let transient = unsafeBitCast(-1, to: sqlite3_destructor_type.self)

    private func prepare(_ sql: String, _ params: [Value]) throws -> OpaquePointer {
        var stmt: OpaquePointer?
        guard sqlite3_prepare_v2(handle, sql, -1, &stmt, nil) == SQLITE_OK, let stmt else {
            throw Failure(description: "prepare: \(String(cString: sqlite3_errmsg(handle))) — \(sql.prefix(120))")
        }
        for (i, p) in params.enumerated() {
            let idx = Int32(i + 1)
            switch p {
            case .null: sqlite3_bind_null(stmt, idx)
            case .int(let v): sqlite3_bind_int64(stmt, idx, v)
            case .double(let v): sqlite3_bind_double(stmt, idx, v)
            case .text(let v): sqlite3_bind_text(stmt, idx, v, -1, Self.transient)
            case .blob(let v): _ = v.withUnsafeBytes { sqlite3_bind_blob(stmt, idx, $0.baseAddress, Int32(v.count), Self.transient) }
            }
        }
        return stmt
    }

    /// Run a statement that returns no rows. Returns the number of rows changed.
    @discardableResult
    public func run(_ sql: String, _ params: [Value] = []) throws -> Int {
        let stmt = try prepare(sql, params)
        defer { sqlite3_finalize(stmt) }
        let rc = sqlite3_step(stmt)
        guard rc == SQLITE_DONE || rc == SQLITE_ROW else {
            throw Failure(description: "step: \(String(cString: sqlite3_errmsg(handle)))")
        }
        return Int(sqlite3_changes(handle))
    }

    /// Several statements separated by ";" (no parameters).
    public func exec(_ sql: String) throws {
        var err: UnsafeMutablePointer<CChar>?
        if sqlite3_exec(handle, sql, nil, nil, &err) != SQLITE_OK {
            let msg = err.map { String(cString: $0) } ?? "unknown"
            sqlite3_free(err)
            throw Failure(description: "exec: \(msg)")
        }
    }

    public func query(_ sql: String, _ params: [Value] = []) throws -> [[String: Value]] {
        let stmt = try prepare(sql, params)
        defer { sqlite3_finalize(stmt) }
        var rows: [[String: Value]] = []
        while true {
            let rc = sqlite3_step(stmt)
            if rc == SQLITE_DONE { break }
            guard rc == SQLITE_ROW else { throw Failure(description: "step: \(String(cString: sqlite3_errmsg(handle)))") }
            var row: [String: Value] = [:]
            for c in 0..<sqlite3_column_count(stmt) {
                let name = String(cString: sqlite3_column_name(stmt, c))
                switch sqlite3_column_type(stmt, c) {
                case SQLITE_INTEGER: row[name] = .int(sqlite3_column_int64(stmt, c))
                case SQLITE_FLOAT: row[name] = .double(sqlite3_column_double(stmt, c))
                case SQLITE_TEXT: row[name] = .text(String(cString: sqlite3_column_text(stmt, c)))
                case SQLITE_BLOB:
                    let n = Int(sqlite3_column_bytes(stmt, c))
                    if let p = sqlite3_column_blob(stmt, c), n > 0 { row[name] = .blob(Data(bytes: p, count: n)) } else { row[name] = .blob(Data()) }
                default: row[name] = .null
                }
            }
            rows.append(row)
        }
        return rows
    }

    public func tables() throws -> Set<String> {
        Set(try query("select name from sqlite_master where type = 'table'").compactMap { $0["name"]?.string })
    }

    public func columns(_ table: String) throws -> [String] {
        try query("pragma table_info(\"\(table.replacingOccurrences(of: "\"", with: ""))\")").compactMap { $0["name"]?.string }
    }
}

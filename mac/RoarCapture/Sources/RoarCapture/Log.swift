import Foundation

/// Plain-text log at ~/Library/Logs/ROAR Capture/capture.log (also echoed to stderr when
/// `echo` is on, which the self-test uses). Message bodies are logged truncated.
final class Log {
    static let shared = Log()
    static var directory: URL {
        FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Logs/ROAR Capture", isDirectory: true)
    }
    var echo = false
    private let queue = DispatchQueue(label: "app.roarbet.capture.log")
    private let url: URL
    private let stamp: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f
    }()

    init(file: String = "capture.log") {
        try? FileManager.default.createDirectory(at: Log.directory, withIntermediateDirectories: true)
        url = Log.directory.appendingPathComponent(file)
    }

    func callAsFunction(_ s: String) {
        let line = "\(stamp.string(from: Date())) \(s)\n"
        if echo { FileHandle.standardError.write(Data(line.utf8)) }
        queue.async { [url] in
            if let h = try? FileHandle(forWritingTo: url) {
                h.seekToEndOfFile()
                h.write(Data(line.utf8))
                try? h.close()
            } else {
                try? Data(line.utf8).write(to: url)
            }
        }
    }

    func flush() { queue.sync {} }

    var path: String { url.path }
}

let log = Log.shared

extension String {
    func truncated(_ n: Int) -> String {
        let one = replacingOccurrences(of: "\n", with: " ")
        return one.count <= n ? one : String(one.prefix(n - 1)) + "…"
    }
}

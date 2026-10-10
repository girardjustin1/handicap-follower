// swift-tools-version: 6.0
// ROAR Capture — a menu-bar app that keeps the Discord notifications this Mac already shows.
// `swift build` builds the binaries; scripts/build-app.sh assembles RoarCapture.app.
import PackageDescription

let package = Package(
    name: "RoarCapture",
    platforms: [.macOS(.v14)],
    products: [
        .executable(name: "RoarCapture", targets: ["RoarCapture"]),
    ],
    targets: [
        // Pure logic: parsing, filtering, dedupe, the SQLite store, the notification-DB reader.
        // No AppKit, so every piece is unit-tested with fixtures.
        .target(
            name: "RoarCaptureCore",
            linkerSettings: [.linkedLibrary("sqlite3")]
        ),
        // The app: menu bar UI, Accessibility capture, the notification-DB poller, self-test.
        .executableTarget(
            name: "RoarCapture",
            dependencies: ["RoarCaptureCore"]
        ),
        .testTarget(
            name: "RoarCaptureCoreTests",
            dependencies: ["RoarCaptureCore"]
        ),
    ],
    swiftLanguageModes: [.v5]
)

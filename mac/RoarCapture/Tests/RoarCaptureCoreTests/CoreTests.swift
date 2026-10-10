import Foundation
import Testing
@testable import RoarCaptureCore

@Suite("Discord titles")
struct TitleTests {
    @Test func authorChannelServer() {
        let o = DiscordTitle.parse(title: "TestCapper (#nfl-picks, ROAR Test)", body: "Cowboys -3 (-110) 2u. Bet link: https://tail.link/test")
        #expect(o.format == "author-channel-server")
        #expect(o.author == "TestCapper")
        #expect(o.channel == "nfl-picks")
        #expect(o.server == "ROAR Test")
        #expect(o.body.hasPrefix("Cowboys -3"))
    }

    @Test func emojiChannelAndServerWithComma() {
        let o = DiscordTitle.parse(title: "Sharp Sam (#🏈-nfl-picks, Picks, Props & More)", body: "x")
        #expect(o.channel == "🏈-nfl-picks")
        #expect(o.server == "Picks, Props & More")
        #expect(o.author == "Sharp Sam")
    }

    @Test func authorWithParentheses() {
        let o = DiscordTitle.parse(title: "Bob (VIP) (#nfl-picks, ROAR)", body: "x")
        #expect(o.author == "Bob (VIP)")
        #expect(o.channel == "nfl-picks")
    }

    @Test func thread() {
        let o = DiscordTitle.parse(title: "Bob (Week 6 card, #nfl-picks)", body: "x")
        #expect(o.format == "author-thread-channel")
        #expect(o.thread == "Week 6 card")
        #expect(o.channel == "nfl-picks")
        #expect(o.server == nil)
    }

    @Test func channelFirstWithAuthorInBody() {
        let o = DiscordTitle.parse(title: "#⚽-soccer-picks (ROAR)", body: "Kelly: Arsenal ML -120")
        #expect(o.format == "channel-server-author-body")
        #expect(o.channel == "⚽-soccer-picks")
        #expect(o.author == "Kelly")
        #expect(o.body == "Arsenal ML -120")
    }

    @Test func subtitleChannel() {
        let o = DiscordTitle.parse(title: "Bob", subtitle: "#nfl-picks, ROAR", body: "x")
        #expect(o.channel == "nfl-picks")
        #expect(o.server == "ROAR")
        #expect(o.author == "Bob")
    }

    @Test func directMessageAndJunk() {
        #expect(DiscordTitle.parse(title: "Bob", body: "hey").format == "title-only")
        #expect(DiscordTitle.parse(title: "Bob", body: "hey").channel == nil)
        #expect(DiscordTitle.parse(title: "", body: "hey").format == "empty-title")
        #expect(DiscordTitle.parse(title: "Bob (Friends)", body: "hey").format == "author-parenthetical")
        #expect(DiscordTitle.parse(title: "Weird ((", body: "x").channel == nil)
    }

    @Test func invisibleMarksAndSpaces() {
        let o = DiscordTitle.parse(title: "\u{2068}Bob\u{2069}  (#nfl-picks,  ROAR)", body: "x")
        #expect(o.author == "Bob")
        #expect(o.server == "ROAR")
    }
}

@Suite("Channel filter")
struct FilterTests {
    @Test func normalize() {
        #expect(ChannelFilter.normalize("#🏈-NFL Picks!") == "nfl-picks")
        #expect(ChannelFilter.normalize("nfl_picks") == "nfl-picks")
        #expect(ChannelFilter.normalize("🏈") == "")
    }

    @Test func looseMatching() {
        let f = ChannelFilter(channels: ["nfl-picks"])
        #expect(f.matches(channel: "🏈-nfl-picks", fallbackText: ""))
        #expect(f.matches(channel: "NFL Picks", fallbackText: ""))
        #expect(f.matches(channel: "vip-nfl-picks", fallbackText: ""))
        #expect(!f.matches(channel: "⚽-soccer-picks", fallbackText: ""))
        #expect(!f.matches(channel: "nfl-picksx", fallbackText: ""))
        #expect(!f.matches(channel: "nfl", fallbackText: ""))
        // Unparsed title: search the text.
        #expect(f.matches(channel: nil, fallbackText: "Bob in #🏈-nfl-picks"))
        #expect(!ChannelFilter(channels: []).matches(channel: "nfl-picks", fallbackText: ""))
    }

    @Test func defaultWords() {
        let f = ChannelFilter()
        for c in ["🏈-nfl-picks", "🏀-nba-wnba-picks", "wnba", "⚾-mlb-picks", "⚽-soccer-picks", "Picks"] { #expect(f.matches(channel: c, fallbackText: ""), "\(c)") }
        for c in ["general", "nfl-chat-x".replacingOccurrences(of: "nfl", with: "nhl"), "announcements"] { #expect(!f.matches(channel: c, fallbackText: ""), "\(c)") }
    }

    @Test func onlyDiscordUnlessTestMode() {
        let n = RawNotification(bundleId: AppIds.roarCapture, appName: nil, title: "TestCapper (#nfl-picks, ROAR Test)", body: "x")
        let o = DiscordTitle.parse(title: n.title, body: n.body)
        #expect(!ChannelFilter().accepts(n, origin: o))
        #expect(ChannelFilter(testMode: true).accepts(n, origin: o))
        var d = n
        d.title = "Sam (#nfl-picks, ROAR)"
        d.bundleId = AppIds.discord
        #expect(ChannelFilter().accepts(d, origin: o))
        d.bundleId = "com.tinyspeck.slackmacgap"
        #expect(!ChannelFilter().accepts(d, origin: o))
        d.bundleId = nil
        d.appName = "Discord"
        #expect(ChannelFilter().accepts(d, origin: o))
        // Unknown app (macOS 27): only a Discord server-message title in a kept channel.
        d.appName = nil
        #expect(ChannelFilter().accepts(d, origin: o))
        d.title = "Bob"
        #expect(!ChannelFilter().accepts(d, origin: DiscordTitle.parse(title: "Bob", body: "Bills -2.5 in nfl-picks")))
        // The test notification is never Discord, even with Discord's bundle id.
        var t = n
        t.bundleId = AppIds.discord
        #expect(!ChannelFilter().accepts(t, origin: o))
    }
}

@Suite("Dedupe")
struct DedupeTests {
    @Test func hashIsPerMinute() {
        let t = Date(timeIntervalSince1970: 1_760_000_000) // exact minute boundary + 20 s
        let a = Pipeline.hash(app: "d", title: "t", body: "b", at: t)
        #expect(a == Pipeline.hash(app: "d", title: "t", body: "b", at: t.addingTimeInterval(10)))
        #expect(a != Pipeline.hash(app: "d", title: "t", body: "b", at: t.addingTimeInterval(120)))
        #expect(a != Pipeline.hash(app: "d", title: "t", body: "c", at: t))
        #expect(a.count == 64)
    }

    @Test func recentSet() {
        var r = RecentSet(window: 60)
        let now = Date()
        let first = r.insert("k", now: now)
        let again = r.insert("k", now: now.addingTimeInterval(30))
        let later = r.insert("k", now: now.addingTimeInterval(61))
        #expect(first && !again && later)
    }

    @Test func pipelineFillsFields() throws {
        let n = RawNotification(bundleId: AppIds.discord, appName: "Discord", title: "Sam (#🏈-nfl-picks, ROAR)", body: "Bills -2.5\nBet link: https://tail.link/abc")
        let m = try #require(Pipeline.process(n, source: .accessibility, filter: ChannelFilter()))
        #expect(m.author == "Sam")
        #expect(m.channel == "🏈-nfl-picks")
        #expect(m.server == "ROAR")
        #expect(m.source == .accessibility)
        let raw = try JSONSerialization.jsonObject(with: Data(m.raw.utf8)) as? [String: String]
        #expect(raw?["parse_format"] == "author-channel-server")
        #expect(raw?["title"] == n.title)
        #expect(Pipeline.process(RawNotification(bundleId: AppIds.discord, appName: nil, title: "Sam (#general, ROAR)", body: "hi"), source: .accessibility, filter: ChannelFilter()) == nil)
    }
}

@Suite("Store")
struct StoreTests {
    func tempStore() throws -> MessageStore {
        try MessageStore(path: FileManager.default.temporaryDirectory.appendingPathComponent("rc-test-\(UUID().uuidString)/messages.sqlite"))
    }

    func msg(_ body: String, at: Date, source: CaptureSource = .accessibility, delivered: Date? = nil) -> CapturedMessage {
        Pipeline.process(RawNotification(bundleId: AppIds.discord, appName: nil, title: "Sam (#nfl-picks, ROAR)", body: body, deliveredAt: delivered), source: source, filter: ChannelFilter(), now: at)!
    }

    @Test func insertDedupeAndCSV() throws {
        let s = try tempStore()
        let t = Date()
        #expect(try s.insert(msg("Bills -2.5, \"lock\"", at: t)) == .inserted)
        #expect(try s.insert(msg("Bills -2.5, \"lock\"", at: t)) == .duplicate)                          // same hash
        #expect(try s.insert(msg("Bills -2.5, \"lock\"", at: t.addingTimeInterval(300), source: .database, delivered: t)) == .duplicate) // B sees A's banner later
        #expect(try s.insert(msg("Bills -2.5, \"lock\"", at: t.addingTimeInterval(3600))) == .inserted)   // an hour later: a new post
        #expect(try s.insert(msg("Ravens +3", at: t)) == .inserted)
        #expect(try s.count() == 3)
        let (csv, n) = try s.exportCSV(filter: ChannelFilter())
        #expect(n == 3)
        #expect(csv.contains("\"Bills -2.5, \"\"lock\"\"\""))
        #expect(csv.hasPrefix("id,captured_at,delivered_at,source,app,server,channel,author,title,body,hash\r\n"))
        #expect(try s.all().allSatisfy { $0.exportedAt != nil })
        #expect(try s.exportCSV(filter: ChannelFilter(channels: ["soccer-picks"]), markExported: false).count == 0)
    }
}

@Suite("Notification database records")
struct RecordTests {
    @Test func binaryPlistRecord() throws {
        let rec: [String: Any] = [
            "app": "com.hnc.Discord", "date": 781_000_000.5,
            "req": ["titl": "Sam (#nfl-picks, ROAR)", "subt": "", "body": "Bills -2.5", "iden": "abc"],
        ]
        let data = try PropertyListSerialization.data(fromPropertyList: rec, format: .binary, options: 0)
        let n = try #require(RecordDecoder.decode(data))
        #expect(n.bundleId == "com.hnc.Discord")
        #expect(n.title == "Sam (#nfl-picks, ROAR)")
        #expect(n.body == "Bills -2.5")
        #expect(n.deliveredAt == Date(timeIntervalSinceReferenceDate: 781_000_000.5))
        #expect(n.raw["decoder"] == "plist")
    }

    @Test func keyedArchiveRecord() throws {
        let rec: NSDictionary = ["app": "com.hnc.Discord", "req": ["title": "Sam (#nfl-picks, ROAR)", "subtitle": "sub", "body": "Ravens +3"] as NSDictionary]
        let data = try NSKeyedArchiver.archivedData(withRootObject: rec, requiringSecureCoding: false)
        let n = try #require(RecordDecoder.decode(data))
        #expect(n.title == "Sam (#nfl-picks, ROAR)")
        #expect(n.subtitle == "sub")
        #expect(n.body == "Ravens +3")
        #expect(n.bundleId == "com.hnc.Discord")
        #expect(n.raw["decoder"] == "keyed-archive")
    }

    @Test func garbageIsNil() {
        #expect(RecordDecoder.decode(Data("not a plist".utf8)) == nil)
        let empty = try! PropertyListSerialization.data(fromPropertyList: ["x": 1], format: .binary, options: 0)
        #expect(RecordDecoder.decode(empty) == nil)
    }

    /// A fixture shaped like usernoted's db2/db: app + record tables, binary plist blobs.
    @Test func readsFixtureDatabase() throws {
        let root = FileManager.default.temporaryDirectory.appendingPathComponent("rc-usernoted-\(UUID().uuidString)", isDirectory: true)
        try FileManager.default.createDirectory(at: root.appendingPathComponent("db2"), withIntermediateDirectories: true)
        try Data("not sqlite".utf8).write(to: root.appendingPathComponent("db2/notes.txt"))
        let db = try SQLiteDB(path: root.appendingPathComponent("db2/db").path)
        try db.exec("""
        create table app (app_id integer primary key, identifier varchar, badge integer null);
        create table record (rec_id integer primary key, app_id integer, uuid blob, data blob, request_date real, delivered_date real, presented bool);
        insert into app values (1, 'com.hnc.Discord', null), (2, 'com.apple.mail', null);
        """)
        func blob(_ t: String, _ b: String) throws -> Data {
            try PropertyListSerialization.data(fromPropertyList: ["app": "x", "req": ["titl": t, "body": b]], format: .binary, options: 0)
        }
        try db.run("insert into record (app_id, data, delivered_date) values (1, ?, 780000000)", [.blob(try blob("Sam (#nfl-picks, ROAR)", "Bills -2.5"))])
        try db.run("insert into record (app_id, data, delivered_date) values (1, ?, 790000000)", [.blob(try blob("Sam (#nfl-picks, ROAR)", "Ravens +3"))])
        try db.run("insert into record (app_id, data, delivered_date) values (2, ?, 790000000)", [.blob(try blob("Mail", "hi"))])
        let (status, notes) = NotificationDB.read(root: root, bundleIds: [AppIds.discord])
        guard case .ok(_, let n) = status else { Issue.record("status \(status)"); return }
        #expect(n == 2)
        #expect(notes.map(\.body) == ["Bills -2.5", "Ravens +3"])
        #expect(notes.allSatisfy { $0.bundleId == "x" })
        let (_, since) = NotificationDB.read(root: root, bundleIds: [AppIds.discord], since: Date(timeIntervalSinceReferenceDate: 785_000_000))
        #expect(since.map(\.body) == ["Ravens +3"])
        #expect(since.first?.deliveredAt == Date(timeIntervalSinceReferenceDate: 790_000_000))
    }

    @Test func unreadableAndUnknownShapes() throws {
        let missing = FileManager.default.temporaryDirectory.appendingPathComponent("rc-missing-\(UUID().uuidString)")
        if case .notReadable = NotificationDB.read(root: missing, bundleIds: [AppIds.discord]).0 {} else { Issue.record("expected notReadable") }
        let root = FileManager.default.temporaryDirectory.appendingPathComponent("rc-other-\(UUID().uuidString)", isDirectory: true)
        try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
        if case .noDatabase = NotificationDB.read(root: root, bundleIds: [AppIds.discord]).0 {} else { Issue.record("expected noDatabase") }
        let db = try SQLiteDB(path: root.appendingPathComponent("db").path)
        try db.exec("create table something (x integer)")
        if case .unknownFormat = NotificationDB.read(root: root, bundleIds: [AppIds.discord]).0 {} else { Issue.record("expected unknownFormat") }
    }
}

@Suite("Accessibility trees")
struct AXTests {
    /// Banner shaped like macOS 14–26: a group with a stacking identifier and labelled texts.
    @Test func labelledBanner() throws {
        let tree = AXNode(role: "AXWindow", title: "Notification Center", children: [
            AXNode(role: "AXGroup", children: [AXNode(role: "AXScrollArea", children: [
                AXNode(role: "AXGroup", subrole: "AXNotificationCenterBanner", description: "Discord, Sam (#nfl-picks, ROAR), Bills -2.5", stackingIdentifier: "bundleIdentifier=com.hnc.Discord,threadIdentifier=123", children: [
                    AXNode(role: "AXImage"),
                    AXNode(role: "AXStaticText", identifier: "title", value: "Sam (#nfl-picks, ROAR)"),
                    AXNode(role: "AXStaticText", identifier: "body", value: "Bills -2.5"),
                    AXNode(role: "AXStaticText", value: "now"),
                ]),
            ])]),
        ])
        let notes = AXExtract.notifications(in: tree)
        #expect(notes.count == 1)
        let n = try #require(notes.first)
        #expect(n.bundleId == "com.hnc.Discord")
        #expect(n.title == "Sam (#nfl-picks, ROAR)")
        #expect(n.body == "Bills -2.5")
        #expect(n.appName == "Discord")
    }

    @Test func unlabelledTextsAndList() {
        // The open Notification Center list: a stack with two rows, unlabelled texts with the app name first.
        let row = { (t: String, b: String) in
            AXNode(role: "AXGroup", subrole: "AXNotificationCenterAlert", stackingIdentifier: "com.hnc.Discord", children: [
                AXNode(role: "AXStaticText", value: "Discord"),
                AXNode(role: "AXStaticText", value: t),
                AXNode(role: "AXStaticText", value: b),
                AXNode(role: "AXStaticText", value: "2m ago"),
            ])
        }
        let tree = AXNode(role: "AXWindow", children: [
            AXNode(role: "AXGroup", subrole: "AXNotificationCenterAlertStack", children: [row("Sam (#nfl-picks, ROAR)", "Bills -2.5"), row("Kim (#nfl-picks, ROAR)", "Over 44.5")]),
        ])
        let notes = AXExtract.notifications(in: tree)
        #expect(notes.map(\.title) == ["Sam (#nfl-picks, ROAR)", "Kim (#nfl-picks, ROAR)"])
        #expect(notes.map(\.body) == ["Bills -2.5", "Over 44.5"])
        #expect(notes.allSatisfy { $0.appName == "Discord" && $0.bundleId == "com.hnc.Discord" })
    }

    @Test func descriptionOnlyAndWidgetsIgnored() {
        let tree = AXNode(role: "AXApplication", children: [
            AXNode(role: "AXWindow", title: "Forecast", children: [AXNode(role: "AXGroup", subrole: "AXHostingView", children: [
                AXNode(role: "AXGroup", identifier: "widget-local:com.apple.weather", description: "Weather", children: [AXNode(role: "AXStaticText", value: "59°")]),
            ])]),
            AXNode(role: "AXWindow", children: [
                AXNode(role: "AXGroup", subrole: "AXNotificationCenterBanner", description: "Discord, Sam (#nfl-picks, ROAR), Bills -2.5, -110", stackingIdentifier: "com.hnc.Discord"),
            ]),
            AXNode(role: "AXMenuBar", children: [AXNode(role: "AXMenuBarItem", title: "Apple")]),
        ])
        let notes = AXExtract.notifications(in: tree)
        #expect(notes.count == 1)
        #expect(notes.first?.title == "Sam (#nfl-picks, ROAR)")
        #expect(notes.first?.body == "Bills -2.5, -110")
        #expect(notes.first?.raw["ax_from"] == "description")
    }

    /// The shape Notification Center showed on macOS 27.0.1 (26A434), copied from a real dump:
    /// no stacking identifier, description "Title, Body", texts labelled title / body.
    @Test func macOS27Alert() throws {
        let tree = AXNode(role: "AXWindow", subrole: "AXSystemDialog", title: "Notification Center", children: [
            AXNode(role: "AXGroup", subrole: "AXHostingView", children: [AXNode(role: "AXGroup", children: [
                AXNode(role: "AXScrollArea", children: [
                    AXNode(role: "AXGroup", subrole: "AXNotificationCenterAlert", identifier: "6961AC28-F101-4F43-94A1-4E276C9EC696",
                           description: "Sam (#🏈-nfl-picks, ROAR), Bills -2.5, Over 44", children: [
                        AXNode(role: "AXStaticText", identifier: "title", value: "Sam (#🏈-nfl-picks, ROAR)"),
                        AXNode(role: "AXStaticText", identifier: "body", value: "Bills -2.5, Over 44"),
                        AXNode(role: "AXMenuButton", title: "Options"),
                        AXNode(role: "AXButton", identifier: "xmark", description: "Close"),
                    ]),
                ]),
                AXNode(role: "AXGroup", identifier: "widgets-overlay-view"),
            ])]),
        ])
        let n = try #require(AXExtract.notifications(in: tree).first)
        #expect(n.title == "Sam (#🏈-nfl-picks, ROAR)")
        #expect(n.body == "Bills -2.5, Over 44")
        #expect(n.appName == nil)
        #expect(n.bundleId == nil)
        // Without texts, the description alone gives the same answer.
        var bare = tree.children[0].children[0].children[0].children[0]
        bare.children = []
        let d = try #require(AXExtract.notification(from: bare))
        #expect(d.title == "Sam (#🏈-nfl-picks, ROAR)")
        #expect(d.body == "Bills -2.5, Over 44")
        // Unknown app + Discord server-message title: accepted as Discord (inferred).
        let m = try #require(Pipeline.process(n, source: .accessibility, filter: ChannelFilter()))
        #expect(m.app == AppIds.discord)
        #expect(m.raw.contains("\"app_inferred\":\"title-shape\""))
    }

    @Test func stackingIdParsing() {
        #expect(AXExtract.bundleId(fromStacking: "bundleIdentifier=com.hnc.Discord,threadIdentifier=9") == "com.hnc.Discord")
        #expect(AXExtract.bundleId(fromStacking: "com.hnc.Discord") == "com.hnc.Discord")
        #expect(AXExtract.bundleId(fromStacking: "") == nil)
        #expect(AXExtract.isTimeLike("now") && AXExtract.isTimeLike("9:41 PM") && AXExtract.isTimeLike("2m ago") && !AXExtract.isTimeLike("Bills -2.5"))
    }
}

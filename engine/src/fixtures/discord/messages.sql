-- ROAR Capture messages.sqlite fixture: 3 pick messages in #🏈-nfl-picks, plus one in
-- another channel, one test notification and one older than the cutoff (all filtered out).
-- Fake people and picks — for engine tests and the discord-import dry run:
--   sqlite3 /tmp/roar-fixture.sqlite < src/fixtures/discord/messages.sql
--   pnpm discord-import --db /tmp/roar-fixture.sqlite --dry-run
-- The schema is MessageStore.schema in mac/RoarCapture/Sources/RoarCaptureCore/MessageStore.swift.
create table if not exists messages (
  id integer primary key autoincrement,
  captured_at text not null,
  delivered_at text,
  source text not null check (source in ('A', 'B')),
  app text not null,
  server text,
  channel text,
  author text,
  title text not null,
  body text not null,
  raw text not null default '{}',
  hash text not null unique,
  exported_at text,
  synced_at text
);
insert into messages (captured_at, delivered_at, source, app, server, channel, author, title, body, raw, hash) values ('2026-10-09T23:10:04.120Z', null, 'A', 'com.hnc.Discord', 'ROAR Fixture', '🏈-nfl-picks', 'FixtureSam', 'FixtureSam (#🏈-nfl-picks, ROAR Fixture)', 'Bears +3.5 at Packers (-110) 2u. Divisional dog and the Packers secondary is banged up.
Bet link: https://tail.link/fixture-1', '{"title":"FixtureSam (#🏈-nfl-picks, ROAR Fixture)","body":"Bears +3.5 at Packers (-110) 2u. Divisional dog and the Packers secondary is banged up.\nBet link: https://tail.link/fixture-1","subtitle":"","bundle_id":"com.hnc.Discord","parse_format":"author-channel-server","fixture":"true"}', 'c26d908c134962d3c486433e97ad03b2df93546bab9e88989e283f08fe15e400');
insert into messages (captured_at, delivered_at, source, app, server, channel, author, title, body, raw, hash) values ('2026-10-09T23:22:41.508Z', null, 'A', 'com.hnc.Discord', 'ROAR Fixture', '🏈-nfl-picks', 'FixtureLou', 'FixtureLou (#🏈-nfl-picks, ROAR Fixture)', 'Texans/Titans UNDER 41.5 (-108) 1.5u
Bet link: https://tail.link/fixture-2', '{"title":"FixtureLou (#🏈-nfl-picks, ROAR Fixture)","body":"Texans/Titans UNDER 41.5 (-108) 1.5u\nBet link: https://tail.link/fixture-2","subtitle":"","bundle_id":"com.hnc.Discord","parse_format":"author-channel-server","fixture":"true"}', 'ca2a265c48b46fb2f633b662de738d52b3245ed2b4a51804d8510991ae9bf754');
insert into messages (captured_at, delivered_at, source, app, server, channel, author, title, body, raw, hash) values ('2026-10-09T23:40:15.002Z', null, 'A', 'com.hnc.Discord', 'ROAR Fixture', '🏈-nfl-picks', 'FixtureSam', 'FixtureSam (#🏈-nfl-picks, ROAR Fixture)', 'SNF: Ravens -2.5 at Falcons (-115) 1u
Bet link: https://tail.link/fixture-3', '{"title":"FixtureSam (#🏈-nfl-picks, ROAR Fixture)","body":"SNF: Ravens -2.5 at Falcons (-115) 1u\nBet link: https://tail.link/fixture-3","subtitle":"","bundle_id":"com.hnc.Discord","parse_format":"author-channel-server","fixture":"true"}', '13a2c1e7a43689c979bbf5449fc28e145df18b9f0e4b9f5665b8a5da48b50da6');
insert into messages (captured_at, delivered_at, source, app, server, channel, author, title, body, raw, hash) values ('2026-10-09T23:41:00.000Z', null, 'A', 'com.hnc.Discord', 'ROAR Fixture', 'general', 'FixtureSam', 'FixtureSam (#general, ROAR Fixture)', 'gm everyone', '{"title":"FixtureSam (#general, ROAR Fixture)","body":"gm everyone","subtitle":"","bundle_id":"com.hnc.Discord","parse_format":"author-channel-server","fixture":"true"}', 'bc4f882ad34b57effd1db16e5f3ddac6f94fe2efe948eb118c89c54a4e40eabe');
insert into messages (captured_at, delivered_at, source, app, server, channel, author, title, body, raw, hash) values ('2026-10-09T23:42:00.000Z', null, 'A', 'app.roarbet.capture', 'ROAR Test', 'nfl-picks', 'TestCapper', 'TestCapper (#nfl-picks, ROAR Test)', 'Cowboys -3 (-110) 2u. Bet link: https://tail.link/test · 0000', '{"title":"TestCapper (#nfl-picks, ROAR Test)","body":"Cowboys -3 (-110) 2u. Bet link: https://tail.link/test · 0000","subtitle":"","bundle_id":"","parse_format":"author-channel-server","fixture":"true","test":"true"}', '6afcc7fd48437d1bd886a4ba8a612dc05e4c319c83484d0b5e7217948bdeca77');
insert into messages (captured_at, delivered_at, source, app, server, channel, author, title, body, raw, hash) values ('2026-09-20T17:00:00.000Z', null, 'A', 'com.hnc.Discord', 'ROAR Fixture', '🏈-nfl-picks', 'FixtureSam', 'FixtureSam (#🏈-nfl-picks, ROAR Fixture)', 'Old: Jets +7 (-110) 1u', '{"title":"FixtureSam (#🏈-nfl-picks, ROAR Fixture)","body":"Old: Jets +7 (-110) 1u","subtitle":"","bundle_id":"com.hnc.Discord","parse_format":"author-channel-server","fixture":"true"}', '1086a6807f0038145497a233a3c628c609d8bd4af583f0d41c87efb8bcf78b23');

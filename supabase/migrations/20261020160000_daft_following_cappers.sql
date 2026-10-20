-- 17 cappers found through who @daft_previews follows (owner's request, Oct 20): accounts
-- whose own posts (not replies or retweets) carried picks in the week before. Bios are from their
-- X profiles; taglines are ours. Their X posts are read by the Mac engine (X_ACCOUNTS).
insert into public.handicappers (slug, name, handle, tagline, bio, hue, verified) values
  ('potdjay', 'POTD Jay', 'POTDJay', 'Daily model cards · NFL, NBA, NHL, MLB', '🚀 Multi-factor models: NFL • NHL • NBA • MLB Free daily boards — anytime TDs, goals, HRs + props Sharp lines, public picks. Beat the Model → free month ⬇️', '#2563EB', false),
  ('gambler77goated', 'Goated Gambler77', 'Gambler77Goated', 'NBA & NFL props · bets tracked live', 'All things sports betting & fantasy Sports. Join the Goated Premium Below 😈🐐 For Transparency bet excel live tracked below 👇', '#7C3AED', false),
  ('hedginghenry', 'Henry Ettinger', 'hedging_henry', 'Daily picks explained · NBA +212u since ’21', 'Daily sports gambling picks explained. NBA ''21-''25: (+212.6u), NFL ''22-''25: (+25.1u), CFB ''22-''25: (+3.5u), MLB ''22''-''25 (+85.4u) @hedginghenry on TikTok/IG', '#0F766E', false),
  ('uzibets', 'Uzi', 'uzi_bets', 'NBA & WNBA props', 'Sportsbook & DFS Donor, also Wizards doomer | NBA ‘25-‘26 : +155.3u | WNBA ‘25 : +12.1u | Join the Parlay Ole Bets Discord for every single one of my plays! ⬇️', '#B45309', false),
  ('772bets', '772 Bets', '772_Bets', 'NBA, CFB & NFL props', 'NBA ‘25-26: 186-99 (+42.12u) | CFB ‘26: 75-37 (+22.36u) | NFL ‘26: 7-7 (-1.61u) |@betvisors | BET DIFFERENT 🌴', '#0891B2', false),
  ('justabetoutside', 'Just A Bet Outside', 'JustABetOutside', 'NFL, MLB & NBA props · YouTube', 'Youtube Channel. Talking all things NFL, MLB, & NBA Betting! 💰 Partnered with @PropsMadness and @PrizePicks', '#4F46E5', false),
  ('propitlikeit', 'Prop It Like It’s Hot', 'propitlikeit', 'NBA, CBB, MLB, WNBA & tennis', 'Crushing NBA/CBB/MLB/WNBA/LoL/Tennis daily | VIP: Exclusive picks, live breakdowns, and MORE! | Join 2000+ winners in VIP 👇', '#DC2626', false),
  ('blaisebets', 'BlaiseBets', 'BlaiseBets', 'Free picks with detailed analysis', '🏀🏈⚾️ Follow for free picks and detailed analysis • Teaching you how to improve at sports betting • For educational/entertainment purposes', '#1D4ED8', false),
  ('gauntletgurus', 'Gauntlet Gurus', 'GauntletGurus', 'Free picks · NFL & NBA props', 'The name’s Chug 🔥 📈 Sports Betting • Sports Cards 💎 Card Investing • Pack Rips 🤝 Free Picks | DM for Collabs NBA: 401-264 (+118.51u) | 21+ Bet Responsibly', '#EA580C', false),
  ('zl0ckz21', 'ZR21', 'Zl0ckz21_', 'NFL, CFB & (W)NBA props', 'NFL, CFB, & (W)NBA Specialist 🪄 | Underdog/PrizePicks/Book Bets🎰 | Access to all of my plays here with a 7 day FREE trial ➡️ 💰', '#9333EA', false),
  ('bighatprops', 'BigHatProps', 'bighatprops', 'Data-driven NBA & NFL props', 'Building CourtAI NBA/NFL Data-Driven Analysis NBA ''25-26 (193-96) +85.6U | NFL ''26-27 (13-12)', '#15803D', false),
  ('underdogsa1', 'Underdog Sports Analytics', 'UnderdogSA1', 'Free expert picks', 'Free expert sports betting picks - Click the link for more picks & a discord!', '#0369A1', false),
  ('eliteempirepick', 'Empire Elite Picks', 'eliteempirepick', 'NFL unit plays', 'Built to Become the Pinnacle of Sports Betting', '#A16207', false),
  ('a1fantasy23', 'A1 Fantasy Sports', 'a1fantasy23', 'NFL, NBA, CFB & MLB props', 'Data Analysis, NFL/NBA/CFB/MLB Props & Fantasy Football, 60K on TikTok. Isaiah Collier & Chris Olave enthusiast. VIP discord ⬇️ 🇮🇳', '#BE185D', false),
  ('betshewins', 'Bet She Wins', 'BetSheWins', 'Women’s sports betting · WNBA', 'Women’s sports betting podcast and community! | Hosts/cappers @cwetzel31 and @dblfluidity| @PropsMadness affiliate |⬇️DubClub link ⬇️', '#DB2777', false),
  ('fadingcaruso', 'Fading Caruso', 'FadingCaruso', 'NFL cards and recaps', '2026 NFL Record | Fading 54-56 Units: +2.5 | Caruso 55-55 Units: -9.5 | Helping you Win at Sports Betting Every Single Day By Fading Alex Caruso', '#475569', false),
  ('natealgopicks', 'Nate’s Algo Picks', 'NateAlgoPicks', 'Algorithm picks · NBA & NFL', 'Data engineer using algorithms to win sports bets | +177u 2025', '#0D9488', false)
on conflict (slug) do nothing;

insert into public.handicapper_sources (handicapper_id, kind, label, url, external_id)
select h.id, 'x', s.label, s.url, s.external_id
from public.handicappers h
join (values
  ('potdjay', '@POTDJay', 'https://x.com/POTDJay', '2049921941109460992'),
  ('gambler77goated', '@Gambler77Goated', 'https://x.com/Gambler77Goated', '1251364850934124550'),
  ('hedginghenry', '@hedging_henry', 'https://x.com/hedging_henry', '3024175041'),
  ('uzibets', '@uzi_bets', 'https://x.com/uzi_bets', '1706415417269383168'),
  ('772bets', '@772_Bets', 'https://x.com/772_Bets', '1654948611510226946'),
  ('justabetoutside', '@JustABetOutside', 'https://x.com/JustABetOutside', '1557262709510377472'),
  ('propitlikeit', '@propitlikeit', 'https://x.com/propitlikeit', '1779983145971916800'),
  ('blaisebets', '@BlaiseBets', 'https://x.com/BlaiseBets', '1105177136179101697'),
  ('gauntletgurus', '@GauntletGurus', 'https://x.com/GauntletGurus', '1529716258949562368'),
  ('zl0ckz21', '@Zl0ckz21_', 'https://x.com/Zl0ckz21_', '1767198955354697728'),
  ('bighatprops', '@bighatprops', 'https://x.com/bighatprops', '1599172851852103680'),
  ('underdogsa1', '@UnderdogSA1', 'https://x.com/UnderdogSA1', '1598805955206160386'),
  ('eliteempirepick', '@eliteempirepick', 'https://x.com/eliteempirepick', '2026671164551315456'),
  ('a1fantasy23', '@a1fantasy23', 'https://x.com/a1fantasy23', '1420546218443350021'),
  ('betshewins', '@BetSheWins', 'https://x.com/BetSheWins', '1787952613247369218'),
  ('fadingcaruso', '@FadingCaruso', 'https://x.com/FadingCaruso', '1926382499841671168'),
  ('natealgopicks', '@NateAlgoPicks', 'https://x.com/NateAlgoPicks', '1721211317195829248')
) as s(slug, label, url, external_id) on s.slug = h.slug
where not exists (select 1 from public.handicapper_sources x where x.handicapper_id = h.id and x.kind = 'x');

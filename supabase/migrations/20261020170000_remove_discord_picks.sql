-- The owner dropped Discord as a source (Oct 20): Cody Brown's picks come from X only. Remove the
-- one Discord post that was imported (6 picks) and the captured message behind it. Legs, reasons,
-- line snapshots, takes and notifications go with the ideas (on delete cascade); replies with the
-- moment. Their review_log rows have no foreign key, so they are removed explicitly.
delete from public.review_log where idea_id in (
  select b.id from public.bet_ideas b join public.moments m on m.id = b.moment_id where m.source_kind = 'discord');
delete from public.captured_messages where moment_id in (select id from public.moments where source_kind = 'discord');
delete from public.bet_ideas where moment_id in (select id from public.moments where source_kind = 'discord');
delete from public.moments where source_kind = 'discord';

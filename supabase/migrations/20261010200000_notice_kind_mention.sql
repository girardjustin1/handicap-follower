-- @mention alerts, part 1: the new notice kind.
--
-- On its own because a new enum value can't be used in the transaction that adds it; the
-- trigger that writes 'mention' rows is in the next migration (20261010201000_mention_alerts).

alter type public.notice_kind add value if not exists 'mention';

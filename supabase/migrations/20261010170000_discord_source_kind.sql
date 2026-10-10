-- Discord picks captured on the owner's Mac (ROAR Capture → engine/src/discord-import.ts).
-- A new enum value can't be used in the transaction that adds it, so it gets its own migration;
-- 20261010171000_captured_messages.sql uses it.
alter type public.source_kind add value if not exists 'discord';

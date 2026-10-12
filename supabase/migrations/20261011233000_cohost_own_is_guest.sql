-- A co-host's call extracted as "own" but credited to another capper we follow (Andy Molitor's
-- 13 picks on Drew Dinsick's Deep Dive) is that capper's pick: make it a guest pick so it counts
-- on their record only, never the host's. load-core now does this at load time.
update public.bet_ideas set attribution = 'guest'
where attribution = 'own' and guest_handicapper_id is not null and guest_handicapper_id <> handicapper_id;

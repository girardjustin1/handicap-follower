-- Danny on Hold The Phone is "Glue Guy" (@GlueGuy_Sports on X, found by the owner 2026-10-23).
-- His X is linked by handle only: it has no picks to read, so it isn't a source.
update public.handicappers
set handle = 'GlueGuy_Sports',
    tagline = 'Co-host of Hold The Phone · the Glue Guy',
    bio = 'Danny, "Glue Guy", a Hold The Phone co-host from Venice, California: his picks from the show.'
where slug = 'htpdanny';

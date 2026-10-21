-- review_reports: the engine's weekly review report (engine/src/review-report.ts --save), shown
-- to admins at the top of the Review queue (web/src/components/reviewReport.tsx). One row per
-- week, written with the service role; admins read it, nobody else.
create table public.review_reports (
  week_start date primary key,
  report jsonb not null,
  created_at timestamptz not null default now()
);
comment on table public.review_reports is 'Weekly review report (counts of the owner''s own review decisions), written by pnpm review-report --save. Admin-only read.';

alter table public.review_reports enable row level security;
create policy "admins read" on public.review_reports for select to authenticated using ((select public.is_admin()));
grant select on public.review_reports to authenticated;
grant select, insert, update on public.review_reports to service_role;

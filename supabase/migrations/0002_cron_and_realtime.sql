-- CLIMB scheduled jobs (pg_cron) and Supabase Realtime publication setup.
-- If enabling pg_cron fails on hosted Supabase, enable it first in:
-- Dashboard -> Integrations -> Cron (pg_cron), then re-run this migration.

create extension if not exists pg_cron with schema pg_catalog;

-- Schedule climb-jobs every 15 minutes so timezone-specific noon deadlines
-- and reminders are processed promptly.
do $$
begin
  if exists (select 1 from cron.job where jobname = 'climb-jobs') then
    perform cron.unschedule('climb-jobs');
  end if;
end;
$$;

select cron.schedule(
  'climb-jobs',
  '*/15 * * * *',
  $$select public.run_climb_jobs();$$
);

-- Expose group_pings over Supabase Realtime (contains only group_id, ping_date, event_type).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1
       from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'group_pings'
     ) then
    alter publication supabase_realtime add table public.group_pings;
  end if;
end;
$$;


-- ===========================================================================
-- CLIMB — Complete Schema from Scratch (for Hosted Supabase SQL Editor)
-- Combines 0001_init.sql + 0002_cron_and_realtime.sql + PostgREST reload
-- ===========================================================================

-- CLIMB initial schema, RLS policies, scoring/streak engine, and RPCs.
-- Compatible with hosted Supabase PostgreSQL and PGlite tests.

-- ---------------------------------------------------------------------------
-- Helper functions
-- ---------------------------------------------------------------------------

create or replace function public.is_valid_time_zone(p_tz text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select p_tz is not null
    and exists (
      select 1
      from pg_timezone_names
      where name = p_tz
    );
$$;

create or replace function public.local_today(p_tz text, p_now timestamptz default now())
returns date
language sql
stable
as $$
  select (p_now at time zone p_tz)::date;
$$;

create or replace function public.score_deadline(p_plan_date date, p_tz text)
returns timestamptz
language sql
stable
as $$
  select ((p_plan_date + 1)::timestamp + interval '12 hours') at time zone p_tz;
$$;

create or replace function public.auth_user_email(p_uid uuid)
returns text
language sql
stable
security definer
set search_path = auth, pg_catalog
as $$
  select email::text from auth.users where id = p_uid;
$$;

revoke all on function public.auth_user_email(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 80),
  time_zone text not null default 'UTC',
  coin_balance integer not null default 0 check (coin_balance >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.daily_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  plan_date date not null,
  status text not null default 'draft' check (status in ('draft', 'finalized')),
  score_status text not null default 'pending' check (score_status in ('pending', 'draft', 'submitted', 'missed')),
  total_assigned integer not null default 0 check (total_assigned between 0 and 100),
  total_earned integer check (total_earned is null or total_earned between 0 and 100),
  finalized_at timestamptz,
  scoring_started_at timestamptz,
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, plan_date)
);

create index idx_daily_plans_user_date on public.daily_plans (user_id, plan_date desc);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.daily_plans(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  position integer not null default 0,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  assigned_marks integer not null check (assigned_marks between 1 and 100),
  earned_marks integer check (earned_marks is null or (earned_marks >= 0 and earned_marks <= assigned_marks)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_tasks_plan_position on public.tasks (plan_id, position);

create table public.coin_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  plan_date date not null,
  tx_type text not null check (tx_type in ('reward', 'correction', 'deduction')),
  ref_kind text not null default 'reward' check (ref_kind in ('reward', 'deduction')),
  amount integer not null,
  note text,
  dedupe_key text unique,
  created_at timestamptz not null default now()
);

create index idx_coin_tx_user_date on public.coin_transactions (user_id, plan_date desc, created_at desc);

create table public.streaks (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  tracking_start_date date,
  current_streak integer not null default 0 check (current_streak >= 0),
  longest_streak integer not null default 0 check (longest_streak >= 0),
  last_evaluated_date date,
  updated_at timestamptz not null default now()
);

create table public.daily_outcomes (
  user_id uuid not null references public.profiles(id) on delete cascade,
  outcome_date date not null,
  outcome text not null check (outcome in ('qualified', 'broken', 'missed', 'pending')),
  score integer check (score is null or score between 0 and 100),
  reward_coins integer not null default 0 check (reward_coins between 0 and 100),
  deducted_coins integer not null default 0 check (deducted_coins between 0 and 70),
  streak_before integer not null default 0 check (streak_before >= 0),
  streak_after integer not null default 0 check (streak_after >= 0),
  evaluated_at timestamptz not null default now(),
  primary key (user_id, outcome_date)
);

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  time_zone text not null default 'UTC',
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.group_members (
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

create index idx_group_members_user on public.group_members (user_id);

create table public.group_invites (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  invited_email text not null,
  invited_by uuid references public.profiles(id) on delete set null,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  responded_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index idx_group_invites_pending_unique
  on public.group_invites (group_id, lower(invited_email))
  where status = 'pending';

create table public.group_pings (
  id bigserial primary key,
  group_id uuid not null references public.groups(id) on delete cascade,
  ping_date date not null,
  event_type text not null default 'score_updated',
  created_at timestamptz not null default now()
);

create index idx_group_pings_group_date on public.group_pings (group_id, ping_date);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  notif_type text not null check (notif_type in (
    'plan_tomorrow',
    'score_today',
    'score_yesterday',
    'group_invite',
    'group_member_joined'
  )),
  ref_date date,
  group_id uuid references public.groups(id) on delete cascade,
  invite_id uuid references public.group_invites(id) on delete cascade,
  title text not null,
  body text not null,
  href text not null,
  read_at timestamptz,
  resolved_at timestamptz,
  dedupe_key text unique,
  created_at timestamptz not null default now()
);

create index idx_notifications_user_created on public.notifications (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Membership helper (security definer avoids recursive RLS)
-- ---------------------------------------------------------------------------

create or replace function public.is_group_member(p_group_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.group_members gm
    where gm.group_id = p_group_id
      and gm.user_id = p_user_id
  );
$$;

-- ---------------------------------------------------------------------------
-- Auth signup trigger -> creates profiles + streaks rows
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
  v_tz text;
begin
  v_name := coalesce(
    nullif(btrim(new.raw_user_meta_data->>'display_name'), ''),
    nullif(btrim(new.raw_user_meta_data->>'full_name'), ''),
    nullif(btrim(new.raw_user_meta_data->>'name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'Climber'
  );
  v_name := left(v_name, 80);

  v_tz := nullif(btrim(coalesce(new.raw_user_meta_data->>'time_zone', '')), '');
  if not public.is_valid_time_zone(v_tz) then
    v_tz := 'UTC';
  end if;

  insert into public.profiles (id, display_name, time_zone)
  values (new.id, v_name, v_tz)
  on conflict (id) do nothing;

  insert into public.streaks (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.daily_plans enable row level security;
alter table public.tasks enable row level security;
alter table public.coin_transactions enable row level security;
alter table public.streaks enable row level security;
alter table public.daily_outcomes enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.group_invites enable row level security;
alter table public.group_pings enable row level security;
alter table public.notifications enable row level security;

-- Self-owned reads only (writes go through validated security-definer RPCs)
create policy profiles_select_self on public.profiles
  for select using (id = auth.uid());

create policy daily_plans_select_self on public.daily_plans
  for select using (user_id = auth.uid());

create policy tasks_select_self on public.tasks
  for select using (user_id = auth.uid());

create policy coin_transactions_select_self on public.coin_transactions
  for select using (user_id = auth.uid());

create policy streaks_select_self on public.streaks
  for select using (user_id = auth.uid());

create policy daily_outcomes_select_self on public.daily_outcomes
  for select using (user_id = auth.uid());

create policy notifications_select_self on public.notifications
  for select using (user_id = auth.uid());

-- Group tables: visible only to members of the group
create policy groups_select_member on public.groups
  for select using (public.is_group_member(id, auth.uid()));

create policy group_members_select_member on public.group_members
  for select using (public.is_group_member(group_id, auth.uid()));

create policy group_invites_select_member on public.group_invites
  for select using (public.is_group_member(group_id, auth.uid()));

create policy group_pings_select_member on public.group_pings
  for select using (public.is_group_member(group_id, auth.uid()));

-- ---------------------------------------------------------------------------
-- Core simulation & reconciliation engine
-- ---------------------------------------------------------------------------

create or replace function public.recompute_user_state(
  p_user_id uuid,
  p_now timestamptz default now()
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tz text;
  v_today date;
  v_start_date date;
  v_date date;
  v_plan public.daily_plans%rowtype;
  v_has_plan boolean;
  v_deadline timestamptz;
  v_running_balance integer := 0;
  v_cur_streak integer := 0;
  v_max_streak integer := 0;
  v_streak_before integer;
  v_reward integer;
  v_deducted integer;
  v_outcome text;
  v_score integer;
  v_has_reward_row boolean;
  v_existing_reward_net integer;
  v_has_ded_row boolean;
  v_existing_ded_net integer;
begin
  select time_zone into v_tz
  from public.profiles
  where id = p_user_id;

  if v_tz is null then
    return;
  end if;

  v_today := public.local_today(v_tz, p_now);

  select min(plan_date) into v_start_date
  from public.daily_plans
  where user_id = p_user_id
    and status = 'finalized';

  insert into public.streaks (user_id, tracking_start_date, current_streak, longest_streak, last_evaluated_date, updated_at)
  values (p_user_id, v_start_date, 0, 0, null, p_now)
  on conflict (user_id) do nothing;

  if v_start_date is null or v_start_date > v_today then
    update public.streaks
    set tracking_start_date = v_start_date,
        current_streak = 0,
        longest_streak = 0,
        last_evaluated_date = null,
        updated_at = p_now
    where user_id = p_user_id;

    update public.profiles
    set coin_balance = 0,
        updated_at = p_now
    where id = p_user_id;

    return;
  end if;

  for v_date in select gs::date from generate_series(v_start_date, v_today, interval '1 day') as gs loop
    select * into v_plan
    from public.daily_plans
    where user_id = p_user_id
      and plan_date = v_date;
    v_has_plan := found;

    v_deadline := public.score_deadline(v_date, v_tz);
    v_streak_before := v_cur_streak;
    v_reward := 0;
    v_deducted := 0;
    v_score := null;

    if v_has_plan and v_plan.status = 'finalized' and v_plan.score_status = 'submitted' then
      v_score := least(100, greatest(0, coalesce(v_plan.total_earned, 0)));
      v_reward := v_score;
      -- Always apply earned coins before any streak break deduction.
      v_running_balance := v_running_balance + v_reward;

      if v_score >= 21 then
        v_cur_streak := v_cur_streak + 1;
        v_max_streak := greatest(v_max_streak, v_cur_streak);
        v_outcome := 'qualified';
      else
        if v_cur_streak > 0 then
          v_deducted := least(70, v_running_balance);
          v_running_balance := v_running_balance - v_deducted;
          v_cur_streak := 0;
        end if;
        v_outcome := 'broken';
      end if;
    else
      if p_now >= v_deadline then
        if v_cur_streak > 0 then
          v_deducted := least(70, v_running_balance);
          v_running_balance := v_running_balance - v_deducted;
          v_cur_streak := 0;
        end if;
        v_outcome := 'missed';

        if v_has_plan and v_plan.status = 'finalized' and v_plan.score_status in ('pending', 'draft') then
          update public.daily_plans
          set score_status = 'missed',
              updated_at = p_now
          where id = v_plan.id;
        end if;
      else
        v_outcome := 'pending';
      end if;
    end if;

    -- Reconcile reward transactions idempotently without losing audit trail.
    select
      exists (select 1 from public.coin_transactions where user_id = p_user_id and plan_date = v_date and tx_type = 'reward'),
      coalesce(sum(amount), 0)
    into v_has_reward_row, v_existing_reward_net
    from public.coin_transactions
    where user_id = p_user_id
      and plan_date = v_date
      and ref_kind = 'reward';

    if not v_has_reward_row and v_reward > 0 then
      insert into public.coin_transactions (user_id, plan_date, tx_type, ref_kind, amount, note, dedupe_key, created_at)
      values (
        p_user_id,
        v_date,
        'reward',
        'reward',
        v_reward,
        format('Daily score reward (%s/100)', v_reward),
        format('reward:%s:%s', p_user_id, v_date),
        p_now
      )
      on conflict (dedupe_key) do nothing;
    elsif v_existing_reward_net <> v_reward then
      insert into public.coin_transactions (user_id, plan_date, tx_type, ref_kind, amount, note, created_at)
      values (
        p_user_id,
        v_date,
        'correction',
        'reward',
        v_reward - v_existing_reward_net,
        format('Score reward adjusted from %s to %s', v_existing_reward_net, v_reward),
        p_now
      );
    end if;

    -- Reconcile streak break deduction transactions idempotently.
    select
      exists (select 1 from public.coin_transactions where user_id = p_user_id and plan_date = v_date and tx_type = 'deduction'),
      coalesce(sum(amount), 0)
    into v_has_ded_row, v_existing_ded_net
    from public.coin_transactions
    where user_id = p_user_id
      and plan_date = v_date
      and ref_kind = 'deduction';

    if not v_has_ded_row and v_deducted > 0 then
      insert into public.coin_transactions (user_id, plan_date, tx_type, ref_kind, amount, note, dedupe_key, created_at)
      values (
        p_user_id,
        v_date,
        'deduction',
        'deduction',
        -v_deducted,
        case
          when v_outcome = 'missed' then format('Streak broken (missed submission): -%s coins', v_deducted)
          else format('Streak broken (score below 21): -%s coins', v_deducted)
        end,
        format('deduction:%s:%s', p_user_id, v_date),
        p_now
      )
      on conflict (dedupe_key) do nothing;
    elsif v_existing_ded_net <> (-v_deducted) then
      insert into public.coin_transactions (user_id, plan_date, tx_type, ref_kind, amount, note, created_at)
      values (
        p_user_id,
        v_date,
        'correction',
        'deduction',
        (-v_deducted) - v_existing_ded_net,
        format('Streak deduction adjusted from %s to %s', -v_existing_ded_net, v_deducted),
        p_now
      );
    end if;

    insert into public.daily_outcomes (
      user_id, outcome_date, outcome, score, reward_coins, deducted_coins, streak_before, streak_after, evaluated_at
    )
    values (
      p_user_id, v_date, v_outcome, v_score, v_reward, v_deducted, v_streak_before, v_cur_streak, p_now
    )
    on conflict (user_id, outcome_date) do update
      set outcome = excluded.outcome,
          score = excluded.score,
          reward_coins = excluded.reward_coins,
          deducted_coins = excluded.deducted_coins,
          streak_before = excluded.streak_before,
          streak_after = excluded.streak_after,
          evaluated_at = excluded.evaluated_at;
  end loop;

  update public.streaks
  set tracking_start_date = v_start_date,
      current_streak = v_cur_streak,
      longest_streak = v_max_streak,
      last_evaluated_date = v_today,
      updated_at = p_now
  where user_id = p_user_id;

  update public.profiles
  set coin_balance = v_running_balance,
      updated_at = p_now
  where id = p_user_id;
end;
$$;

revoke all on function public.recompute_user_state(uuid, timestamptz) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Reminder sync helper
-- ---------------------------------------------------------------------------

create or replace function public.sync_user(
  p_user_id uuid,
  p_now timestamptz default now()
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tz text;
  v_today date;
  v_tomorrow date;
  v_yesterday date;
  v_tomorrow_finalized boolean;
  v_today_plan public.daily_plans%rowtype;
  v_has_today boolean;
  v_yest_plan public.daily_plans%rowtype;
  v_has_yest boolean;
begin
  select time_zone into v_tz
  from public.profiles
  where id = p_user_id;

  if v_tz is null then
    return;
  end if;

  -- Evaluate overdue days, deductions, and streaks first.
  perform public.recompute_user_state(p_user_id, p_now);

  v_today := public.local_today(v_tz, p_now);
  v_tomorrow := v_today + 1;
  v_yesterday := v_today - 1;

  -- 1. Plan tomorrow reminder
  select exists (
    select 1 from public.daily_plans
    where user_id = p_user_id
      and plan_date = v_tomorrow
      and status = 'finalized'
  ) into v_tomorrow_finalized;

  if not v_tomorrow_finalized then
    insert into public.notifications (user_id, notif_type, ref_date, title, body, href, dedupe_key, created_at)
    values (
      p_user_id,
      'plan_tomorrow',
      v_tomorrow,
      'Plan tomorrow',
      format('Finalize your 100-mark plan for %s before midnight.', v_tomorrow),
      format('/planner?date=%s', v_tomorrow),
      format('plan_tomorrow:%s:%s', p_user_id, v_tomorrow),
      p_now
    )
    on conflict (dedupe_key) do nothing;
  else
    update public.notifications
    set resolved_at = coalesce(resolved_at, p_now)
    where user_id = p_user_id
      and notif_type = 'plan_tomorrow'
      and ref_date = v_tomorrow
      and resolved_at is null;
  end if;

  -- 2. Score today reminder
  select * into v_today_plan
  from public.daily_plans
  where user_id = p_user_id
    and plan_date = v_today;
  v_has_today := found;

  if v_has_today and v_today_plan.status = 'finalized' and v_today_plan.score_status in ('pending', 'draft') then
    insert into public.notifications (user_id, notif_type, ref_date, title, body, href, dedupe_key, created_at)
    values (
      p_user_id,
      'score_today',
      v_today,
      'Submit today''s score',
      format('Enter earned marks for %s to earn coins and protect your streak.', v_today),
      format('/score?date=%s', v_today),
      format('score_today:%s:%s', p_user_id, v_today),
      p_now
    )
    on conflict (dedupe_key) do nothing;
  elsif v_has_today and v_today_plan.score_status = 'submitted' then
    update public.notifications
    set resolved_at = coalesce(resolved_at, p_now)
    where user_id = p_user_id
      and notif_type = 'score_today'
      and ref_date = v_today
      and resolved_at is null;
  end if;

  -- 3. Yesterday pending score reminder (before noon deadline)
  select * into v_yest_plan
  from public.daily_plans
  where user_id = p_user_id
    and plan_date = v_yesterday;
  v_has_yest := found;

  if v_has_yest
     and v_yest_plan.status = 'finalized'
     and v_yest_plan.score_status in ('pending', 'draft')
     and p_now < public.score_deadline(v_yesterday, v_tz) then
    insert into public.notifications (user_id, notif_type, ref_date, title, body, href, dedupe_key, created_at)
    values (
      p_user_id,
      'score_yesterday',
      v_yesterday,
      'Yesterday''s score closes at noon',
      format('Submit marks for %s before 12:00 PM in your time zone.', v_yesterday),
      format('/score?date=%s', v_yesterday),
      format('score_yesterday:%s:%s', p_user_id, v_yesterday),
      p_now
    )
    on conflict (dedupe_key) do nothing;
  else
    update public.notifications
    set resolved_at = coalesce(resolved_at, p_now)
    where user_id = p_user_id
      and notif_type = 'score_yesterday'
      and ref_date = v_yesterday
      and resolved_at is null;
  end if;
end;
$$;

revoke all on function public.sync_user(uuid, timestamptz) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Public RPCs
-- ---------------------------------------------------------------------------

create or replace function public.sync_me(p_now timestamptz default now())
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles%rowtype;
  v_streak public.streaks%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  perform public.sync_user(v_uid, p_now);

  select * into v_profile from public.profiles where id = v_uid;
  select * into v_streak from public.streaks where user_id = v_uid;

  return jsonb_build_object(
    'today', public.local_today(v_profile.time_zone, p_now),
    'time_zone', v_profile.time_zone,
    'coin_balance', v_profile.coin_balance,
    'current_streak', coalesce(v_streak.current_streak, 0),
    'longest_streak', coalesce(v_streak.longest_streak, 0)
  );
end;
$$;

create or replace function public.run_climb_jobs(p_now timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid;
  v_count integer := 0;
begin
  for v_uid in select id from public.profiles loop
    perform public.sync_user(v_uid, p_now);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

revoke all on function public.run_climb_jobs(timestamptz) from public, anon, authenticated;

create or replace function public.update_profile(
  p_display_name text,
  p_time_zone text
)
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_name text := btrim(coalesce(p_display_name, ''));
  v_tz text := btrim(coalesce(p_time_zone, ''));
  v_row public.profiles%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if char_length(v_name) < 1 or char_length(v_name) > 80 then
    raise exception 'Display name must be between 1 and 80 characters';
  end if;

  if not public.is_valid_time_zone(v_tz) then
    raise exception 'Invalid IANA time zone: %', v_tz;
  end if;

  update public.profiles
  set display_name = v_name,
      time_zone = v_tz,
      updated_at = now()
  where id = v_uid
  returning * into v_row;

  return v_row;
end;
$$;

create or replace function public.delete_account()
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  delete from auth.users where id = v_uid;
end;
$$;

create or replace function public.save_plan(
  p_plan_date date,
  p_tasks jsonb,
  p_finalize boolean default false,
  p_now timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_tz text;
  v_today date;
  v_existing public.daily_plans%rowtype;
  v_has_existing boolean;
  v_plan_id uuid;
  v_item jsonb;
  v_title text;
  v_marks_text text;
  v_marks integer;
  v_total integer := 0;
  v_pos integer := 0;
  v_tasks_out jsonb;
  v_gid uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select time_zone into v_tz from public.profiles where id = v_uid;
  if v_tz is null then
    raise exception 'Profile not found';
  end if;

  v_today := public.local_today(v_tz, p_now);

  if p_plan_date is null or p_plan_date < v_today then
    raise exception 'Cannot create or edit a plan for a past date';
  end if;

  if p_tasks is null or jsonb_typeof(p_tasks) <> 'array' then
    raise exception 'Tasks must be a JSON array';
  end if;

  select * into v_existing
  from public.daily_plans
  where user_id = v_uid
    and plan_date = p_plan_date
  for update;
  v_has_existing := found;

  if v_has_existing then
    if v_existing.scoring_started_at is not null or v_existing.score_status in ('draft', 'submitted', 'missed') then
      raise exception 'Plan is locked because scoring has already started';
    end if;
    if v_existing.status = 'finalized' and p_plan_date <= v_today then
      raise exception 'Plan is locked because the planned day has already begun';
    end if;
  end if;

  -- Validate every task before writing anything.
  for v_item in select value from jsonb_array_elements(p_tasks) loop
    v_title := btrim(coalesce(v_item->>'title', ''));
    if char_length(v_title) < 1 or char_length(v_title) > 200 then
      raise exception 'Every task needs a title between 1 and 200 characters';
    end if;

    v_marks_text := btrim(coalesce(v_item->>'assigned_marks', ''));
    if v_marks_text !~ '^[0-9]+$' then
      raise exception 'Task marks must be whole numbers starting from 1';
    end if;
    v_marks := v_marks_text::integer;
    if v_marks < 1 or v_marks > 100 then
      raise exception 'Task marks must be between 1 and 100';
    end if;

    v_total := v_total + v_marks;
  end loop;

  if v_total > 100 then
    raise exception 'Total assigned marks cannot exceed 100 (got %)', v_total;
  end if;

  if p_finalize and v_total <> 100 then
    raise exception 'A finalized plan must total exactly 100 marks (got %)', v_total;
  end if;

  if v_has_existing then
    v_plan_id := v_existing.id;
    update public.daily_plans
    set status = case when p_finalize then 'finalized' else 'draft' end,
        total_assigned = v_total,
        finalized_at = case when p_finalize then coalesce(finalized_at, p_now) else null end,
        updated_at = p_now
    where id = v_plan_id;

    delete from public.tasks where plan_id = v_plan_id;
  else
    insert into public.daily_plans (
      user_id, plan_date, status, score_status, total_assigned, finalized_at, created_at, updated_at
    )
    values (
      v_uid,
      p_plan_date,
      case when p_finalize then 'finalized' else 'draft' end,
      'pending',
      v_total,
      case when p_finalize then p_now else null end,
      p_now,
      p_now
    )
    returning id into v_plan_id;
  end if;

  for v_item in select value from jsonb_array_elements(p_tasks) loop
    v_pos := v_pos + 1;
    insert into public.tasks (plan_id, user_id, position, title, assigned_marks, created_at, updated_at)
    values (
      v_plan_id,
      v_uid,
      v_pos,
      btrim(v_item->>'title'),
      (v_item->>'assigned_marks')::integer,
      p_now,
      p_now
    );
  end loop;

  if p_finalize then
    -- Resolve plan_tomorrow reminder for this date if any.
    update public.notifications
    set resolved_at = coalesce(resolved_at, p_now)
    where user_id = v_uid
      and notif_type = 'plan_tomorrow'
      and ref_date = p_plan_date
      and resolved_at is null;

    -- Refresh streak tracking start date if this is the first finalized plan.
    perform public.recompute_user_state(v_uid, p_now);

    -- Ping groups so fellow members can see newly finalized tasks live.
    for v_gid in select group_id from public.group_members where user_id = v_uid loop
      insert into public.group_pings (group_id, ping_date, event_type, created_at)
      values (v_gid, p_plan_date, 'plan_finalized', p_now);
    end loop;
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', t.id,
        'position', t.position,
        'title', t.title,
        'assigned_marks', t.assigned_marks,
        'earned_marks', t.earned_marks
      )
      order by t.position
    ),
    '[]'::jsonb
  )
  into v_tasks_out
  from public.tasks t
  where t.plan_id = v_plan_id;

  return jsonb_build_object(
    'id', v_plan_id,
    'plan_date', p_plan_date,
    'status', case when p_finalize then 'finalized' else 'draft' end,
    'total_assigned', v_total,
    'remaining', 100 - v_total,
    'tasks', v_tasks_out
  );
end;
$$;

create or replace function public.preview_scores(
  p_plan_date date,
  p_scores jsonb,
  p_now timestamptz default now()
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_tz text;
  v_today date;
  v_plan public.daily_plans%rowtype;
  v_task public.tasks%rowtype;
  v_val_text text;
  v_earned integer;
  v_total_earned integer := 0;
  v_current_balance integer := 0;
  v_current_streak integer := 0;
  v_sim_balance integer := 0;
  v_sim_streak integer := 0;
  v_sim_longest integer := 0;
  v_start_date date;
  v_d date;
  v_d_plan public.daily_plans%rowtype;
  v_has_d_plan boolean;
  v_d_score integer;
  v_day_deduction integer := 0;
  v_day_outcome text := 'pending';
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select time_zone, coin_balance into v_tz, v_current_balance
  from public.profiles
  where id = v_uid;

  select current_streak into v_current_streak
  from public.streaks
  where user_id = v_uid;
  v_current_streak := coalesce(v_current_streak, 0);

  v_today := public.local_today(v_tz, p_now);

  select * into v_plan
  from public.daily_plans
  where user_id = v_uid
    and plan_date = p_plan_date;

  if not found or v_plan.status <> 'finalized' then
    raise exception 'No finalized plan found for %', p_plan_date;
  end if;

  if p_scores is null or jsonb_typeof(p_scores) <> 'object' then
    raise exception 'Scores must be a JSON object mapping task_id to earned marks';
  end if;

  for v_task in select * from public.tasks where plan_id = v_plan.id order by position loop
    v_val_text := btrim(coalesce(p_scores->>v_task.id::text, ''));
    if v_val_text = '' then
      raise exception 'Missing score for task "%" (enter 0 if unfinished)', v_task.title;
    end if;
    if v_val_text !~ '^[0-9]+$' then
      raise exception 'Earned marks for "%" must be a whole number', v_task.title;
    end if;
    v_earned := v_val_text::integer;
    if v_earned < 0 or v_earned > v_task.assigned_marks then
      raise exception 'Earned marks for "%" must be between 0 and %', v_task.title, v_task.assigned_marks;
    end if;
    v_total_earned := v_total_earned + v_earned;
  end loop;

  select min(plan_date) into v_start_date
  from public.daily_plans
  where user_id = v_uid
    and status = 'finalized';

  for v_d in select gs::date from generate_series(v_start_date, v_today, interval '1 day') as gs loop
    select * into v_d_plan
    from public.daily_plans
    where user_id = v_uid
      and plan_date = v_d;
    v_has_d_plan := found;

    if v_d = p_plan_date then
      v_d_score := v_total_earned;
      v_sim_balance := v_sim_balance + v_d_score;
      if v_d_score >= 21 then
        v_sim_streak := v_sim_streak + 1;
        v_sim_longest := greatest(v_sim_longest, v_sim_streak);
        v_day_deduction := 0;
        v_day_outcome := 'qualified';
      else
        if v_sim_streak > 0 then
          v_day_deduction := least(70, v_sim_balance);
          v_sim_balance := v_sim_balance - v_day_deduction;
          v_sim_streak := 0;
        else
          v_day_deduction := 0;
        end if;
        v_day_outcome := 'broken';
      end if;
    elsif v_has_d_plan and v_d_plan.status = 'finalized' and v_d_plan.score_status = 'submitted' then
      v_d_score := least(100, greatest(0, coalesce(v_d_plan.total_earned, 0)));
      v_sim_balance := v_sim_balance + v_d_score;
      if v_d_score >= 21 then
        v_sim_streak := v_sim_streak + 1;
        v_sim_longest := greatest(v_sim_longest, v_sim_streak);
      elsif v_sim_streak > 0 then
        v_sim_balance := v_sim_balance - least(70, v_sim_balance);
        v_sim_streak := 0;
      end if;
    elsif p_now >= public.score_deadline(v_d, v_tz) then
      if v_sim_streak > 0 then
        v_sim_balance := v_sim_balance - least(70, v_sim_balance);
        v_sim_streak := 0;
      end if;
    end if;
  end loop;

  return jsonb_build_object(
    'plan_date', p_plan_date,
    'total_earned', v_total_earned,
    'current_balance', v_current_balance,
    'new_balance', v_sim_balance,
    'coin_delta', v_sim_balance - v_current_balance,
    'deduction', v_day_deduction,
    'current_streak', v_current_streak,
    'new_streak', v_sim_streak,
    'longest_streak', v_sim_longest,
    'outcome', v_day_outcome
  );
end;
$$;

create or replace function public.save_scores(
  p_plan_date date,
  p_scores jsonb,
  p_submit boolean default false,
  p_now timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_tz text;
  v_today date;
  v_deadline timestamptz;
  v_plan public.daily_plans%rowtype;
  v_task public.tasks%rowtype;
  v_val_text text;
  v_earned integer;
  v_total_earned integer := 0;
  v_profile public.profiles%rowtype;
  v_streak public.streaks%rowtype;
  v_gid uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select time_zone into v_tz from public.profiles where id = v_uid;
  if v_tz is null then
    raise exception 'Profile not found';
  end if;

  v_today := public.local_today(v_tz, p_now);
  if p_plan_date is null or p_plan_date > v_today then
    raise exception 'Cannot score a future date';
  end if;

  v_deadline := public.score_deadline(p_plan_date, v_tz);
  if p_now >= v_deadline then
    raise exception 'Scoring deadline has passed (noon the next day in your time zone)';
  end if;

  select * into v_plan
  from public.daily_plans
  where user_id = v_uid
    and plan_date = p_plan_date
  for update;

  if not found or v_plan.status <> 'finalized' then
    raise exception 'Only a finalized plan can be scored';
  end if;

  if not p_submit and v_plan.score_status = 'submitted' then
    raise exception 'Submitted scores cannot be reverted to a draft';
  end if;

  if p_scores is null or jsonb_typeof(p_scores) <> 'object' then
    raise exception 'Scores must be a JSON object mapping task_id to earned marks';
  end if;

  -- Validate every provided (or required) score before mutating rows.
  for v_task in select * from public.tasks where plan_id = v_plan.id order by position loop
    if p_scores ? v_task.id::text and p_scores->v_task.id::text <> 'null'::jsonb then
      v_val_text := btrim(coalesce(p_scores->>v_task.id::text, ''));
      if v_val_text = '' then
        if p_submit then
          raise exception 'Missing score for task "%" (enter 0 if unfinished)', v_task.title;
        end if;
        continue;
      end if;
      if v_val_text !~ '^[0-9]+$' then
        raise exception 'Earned marks for "%" must be a whole number', v_task.title;
      end if;
      v_earned := v_val_text::integer;
      if v_earned < 0 or v_earned > v_task.assigned_marks then
        raise exception 'Earned marks for "%" must be between 0 and %', v_task.title, v_task.assigned_marks;
      end if;
      v_total_earned := v_total_earned + v_earned;
    elsif p_submit then
      raise exception 'Missing score for task "%" (enter 0 if unfinished)', v_task.title;
    end if;
  end loop;

  -- Apply task earned marks.
  for v_task in select * from public.tasks where plan_id = v_plan.id order by position loop
    if p_scores ? v_task.id::text and p_scores->v_task.id::text <> 'null'::jsonb then
      v_val_text := btrim(coalesce(p_scores->>v_task.id::text, ''));
      if v_val_text <> '' then
        update public.tasks
        set earned_marks = v_val_text::integer,
            updated_at = p_now
        where id = v_task.id;
      elsif not p_submit then
        update public.tasks
        set earned_marks = null,
            updated_at = p_now
        where id = v_task.id;
      end if;
    elsif not p_submit then
      update public.tasks
      set earned_marks = null,
          updated_at = p_now
      where id = v_task.id;
    end if;
  end loop;

  update public.daily_plans
  set scoring_started_at = coalesce(scoring_started_at, p_now),
      score_status = case when p_submit then 'submitted' else 'draft' end,
      total_earned = v_total_earned,
      submitted_at = case when p_submit then coalesce(submitted_at, p_now) else submitted_at end,
      updated_at = p_now
  where id = v_plan.id;

  if p_submit then
    perform public.recompute_user_state(v_uid, p_now);

    -- Resolve scoring reminders for this date.
    update public.notifications
    set resolved_at = coalesce(resolved_at, p_now)
    where user_id = v_uid
      and notif_type in ('score_today', 'score_yesterday')
      and ref_date = p_plan_date
      and resolved_at is null;

    -- Notify group realtime subscribers without putting scores in group_pings.
    for v_gid in select group_id from public.group_members where user_id = v_uid loop
      insert into public.group_pings (group_id, ping_date, event_type, created_at)
      values (v_gid, p_plan_date, 'score_updated', p_now);
    end loop;
  end if;

  select * into v_profile from public.profiles where id = v_uid;
  select * into v_streak from public.streaks where user_id = v_uid;

  return jsonb_build_object(
    'plan_date', p_plan_date,
    'score_status', case when p_submit then 'submitted' else 'draft' end,
    'total_earned', v_total_earned,
    'coin_balance', v_profile.coin_balance,
    'current_streak', coalesce(v_streak.current_streak, 0),
    'longest_streak', coalesce(v_streak.longest_streak, 0)
  );
end;
$$;

create or replace function public.mark_read(p_notification_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  update public.notifications
  set read_at = coalesce(read_at, now())
  where id = p_notification_id
    and user_id = v_uid;
end;
$$;

create or replace function public.create_group(
  p_name text,
  p_time_zone text
)
returns public.groups
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_name text := btrim(coalesce(p_name, ''));
  v_tz text := btrim(coalesce(p_time_zone, ''));
  v_group public.groups%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if char_length(v_name) < 1 or char_length(v_name) > 80 then
    raise exception 'Group name must be between 1 and 80 characters';
  end if;

  if not public.is_valid_time_zone(v_tz) then
    raise exception 'Invalid IANA time zone: %', v_tz;
  end if;

  insert into public.groups (name, time_zone, created_by)
  values (v_name, v_tz, v_uid)
  returning * into v_group;

  insert into public.group_members (group_id, user_id, role)
  values (v_group.id, v_uid, 'owner');

  return v_group;
end;
$$;

create or replace function public.invite_to_group(
  p_group_id uuid,
  p_email text
)
returns public.group_invites
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid := auth.uid();
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_group public.groups%rowtype;
  v_inviter_name text;
  v_target_uid uuid;
  v_invite public.group_invites%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if not public.is_group_member(p_group_id, v_uid) then
    raise exception 'You are not a member of this group';
  end if;

  if v_email = '' or position('@' in v_email) = 0 then
    raise exception 'Enter a valid email address';
  end if;

  select * into v_group from public.groups where id = p_group_id;
  select display_name into v_inviter_name from public.profiles where id = v_uid;

  select id into v_target_uid
  from auth.users
  where lower(email) = v_email
  limit 1;

  if v_target_uid is not null and public.is_group_member(p_group_id, v_target_uid) then
    raise exception 'That user is already a member of this group';
  end if;

  insert into public.group_invites (group_id, invited_email, invited_by, status)
  values (p_group_id, v_email, v_uid, 'pending')
  returning * into v_invite;

  if v_target_uid is not null then
    insert into public.notifications (user_id, notif_type, group_id, invite_id, title, body, href, dedupe_key)
    values (
      v_target_uid,
      'group_invite',
      p_group_id,
      v_invite.id,
      format('Group invitation: %s', v_group.name),
      format('%s invited you to join %s.', coalesce(v_inviter_name, 'A friend'), v_group.name),
      '/groups',
      format('group_invite:%s:%s', v_invite.id, v_target_uid)
    )
    on conflict (dedupe_key) do nothing;
  end if;

  return v_invite;
end;
$$;

create or replace function public.my_invites()
returns table (
  id uuid,
  group_id uuid,
  group_name text,
  group_time_zone text,
  invited_by_name text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  v_email := lower(coalesce(public.auth_user_email(v_uid), ''));

  return query
  select
    gi.id,
    gi.group_id,
    g.name,
    g.time_zone,
    coalesce(p.display_name, 'A friend'),
    gi.created_at
  from public.group_invites gi
  join public.groups g on g.id = gi.group_id
  left join public.profiles p on p.id = gi.invited_by
  where gi.status = 'pending'
    and lower(gi.invited_email) = v_email
  order by gi.created_at desc;
end;
$$;

create or replace function public.respond_invite(
  p_invite_id uuid,
  p_accept boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_invite public.group_invites%rowtype;
  v_group public.groups%rowtype;
  v_joiner_name text;
  v_other_uid uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  v_email := lower(coalesce(public.auth_user_email(v_uid), ''));

  select * into v_invite
  from public.group_invites
  where id = p_invite_id
  for update;

  if not found or v_invite.status <> 'pending' then
    raise exception 'Invitation not found or already handled';
  end if;

  if lower(v_invite.invited_email) <> v_email then
    raise exception 'This invitation does not belong to your account';
  end if;

  select * into v_group from public.groups where id = v_invite.group_id;
  select display_name into v_joiner_name from public.profiles where id = v_uid;

  update public.group_invites
  set status = case when p_accept then 'accepted' else 'declined' end,
      responded_at = now()
  where id = p_invite_id;

  update public.notifications
  set resolved_at = coalesce(resolved_at, now())
  where invite_id = p_invite_id
    and user_id = v_uid;

  if p_accept then
    insert into public.group_members (group_id, user_id, role)
    values (v_invite.group_id, v_uid, 'member')
    on conflict (group_id, user_id) do nothing;

    for v_other_uid in
      select user_id from public.group_members
      where group_id = v_invite.group_id
        and user_id <> v_uid
    loop
      insert into public.notifications (user_id, notif_type, group_id, title, body, href, dedupe_key)
      values (
        v_other_uid,
        'group_member_joined',
        v_invite.group_id,
        format('New member in %s', v_group.name),
        format('%s joined %s.', coalesce(v_joiner_name, 'A friend'), v_group.name),
        format('/groups/%s', v_invite.group_id),
        format('group_member_joined:%s:%s:%s', v_invite.group_id, v_uid, v_other_uid)
      )
      on conflict (dedupe_key) do nothing;
    end loop;
  end if;

  return jsonb_build_object(
    'group_id', v_invite.group_id,
    'status', case when p_accept then 'accepted' else 'declined' end
  );
end;
$$;

create or replace function public.leave_group(p_group_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if not public.is_group_member(p_group_id, v_uid) then
    raise exception 'You are not a member of this group';
  end if;

  delete from public.group_members
  where group_id = p_group_id
    and user_id = v_uid;
end;
$$;

create or replace function public.group_day(
  p_group_id uuid,
  p_date date default null,
  p_now timestamptz default now()
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_group public.groups%rowtype;
  v_date date;
  v_unlocked boolean := false;
  v_final boolean := true;
  v_members jsonb := '[]'::jsonb;
  v_leaderboard jsonb := '[]'::jsonb;
  v_rec record;
  v_status text;
  v_deadline timestamptz;
  v_tasks jsonb;
  v_member_count integer := 0;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if not public.is_group_member(p_group_id, v_uid) then
    raise exception 'You are not a member of this group';
  end if;

  select * into v_group from public.groups where id = p_group_id;
  v_date := coalesce(p_date, public.local_today(v_group.time_zone, p_now));

  select exists (
    select 1 from public.daily_plans dp
    where dp.user_id = v_uid
      and dp.plan_date = v_date
      and dp.status = 'finalized'
      and dp.score_status = 'submitted'
  ) into v_unlocked;

  for v_rec in
    select
      p.id as user_id,
      p.display_name,
      p.time_zone,
      gm.role,
      dp.id as plan_id,
      dp.status as plan_status,
      dp.score_status,
      dp.total_earned
    from public.group_members gm
    join public.profiles p on p.id = gm.user_id
    left join public.daily_plans dp
      on dp.user_id = p.id
     and dp.plan_date = v_date
     and dp.status = 'finalized'
    where gm.group_id = p_group_id
    order by p.display_name asc, p.id asc
  loop
    v_member_count := v_member_count + 1;
    v_deadline := public.score_deadline(v_date, v_rec.time_zone);

    if p_now < v_deadline then
      v_final := false;
    end if;

    if v_rec.plan_id is not null and v_rec.score_status = 'submitted' then
      v_status := 'submitted';
    elsif p_now >= v_deadline then
      v_status := 'missed';
    elsif v_rec.plan_id is not null then
      v_status := 'pending';
    else
      v_status := 'pending';
    end if;

    -- Only finalized plans expose tasks; drafts stay private.
    -- While locked, withhold per-task earned_marks so totals cannot be inferred.
    if v_rec.plan_id is not null then
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'id', t.id,
            'title', t.title,
            'assigned_marks', t.assigned_marks,
            'earned_marks', case
              when v_unlocked and v_status = 'submitted' then t.earned_marks
              else null
            end
          )
          order by t.position
        ),
        '[]'::jsonb
      )
      into v_tasks
      from public.tasks t
      where t.plan_id = v_rec.plan_id;
    else
      v_tasks := '[]'::jsonb;
    end if;

    v_members := v_members || jsonb_build_array(
      jsonb_build_object(
        'user_id', v_rec.user_id,
        'display_name', v_rec.display_name,
        'time_zone', v_rec.time_zone,
        'role', v_rec.role,
        'plan_finalized', v_rec.plan_id is not null,
        'status', v_status,
        'deadline_at', v_deadline,
        'tasks', v_tasks
      )
    );
  end loop;

  if v_member_count = 0 then
    v_final := false;
  end if;

  if v_unlocked then
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'user_id', ranked.user_id,
          'display_name', ranked.display_name,
          'score', ranked.score,
          'rank', ranked.rnk,
          'is_me', ranked.user_id = v_uid
        )
        order by ranked.rnk asc, ranked.display_name asc
      ),
      '[]'::jsonb
    )
    into v_leaderboard
    from (
      select
        p.id as user_id,
        p.display_name,
        least(100, greatest(0, coalesce(dp.total_earned, 0))) as score,
        rank() over (order by least(100, greatest(0, coalesce(dp.total_earned, 0))) desc) as rnk
      from public.group_members gm
      join public.profiles p on p.id = gm.user_id
      join public.daily_plans dp
        on dp.user_id = p.id
       and dp.plan_date = v_date
       and dp.status = 'finalized'
       and dp.score_status = 'submitted'
      where gm.group_id = p_group_id
    ) ranked;
  end if;

  return jsonb_build_object(
    'group_id', v_group.id,
    'group_name', v_group.name,
    'group_time_zone', v_group.time_zone,
    'date', v_date,
    'unlocked', v_unlocked,
    'final', v_final,
    'members', v_members,
    'leaderboard', v_leaderboard
  );
end;
$$;

-- ===========================================================================
-- Cron (pg_cron) & Realtime Publication
-- ===========================================================================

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

-- Refresh PostgREST schema cache so all new RPCs are immediately callable.
notify pgrst, 'reload schema';

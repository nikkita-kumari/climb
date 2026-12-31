-- ===========================================================================
-- CLIMB — Demo Seed Data for User 17361638-e258-41ab-bdc8-d880e4bac614
-- Paste this into Supabase Dashboard -> SQL Editor -> New query -> Run.
-- Safe to run multiple times (idempotent for this user's demo dates/groups).
-- ===========================================================================

do $$
declare
  v_uid uuid := '17361638-e258-41ab-bdc8-d880e4bac614';
  v_email text;
  v_tz text;
  v_today date;
  v_plan_id uuid;
  v_group_id uuid;
  v_invite_group_id uuid;
  v_invite_id uuid;
  v_now timestamptz := now();
  v_rec record;
  v_d date;
begin
  select email::text into v_email from auth.users where id = v_uid;
  if v_email is null then
    raise exception 'User % not found in auth.users. Sign up first or double-check the UUID.', v_uid;
  end if;

  select time_zone into v_tz from public.profiles where id = v_uid;
  if v_tz is null then
    insert into public.profiles (id, display_name, time_zone)
    values (v_uid, 'Village Chief', 'UTC');
    insert into public.streaks (user_id)
    values (v_uid)
    on conflict (user_id) do nothing;
    v_tz := 'UTC';
  end if;

  v_today := public.local_today(v_tz, v_now);

  -- Clean previous demo data for this user in the seeded 8-day window so re-runs are idempotent.
  delete from public.coin_transactions
  where user_id = v_uid
    and plan_date between (v_today - 6) and (v_today + 1);

  delete from public.daily_outcomes
  where user_id = v_uid
    and outcome_date between (v_today - 6) and (v_today + 1);

  delete from public.daily_plans
  where user_id = v_uid
    and plan_date between (v_today - 6) and (v_today + 1);

  -- 6 submitted historical days (including 1 streak-break day so history & chart look rich).
  for v_rec in
    select *
    from (values
      (-6, 85, 'Solve 3 graph problems',   40, 40, 'Gym session',              35, 30, 'Revise DBMS notes',         25, 15),
      (-5, 60, 'Build API endpoints',      50, 40, 'Read system design',       30, 20, 'Evening run',               20,  0),
      (-4, 15, 'Prepare slide deck',       45, 15, 'Deep work sprint',         35,  0, 'Review flashcards',         20,  0),
      (-3, 72, 'Refactor auth module',     40, 32, 'Strength training',        30, 20, 'Write unit tests',          30, 20),
      (-2, 94, 'Ship feature prototype',   50, 50, 'Cardio & mobility',        25, 24, 'Document API routes',       25, 20),
      (-1, 78, 'Polish village UI theme',  40, 38, 'Practice SQL queries',     35, 25, 'Plan sprint goals',         25, 15)
    ) as t(offset_days, total_earned, t1, a1, e1, t2, a2, e2, t3, a3, e3)
  loop
    v_d := v_today + v_rec.offset_days;

    insert into public.daily_plans (
      user_id, plan_date, status, score_status, total_assigned, total_earned,
      finalized_at, scoring_started_at, submitted_at, created_at, updated_at
    )
    values (
      v_uid, v_d, 'finalized', 'submitted', 100, v_rec.total_earned,
      v_now - make_interval(days => abs(v_rec.offset_days)),
      v_now - make_interval(days => abs(v_rec.offset_days)),
      v_now - make_interval(days => abs(v_rec.offset_days)),
      v_now - make_interval(days => abs(v_rec.offset_days)),
      v_now
    )
    returning id into v_plan_id;

    insert into public.tasks (plan_id, user_id, position, title, assigned_marks, earned_marks)
    values
      (v_plan_id, v_uid, 1, v_rec.t1, v_rec.a1, v_rec.e1),
      (v_plan_id, v_uid, 2, v_rec.t2, v_rec.a2, v_rec.e2),
      (v_plan_id, v_uid, 3, v_rec.t3, v_rec.a3, v_rec.e3);
  end loop;

  -- Today: finalized 100-mark plan with partial draft score (40/100) ready to finish & submit!
  insert into public.daily_plans (
    user_id, plan_date, status, score_status, total_assigned, total_earned,
    finalized_at, scoring_started_at, created_at, updated_at
  )
  values (
    v_uid, v_today, 'finalized', 'draft', 100, 40,
    v_now - interval '6 hours', v_now - interval '1 hour', v_now - interval '6 hours', v_now
  )
  returning id into v_plan_id;

  insert into public.tasks (plan_id, user_id, position, title, assigned_marks, earned_marks)
  values
    (v_plan_id, v_uid, 1, 'Solve 3 graph problems', 40, 40),
    (v_plan_id, v_uid, 2, 'Gym session',            35, null),
    (v_plan_id, v_uid, 3, 'Revise DBMS notes',      25, null);

  -- Tomorrow: editable draft plan (55/100, 45 marks left).
  insert into public.daily_plans (
    user_id, plan_date, status, score_status, total_assigned, total_earned, created_at, updated_at
  )
  values (
    v_uid, v_today + 1, 'draft', 'pending', 55, null, v_now, v_now
  )
  returning id into v_plan_id;

  insert into public.tasks (plan_id, user_id, position, title, assigned_marks, earned_marks)
  values
    (v_plan_id, v_uid, 1, 'Review pull requests',   30, null),
    (v_plan_id, v_uid, 2, 'Morning run (5km)',      25, null);

  -- Recompute exact coin balance, transactions (including streak break deduction on day -4),
  -- streaks (current 3, longest 3), outcomes, and active reminders.
  perform public.recompute_user_state(v_uid, v_now);
  perform public.sync_user(v_uid, v_now);

  -- Demo group 1: already a member (owner).
  select id into v_group_id
  from public.groups
  where name = 'Clash Climbers' and created_by = v_uid
  limit 1;

  if v_group_id is null then
    insert into public.groups (name, time_zone, created_by)
    values ('Clash Climbers', v_tz, v_uid)
    returning id into v_group_id;

    insert into public.group_members (group_id, user_id, role)
    values (v_group_id, v_uid, 'owner')
    on conflict (group_id, user_id) do nothing;
  end if;

  -- Demo group 2: pending invitation to this user's own email so Accept/Decline can be tested.
  select id into v_invite_group_id
  from public.groups
  where name = 'Night Owls' and created_by is null
  limit 1;

  if v_invite_group_id is null then
    insert into public.groups (name, time_zone, created_by)
    values ('Night Owls', v_tz, null)
    returning id into v_invite_group_id;
  end if;

  if not public.is_group_member(v_invite_group_id, v_uid)
     and not exists (
       select 1 from public.group_invites
       where group_id = v_invite_group_id
         and lower(invited_email) = lower(v_email)
         and status = 'pending'
     ) then
    insert into public.group_invites (group_id, invited_email, invited_by, status)
    values (v_invite_group_id, lower(v_email), null, 'pending')
    returning id into v_invite_id;

    insert into public.notifications (user_id, notif_type, group_id, invite_id, title, body, href, dedupe_key)
    values (
      v_uid,
      'group_invite',
      v_invite_group_id,
      v_invite_id,
      'Group invitation: Night Owls',
      'You have a pending invite to join Night Owls!',
      '/groups',
      format('group_invite:%s:%s', v_invite_id, v_uid)
    )
    on conflict (dedupe_key) do nothing;
  end if;
end;
$$;

-- Quick summary check
select
  p.display_name,
  p.time_zone,
  p.coin_balance,
  s.current_streak,
  s.longest_streak
from public.profiles p
join public.streaks s on s.user_id = p.id
where p.id = '17361638-e258-41ab-bdc8-d880e4bac614';


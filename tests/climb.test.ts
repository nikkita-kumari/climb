import { readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";

const MIGRATION_PATH = path.resolve(
  __dirname,
  "../supabase/migrations/0001_init.sql"
);

const AUTH_SHIM = `
  create schema if not exists auth;
  create table if not exists auth.users (
    id uuid primary key,
    email text unique not null,
    raw_user_meta_data jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
  );

  create or replace function auth.uid()
  returns uuid
  language sql
  stable
  as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
  $$;

  do $$
  begin
    if not exists (select 1 from pg_roles where rolname = 'anon') then
      create role anon nologin;
    end if;
    if not exists (select 1 from pg_roles where rolname = 'authenticated') then
      create role authenticated nologin;
    end if;
  end;
  $$;
`;

const migrationSql = readFileSync(MIGRATION_PATH, "utf8");

let db: PGlite;

async function createUser(
  id: string,
  email: string,
  displayName: string,
  timeZone = "UTC"
) {
  await db.query(
    `insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3::jsonb)`,
    [id, email, JSON.stringify({ display_name: displayName, time_zone: timeZone })]
  );
}

async function asUser<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [
    userId,
  ]);
  return fn();
}

const U1 = "11111111-1111-1111-1111-111111111111";
const U2 = "22222222-2222-2222-2222-222222222222";
const U3 = "33333333-3333-3333-3333-333333333333";

type PlanOut = {
  id: string;
  plan_date: string;
  status: string;
  total_assigned: number;
  remaining: number;
  tasks: { id: string; title: string; assigned_marks: number; earned_marks: number | null }[];
};

type ScoreOut = {
  plan_date: string;
  score_status: string;
  total_earned: number;
  coin_balance: number;
  current_streak: number;
  longest_streak: number;
};

type GroupDayOut = {
  group_id: string;
  date: string;
  unlocked: boolean;
  final: boolean;
  members: {
    user_id: string;
    display_name: string;
    status: string;
    plan_finalized: boolean;
    tasks: { id: string; title: string; assigned_marks: number; earned_marks: number | null }[];
  }[];
  leaderboard: {
    user_id: string;
    display_name: string;
    score: number;
    rank: number;
    is_me: boolean;
  }[];
};

beforeEach(async () => {
  db = new PGlite();
  await db.exec(AUTH_SHIM);
  await db.exec(migrationSql);
});

describe("CLIMB database rules (PGlite)", () => {
  it("1. creates profiles and streaks rows on signup with tz validation", async () => {
    await createUser(U1, "aisha@example.com", "Aisha", "Asia/Kolkata");
    await createUser(U2, "badtz@example.com", "Bob", "Mars/Olympus_Mons");

    const { rows } = await db.query<{
      id: string;
      display_name: string;
      time_zone: string;
      coin_balance: number;
      current_streak: number;
    }>(
      `select p.id, p.display_name, p.time_zone, p.coin_balance, s.current_streak
       from public.profiles p join public.streaks s on s.user_id = p.id
       order by p.display_name`
    );

    expect(rows).toEqual([
      {
        id: U1,
        display_name: "Aisha",
        time_zone: "Asia/Kolkata",
        coin_balance: 0,
        current_streak: 0,
      },
      {
        id: U2,
        display_name: "Bob",
        time_zone: "UTC",
        coin_balance: 0,
        current_streak: 0,
      },
    ]);
  });

  it("2. saves incomplete drafts and finalizes only when total equals 100", async () => {
    await createUser(U1, "aisha@example.com", "Aisha", "UTC");
    const now = "2027-01-10T09:00:00Z";

    const draft = await asUser(U1, async () => {
      const r = await db.query<{ save_plan: PlanOut }>(
        `select public.save_plan($1, $2::jsonb, false, $3)`,
        [
          "2027-01-10",
          JSON.stringify([
            { title: "Study", assigned_marks: 60 },
            { title: "Gym", assigned_marks: 10 },
          ]),
          now,
        ]
      );
      return r.rows[0].save_plan;
    });

    expect(draft.status).toBe("draft");
    expect(draft.total_assigned).toBe(70);
    expect(draft.remaining).toBe(30);

    await expect(
      asUser(U1, () =>
        db.query(`select public.save_plan($1, $2::jsonb, true, $3)`, [
          "2027-01-10",
          JSON.stringify([{ title: "Study", assigned_marks: 70 }]),
          now,
        ])
      )
    ).rejects.toThrow(/exactly 100/);

    const finalized = await asUser(U1, async () => {
      const r = await db.query<{ save_plan: PlanOut }>(
        `select public.save_plan($1, $2::jsonb, true, $3)`,
        [
          "2027-01-10",
          JSON.stringify([
            { title: "Study", assigned_marks: 60 },
            { title: "Gym", assigned_marks: 40 },
          ]),
          now,
        ]
      );
      return r.rows[0].save_plan;
    });

    expect(finalized.status).toBe("finalized");
    expect(finalized.total_assigned).toBe(100);
    expect(finalized.remaining).toBe(0);
  });

  it("3. locks today's finalized plan while keeping tomorrow editable before midnight", async () => {
    await createUser(U1, "aisha@example.com", "Aisha", "UTC");
    const now = "2027-01-10T10:00:00Z";

    await asUser(U1, () =>
      db.query(`select public.save_plan($1, $2::jsonb, true, $3)`, [
        "2027-01-10",
        JSON.stringify([{ title: "Deep work", assigned_marks: 100 }]),
        now,
      ])
    );

    await expect(
      asUser(U1, () =>
        db.query(`select public.save_plan($1, $2::jsonb, true, $3)`, [
          "2027-01-10",
          JSON.stringify([{ title: "Changed", assigned_marks: 100 }]),
          now,
        ])
      )
    ).rejects.toThrow(/locked/);

    await asUser(U1, () =>
      db.query(`select public.save_plan($1, $2::jsonb, true, $3)`, [
        "2027-01-11",
        JSON.stringify([{ title: "Tomorrow v1", assigned_marks: 100 }]),
        now,
      ])
    );

    const updated = await asUser(U1, async () => {
      const r = await db.query<{ save_plan: PlanOut }>(
        `select public.save_plan($1, $2::jsonb, true, $3)`,
        [
          "2027-01-11",
          JSON.stringify([
            { title: "Tomorrow v2", assigned_marks: 50 },
            { title: "Run", assigned_marks: 50 },
          ]),
          now,
        ]
      );
      return r.rows[0].save_plan;
    });

    expect(updated.tasks).toHaveLength(2);
    expect(updated.tasks[0].title).toBe("Tomorrow v2");
  });

  it("4. draft scores lock the plan without awarding coins or unlocking leaderboard", async () => {
    await createUser(U1, "aisha@example.com", "Aisha", "UTC");
    const now = "2027-01-10T10:00:00Z";

    const g = await asUser(U1, async () => {
      const r = await db.query<{ id: string }>(
        `select id from public.create_group('Peak', 'UTC')`
      );
      return r.rows[0].id;
    });

    const plan = await asUser(U1, async () => {
      const r = await db.query<{ save_plan: PlanOut }>(
        `select public.save_plan($1, $2::jsonb, true, $3)`,
        [
          "2027-01-10",
          JSON.stringify([
            { title: "Task A", assigned_marks: 60 },
            { title: "Task B", assigned_marks: 40 },
          ]),
          now,
        ]
      );
      return r.rows[0].save_plan;
    });

    const draftScore = await asUser(U1, async () => {
      const r = await db.query<{ save_scores: ScoreOut }>(
        `select public.save_scores($1, $2::jsonb, false, $3)`,
        ["2027-01-10", JSON.stringify({ [plan.tasks[0].id]: 40 }), now]
      );
      return r.rows[0].save_scores;
    });

    expect(draftScore.score_status).toBe("draft");
    expect(draftScore.coin_balance).toBe(0);
    expect(draftScore.current_streak).toBe(0);

    const day = await asUser(U1, async () => {
      const r = await db.query<{ group_day: GroupDayOut }>(
        `select public.group_day($1, $2, $3)`,
        [g, "2027-01-10", now]
      );
      return r.rows[0].group_day;
    });

    expect(day.unlocked).toBe(false);
    expect(day.leaderboard).toEqual([]);
  });

  it("5. validates task score bounds and requires every task on submit", async () => {
    await createUser(U1, "aisha@example.com", "Aisha", "UTC");
    const now = "2027-01-10T10:00:00Z";

    const plan = await asUser(U1, async () => {
      const r = await db.query<{ save_plan: PlanOut }>(
        `select public.save_plan($1, $2::jsonb, true, $3)`,
        [
          "2027-01-10",
          JSON.stringify([
            { title: "Task A", assigned_marks: 60 },
            { title: "Task B", assigned_marks: 40 },
          ]),
          now,
        ]
      );
      return r.rows[0].save_plan;
    });

    await expect(
      asUser(U1, () =>
        db.query(`select public.save_scores($1, $2::jsonb, true, $3)`, [
          "2027-01-10",
          JSON.stringify({ [plan.tasks[0].id]: 61, [plan.tasks[1].id]: 0 }),
          now,
        ])
      )
    ).rejects.toThrow(/between 0 and 60/);

    await expect(
      asUser(U1, () =>
        db.query(`select public.save_scores($1, $2::jsonb, true, $3)`, [
          "2027-01-10",
          JSON.stringify({ [plan.tasks[0].id]: 50 }),
          now,
        ])
      )
    ).rejects.toThrow(/Missing score/);
  });

  it("6. treats 21 as continuing streak and 20 as breaking active streak with 70 deduction", async () => {
    await createUser(U1, "aisha@example.com", "Aisha", "UTC");

    // Day 1: 100/100 -> streak 1, coins 100
    const p1 = (
      await asUser(U1, () =>
        db.query<{ save_plan: PlanOut }>(
          `select public.save_plan('2027-01-10', '[{"title":"A","assigned_marks":100}]'::jsonb, true, '2027-01-10T08:00:00Z')`
        )
      )
    ).rows[0].save_plan;
    await asUser(U1, () =>
      db.query(`select public.save_scores('2027-01-10', $1::jsonb, true, '2027-01-10T20:00:00Z')`, [
        JSON.stringify({ [p1.tasks[0].id]: 100 }),
      ])
    );

    // Day 2: 21/100 -> streak 2, coins 121
    const p2 = (
      await asUser(U1, () =>
        db.query<{ save_plan: PlanOut }>(
          `select public.save_plan('2027-01-11', '[{"title":"B","assigned_marks":100}]'::jsonb, true, '2027-01-11T08:00:00Z')`
        )
      )
    ).rows[0].save_plan;
    const s2 = (
      await asUser(U1, () =>
        db.query<{ save_scores: ScoreOut }>(
          `select public.save_scores('2027-01-11', $1::jsonb, true, '2027-01-11T20:00:00Z')`,
          [JSON.stringify({ [p2.tasks[0].id]: 21 })]
        )
      )
    ).rows[0].save_scores;
    expect(s2.current_streak).toBe(2);
    expect(s2.coin_balance).toBe(121);

    // Day 3: 20/100 -> +20 (141) then -70 (71), streak 0, longest 2
    const p3 = (
      await asUser(U1, () =>
        db.query<{ save_plan: PlanOut }>(
          `select public.save_plan('2027-01-12', '[{"title":"C","assigned_marks":100}]'::jsonb, true, '2027-01-12T08:00:00Z')`
        )
      )
    ).rows[0].save_plan;
    const s3 = (
      await asUser(U1, () =>
        db.query<{ save_scores: ScoreOut }>(
          `select public.save_scores('2027-01-12', $1::jsonb, true, '2027-01-12T20:00:00Z')`,
          [JSON.stringify({ [p3.tasks[0].id]: 20 })]
        )
      )
    ).rows[0].save_scores;
    expect(s3.current_streak).toBe(0);
    expect(s3.longest_streak).toBe(2);
    expect(s3.coin_balance).toBe(71);
  });

  it("7. applies earned coins before deduction and floors balance below 70 at zero", async () => {
    await createUser(U1, "aisha@example.com", "Aisha", "UTC");

    // Day 1: 35/100 -> streak 1, balance 35
    const p1 = (
      await asUser(U1, () =>
        db.query<{ save_plan: PlanOut }>(
          `select public.save_plan('2027-01-10', '[{"title":"A","assigned_marks":100}]'::jsonb, true, '2027-01-10T08:00:00Z')`
        )
      )
    ).rows[0].save_plan;
    await asUser(U1, () =>
      db.query(`select public.save_scores('2027-01-10', $1::jsonb, true, '2027-01-10T20:00:00Z')`, [
        JSON.stringify({ [p1.tasks[0].id]: 35 }),
      ])
    );

    // Day 2: 10/100 -> +10 (45), then min(70, 45)=45 deducted -> balance 0
    const p2 = (
      await asUser(U1, () =>
        db.query<{ save_plan: PlanOut }>(
          `select public.save_plan('2027-01-11', '[{"title":"B","assigned_marks":100}]'::jsonb, true, '2027-01-11T08:00:00Z')`
        )
      )
    ).rows[0].save_plan;
    const s2 = (
      await asUser(U1, () =>
        db.query<{ save_scores: ScoreOut }>(
          `select public.save_scores('2027-01-11', $1::jsonb, true, '2027-01-11T20:00:00Z')`,
          [JSON.stringify({ [p2.tasks[0].id]: 10 })]
        )
      )
    ).rows[0].save_scores;

    expect(s2.coin_balance).toBe(0);
    expect(s2.current_streak).toBe(0);

    const { rows } = await db.query<{ deducted_coins: number }>(
      `select deducted_coins from public.daily_outcomes where user_id = $1 and outcome_date = '2027-01-11'`,
      [U1]
    );
    expect(rows[0].deducted_coins).toBe(45);
  });

  it("8. breaks active streak once on missed days without double deducting", async () => {
    await createUser(U1, "aisha@example.com", "Aisha", "UTC");

    const p1 = (
      await asUser(U1, () =>
        db.query<{ save_plan: PlanOut }>(
          `select public.save_plan('2027-01-10', '[{"title":"A","assigned_marks":100}]'::jsonb, true, '2027-01-10T08:00:00Z')`
        )
      )
    ).rows[0].save_plan;
    await asUser(U1, () =>
      db.query(`select public.save_scores('2027-01-10', $1::jsonb, true, '2027-01-10T20:00:00Z')`, [
        JSON.stringify({ [p1.tasks[0].id]: 100 }),
      ])
    );

    // Miss Jan 11 and Jan 12, sync on Jan 13 after Jan 12 noon deadline.
    await asUser(U1, () =>
      db.query(`select public.sync_me('2027-01-13T15:00:00Z')`)
    );
    await asUser(U1, () =>
      db.query(`select public.sync_me('2027-01-13T18:00:00Z')`)
    );

    const profile = await db.query<{ coin_balance: number }>(
      `select coin_balance from public.profiles where id = $1`,
      [U1]
    );
    expect(profile.rows[0].coin_balance).toBe(30);

    const deds = await db.query<{ cnt: string }>(
      `select count(*)::text as cnt from public.coin_transactions where user_id = $1 and tx_type = 'deduction'`,
      [U1]
    );
    expect(deds.rows[0].cnt).toBe("1");
  });

  it("9. prevents duplicate coin rewards when resubmitting the same score", async () => {
    await createUser(U1, "aisha@example.com", "Aisha", "UTC");

    const p1 = (
      await asUser(U1, () =>
        db.query<{ save_plan: PlanOut }>(
          `select public.save_plan('2027-01-10', '[{"title":"A","assigned_marks":100}]'::jsonb, true, '2027-01-10T08:00:00Z')`
        )
      )
    ).rows[0].save_plan;

    const payload = JSON.stringify({ [p1.tasks[0].id]: 80 });
    await asUser(U1, () =>
      db.query(`select public.save_scores('2027-01-10', $1::jsonb, true, '2027-01-10T18:00:00Z')`, [payload])
    );
    await asUser(U1, () =>
      db.query(`select public.save_scores('2027-01-10', $1::jsonb, true, '2027-01-10T19:00:00Z')`, [payload])
    );

    const txs = await db.query<{ cnt: string; total: string }>(
      `select count(*)::text as cnt, sum(amount)::text as total from public.coin_transactions where user_id = $1`,
      [U1]
    );
    expect(txs.rows[0].cnt).toBe("1");
    expect(txs.rows[0].total).toBe("80");
  });

  it("10. updates coins and streaks cleanly on pre-deadline score correction", async () => {
    await createUser(U1, "aisha@example.com", "Aisha", "UTC");

    // Day 1: 100 -> streak 1, bal 100
    const p1 = (
      await asUser(U1, () =>
        db.query<{ save_plan: PlanOut }>(
          `select public.save_plan('2027-01-10', '[{"title":"A","assigned_marks":100}]'::jsonb, true, '2027-01-10T08:00:00Z')`
        )
      )
    ).rows[0].save_plan;
    await asUser(U1, () =>
      db.query(`select public.save_scores('2027-01-10', $1::jsonb, true, '2027-01-10T20:00:00Z')`, [
        JSON.stringify({ [p1.tasks[0].id]: 100 }),
      ])
    );

    // Day 2: submit 15 (breaks streak -> +15 -70 -> bal 45, streak 0)
    const p2 = (
      await asUser(U1, () =>
        db.query<{ save_plan: PlanOut }>(
          `select public.save_plan('2027-01-11', '[{"title":"B","assigned_marks":100}]'::jsonb, true, '2027-01-11T08:00:00Z')`
        )
      )
    ).rows[0].save_plan;
    await asUser(U1, () =>
      db.query(`select public.save_scores('2027-01-11', $1::jsonb, true, '2027-01-11T21:00:00Z')`, [
        JSON.stringify({ [p2.tasks[0].id]: 15 }),
      ])
    );

    // Correct Day 2 before noon next day (11:30 UTC on Jan 12): 15 -> 25
    const corrected = (
      await asUser(U1, () =>
        db.query<{ save_scores: ScoreOut }>(
          `select public.save_scores('2027-01-11', $1::jsonb, true, '2027-01-12T11:30:00Z')`,
          [JSON.stringify({ [p2.tasks[0].id]: 25 })]
        )
      )
    ).rows[0].save_scores;

    expect(corrected.current_streak).toBe(2);
    expect(corrected.coin_balance).toBe(125);

    const corRows = await db.query<{ tx_type: string; ref_kind: string; amount: number }>(
      `select tx_type, ref_kind, amount from public.coin_transactions where user_id = $1 and tx_type = 'correction' order by ref_kind`,
      [U1]
    );
    expect(corRows.rows).toEqual([
      { tx_type: "correction", ref_kind: "deduction", amount: 70 },
      { tx_type: "correction", ref_kind: "reward", amount: 10 },
    ]);
  });

  it("11. previews coins and streak accurately without mutating state", async () => {
    await createUser(U1, "aisha@example.com", "Aisha", "UTC");

    const p1 = (
      await asUser(U1, () =>
        db.query<{ save_plan: PlanOut }>(
          `select public.save_plan('2027-01-10', '[{"title":"A","assigned_marks":100}]'::jsonb, true, '2027-01-10T08:00:00Z')`
        )
      )
    ).rows[0].save_plan;

    const preview = (
      await asUser(U1, () =>
        db.query<{
          preview_scores: {
            total_earned: number;
            current_balance: number;
            new_balance: number;
            new_streak: number;
            outcome: string;
          };
        }>(`select public.preview_scores('2027-01-10', $1::jsonb, '2027-01-10T18:00:00Z')`, [
          JSON.stringify({ [p1.tasks[0].id]: 64 }),
        ])
      )
    ).rows[0].preview_scores;

    expect(preview.total_earned).toBe(64);
    expect(preview.current_balance).toBe(0);
    expect(preview.new_balance).toBe(64);
    expect(preview.new_streak).toBe(1);
    expect(preview.outcome).toBe("qualified");

    // State remains unchanged.
    const profile = await db.query<{ coin_balance: number }>(
      `select coin_balance from public.profiles where id = $1`,
      [U1]
    );
    expect(profile.rows[0].coin_balance).toBe(0);
  });

  it("12. keeps drafts private, gates leaderboard, shares ranks on ties, and emits group_pings", async () => {
    await createUser(U1, "aisha@example.com", "Aisha", "UTC");
    await createUser(U2, "kabir@example.com", "Kabir", "UTC");
    await createUser(U3, "maya@example.com", "Maya", "UTC");
    const now = "2027-01-10T15:00:00Z";

    const gid = (
      await asUser(U1, () =>
        db.query<{ id: string }>(`select id from public.create_group('Summit', 'UTC')`)
      )
    ).rows[0].id;

    // Invite & accept U2 and U3
    const inv2 = (
      await asUser(U1, () =>
        db.query<{ id: string }>(`select id from public.invite_to_group($1, 'kabir@example.com')`, [gid])
      )
    ).rows[0].id;
    await asUser(U2, () => db.query(`select public.respond_invite($1, true)`, [inv2]));

    const inv3 = (
      await asUser(U1, () =>
        db.query<{ id: string }>(`select id from public.invite_to_group($1, 'maya@example.com')`, [gid])
      )
    ).rows[0].id;
    await asUser(U3, () => db.query(`select public.respond_invite($1, true)`, [inv3]));

    // U1 saves DRAFT (must remain private). U2 & U3 finalize and submit tied score 75.
    await asUser(U1, () =>
      db.query(`select public.save_plan('2027-01-10', '[{"title":"Secret Draft","assigned_marks":50}]'::jsonb, false, $1)`, [now])
    );

    const p2 = (
      await asUser(U2, () =>
        db.query<{ save_plan: PlanOut }>(
          `select public.save_plan('2027-01-10', '[{"title":"Kabir Task","assigned_marks":100}]'::jsonb, true, $1)`,
          [now]
        )
      )
    ).rows[0].save_plan;
    await asUser(U2, () =>
      db.query(`select public.save_scores('2027-01-10', $1::jsonb, true, $2)`, [
        JSON.stringify({ [p2.tasks[0].id]: 75 }),
        now,
      ])
    );

    const p3 = (
      await asUser(U3, () =>
        db.query<{ save_plan: PlanOut }>(
          `select public.save_plan('2027-01-10', '[{"title":"Maya Task","assigned_marks":100}]'::jsonb, true, $1)`,
          [now]
        )
      )
    ).rows[0].save_plan;
    await asUser(U3, () =>
      db.query(`select public.save_scores('2027-01-10', $1::jsonb, true, $2)`, [
        JSON.stringify({ [p3.tasks[0].id]: 75 }),
        now,
      ])
    );

    // U2 sees no draft task from U1
    const u2ViewLocked = (
      await asUser(U2, () =>
        db.query<{ group_day: GroupDayOut }>(`select public.group_day($1, '2027-01-10', $2)`, [gid, now])
      )
    ).rows[0].group_day;
    const u1InU2View = u2ViewLocked.members.find((m) => m.user_id === U1)!;
    expect(u1InU2View.plan_finalized).toBe(false);
    expect(u1InU2View.tasks).toEqual([]);

    // U1 finalizes but hasn't submitted yet -> sees Kabir & Maya tasks, but leaderboard locked & earned_marks null
    const p1 = (
      await asUser(U1, () =>
        db.query<{ save_plan: PlanOut }>(
          `select public.save_plan('2027-01-10', '[{"title":"Aisha Task","assigned_marks":100}]'::jsonb, true, $1)`,
          [now]
        )
      )
    ).rows[0].save_plan;

    const u1Locked = (
      await asUser(U1, () =>
        db.query<{ group_day: GroupDayOut }>(`select public.group_day($1, '2027-01-10', $2)`, [gid, now])
      )
    ).rows[0].group_day;
    expect(u1Locked.unlocked).toBe(false);
    expect(u1Locked.leaderboard).toEqual([]);
    const kabirLocked = u1Locked.members.find((m) => m.user_id === U2)!;
    expect(kabirLocked.tasks[0].title).toBe("Kabir Task");
    expect(kabirLocked.tasks[0].earned_marks).toBeNull();

    // U1 submits 50 -> unlocked! Kabir & Maya tie for rank 1, U1 is rank 3 with is_me = true
    await asUser(U1, () =>
      db.query(`select public.save_scores('2027-01-10', $1::jsonb, true, $2)`, [
        JSON.stringify({ [p1.tasks[0].id]: 50 }),
        now,
      ])
    );

    const u1Unlocked = (
      await asUser(U1, () =>
        db.query<{ group_day: GroupDayOut }>(`select public.group_day($1, '2027-01-10', $2)`, [gid, now])
      )
    ).rows[0].group_day;
    expect(u1Unlocked.unlocked).toBe(true);
    expect(u1Unlocked.leaderboard).toEqual([
      { user_id: U2, display_name: "Kabir", score: 75, rank: 1, is_me: false },
      { user_id: U3, display_name: "Maya", score: 75, rank: 1, is_me: false },
      { user_id: U1, display_name: "Aisha", score: 50, rank: 3, is_me: true },
    ]);

    const pings = await db.query<{ cnt: string }>(
      `select count(*)::text as cnt from public.group_pings where group_id = $1 and ping_date = '2027-01-10' and event_type = 'score_updated'`,
      [gid]
    );
    expect(pings.rows[0].cnt).toBe("3");
  });

  it("13. enforces time-zone noon deadlines and marks group_day final once all deadlines pass", async () => {
    // Asia/Kolkata is UTC+05:30; noon Jan 11 IST = 06:30 UTC Jan 11
    // UTC noon Jan 11 = 12:00 UTC Jan 11
    await createUser(U1, "ist@example.com", "IST User", "Asia/Kolkata");
    await createUser(U2, "utc@example.com", "UTC User", "UTC");

    const gid = (
      await asUser(U1, () =>
        db.query<{ id: string }>(`select id from public.create_group('Global', 'UTC')`)
      )
    ).rows[0].id;
    const inv = (
      await asUser(U1, () =>
        db.query<{ id: string }>(`select id from public.invite_to_group($1, 'utc@example.com')`, [gid])
      )
    ).rows[0].id;
    await asUser(U2, () => db.query(`select public.respond_invite($1, true)`, [inv]));

    const p1 = (
      await asUser(U1, () =>
        db.query<{ save_plan: PlanOut }>(
          `select public.save_plan('2027-01-10', '[{"title":"IST","assigned_marks":100}]'::jsonb, true, '2027-01-10T04:00:00Z')`
        )
      )
    ).rows[0].save_plan;

    // 06:29 UTC Jan 11 = 11:59 IST -> allowed!
    await asUser(U1, () =>
      db.query(`select public.save_scores('2027-01-10', $1::jsonb, true, '2027-01-11T06:29:00Z')`, [
        JSON.stringify({ [p1.tasks[0].id]: 90 }),
      ])
    );

    // 06:31 UTC Jan 11 = 12:01 IST -> locked!
    await expect(
      asUser(U1, () =>
        db.query(`select public.save_scores('2027-01-10', $1::jsonb, true, '2027-01-11T06:31:00Z')`, [
          JSON.stringify({ [p1.tasks[0].id]: 95 }),
        ])
      )
    ).rejects.toThrow(/deadline/);

    // At 07:00 UTC Jan 11, IST deadline passed but UTC deadline (12:00 UTC) has NOT -> final = false
    const notFinal = (
      await asUser(U1, () =>
        db.query<{ group_day: GroupDayOut }>(
          `select public.group_day($1, '2027-01-10', '2027-01-11T07:00:00Z')`,
          [gid]
        )
      )
    ).rows[0].group_day;
    expect(notFinal.final).toBe(false);

    // At 12:00 UTC Jan 11, ALL deadlines passed -> final = true, U2 marked missed
    const isFinal = (
      await asUser(U1, () =>
        db.query<{ group_day: GroupDayOut }>(
          `select public.group_day($1, '2027-01-10', '2027-01-11T12:00:00Z')`,
          [gid]
        )
      )
    ).rows[0].group_day;
    expect(isFinal.final).toBe(true);
    expect(isFinal.members.find((m) => m.user_id === U2)!.status).toBe("missed");
  });

  it("14. deduplicates & resolves reminders, marks read, notifies joins, and deletes account cleanly", async () => {
    await createUser(U1, "aisha@example.com", "Aisha", "UTC");
    await createUser(U2, "kabir@example.com", "Kabir", "UTC");
    const now = "2027-01-10T09:00:00Z";

    // Finalize today, leave tomorrow empty -> creates score_today & plan_tomorrow
    const pToday = (
      await asUser(U1, () =>
        db.query<{ save_plan: PlanOut }>(
          `select public.save_plan('2027-01-10', '[{"title":"Today","assigned_marks":100}]'::jsonb, true, $1)`,
          [now]
        )
      )
    ).rows[0].save_plan;

    await asUser(U1, () => db.query(`select public.sync_me($1)`, [now]));
    await asUser(U1, () => db.query(`select public.sync_me($1)`, [now]));

    const notifs = await db.query<{ id: string; notif_type: string; resolved_at: string | null }>(
      `select id, notif_type, resolved_at from public.notifications where user_id = $1 order by notif_type`,
      [U1]
    );
    expect(notifs.rows.map((n) => n.notif_type)).toEqual(["plan_tomorrow", "score_today"]);

    // Mark plan_tomorrow as read
    await asUser(U1, () => db.query(`select public.mark_read($1)`, [notifs.rows[0].id]));
    const readCheck = await db.query<{ read_at: string | null }>(
      `select read_at from public.notifications where id = $1`,
      [notifs.rows[0].id]
    );
    expect(readCheck.rows[0].read_at).not.toBeNull();

    // Completing score resolves score_today
    await asUser(U1, () =>
      db.query(`select public.save_scores('2027-01-10', $1::jsonb, true, $2)`, [
        JSON.stringify({ [pToday.tasks[0].id]: 100 }),
        now,
      ])
    );
    const resolved = await db.query<{ resolved_at: string | null }>(
      `select resolved_at from public.notifications where id = $1`,
      [notifs.rows[1].id]
    );
    expect(resolved.rows[0].resolved_at).not.toBeNull();

    // Group invite + accept notifies U1
    const gid = (
      await asUser(U1, () =>
        db.query<{ id: string }>(`select id from public.create_group('Crew', 'UTC')`)
      )
    ).rows[0].id;
    const inv = (
      await asUser(U1, () =>
        db.query<{ id: string }>(`select id from public.invite_to_group($1, 'kabir@example.com')`, [gid])
      )
    ).rows[0].id;
    await asUser(U2, () => db.query(`select public.respond_invite($1, true)`, [inv]));

    const joinNotif = await db.query<{ notif_type: string }>(
      `select notif_type from public.notifications where user_id = $1 and notif_type = 'group_member_joined'`,
      [U1]
    );
    expect(joinNotif.rows).toHaveLength(1);

    // Leave group and delete account cascade cleanly
    await asUser(U2, () => db.query(`select public.leave_group($1)`, [gid]));
    await asUser(U2, () => db.query(`select public.delete_account()`));
    const gone = await db.query<{ cnt: string }>(
      `select count(*)::text as cnt from public.profiles where id = $1`,
      [U2]
    );
    expect(gone.rows[0].cnt).toBe("0");
  });
});


"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, Coins, Flame, Mountain } from "lucide-react";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatLocalDate } from "@/lib/timezones";
import type {
  DailyOutcomeRow,
  DailyPlanRow,
  NotificationRow,
  ProfileRow,
  StreakRow,
  TaskRow,
} from "@/lib/types";

type SevenDayPoint = {
  date: string;
  label: string;
  score: number | null;
  status: string;
};

export default function DashboardPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [streak, setStreak] = useState<StreakRow | null>(null);
  const [today, setToday] = useState("");
  const [tomorrow, setTomorrow] = useState("");
  const [hasAnyPlan, setHasAnyPlan] = useState(true);
  const [todayPlan, setTodayPlan] = useState<DailyPlanRow | null>(null);
  const [todayTasks, setTodayTasks] = useState<TaskRow[]>([]);
  const [sevenDays, setSevenDays] = useState<SevenDayPoint[]>([]);
  const [reminders, setReminders] = useState<NotificationRow[]>([]);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const supabase = createClient();
        const { data: userData, error: userErr } = await supabase.auth.getUser();
        if (userErr || !userData.user) {
          router.push("/login?next=/dashboard");
          return;
        }
        const uid = userData.user.id;

        // Sync overdue days, streaks, and reminders before loading metrics.
        await supabase.rpc("sync_me");

        const [profRes, streakRes, countRes] = await Promise.all([
          supabase
            .from("profiles")
            .select("id, display_name, time_zone, coin_balance")
            .eq("id", uid)
            .single<ProfileRow>(),
          supabase
            .from("streaks")
            .select(
              "user_id, tracking_start_date, current_streak, longest_streak, last_evaluated_date"
            )
            .eq("user_id", uid)
            .maybeSingle<StreakRow>(),
          supabase
            .from("daily_plans")
            .select("id", { count: "exact", head: true })
            .eq("user_id", uid),
        ]);

        if (profRes.error) {
          if (active) setError(profRes.error.message);
          return;
        }
        if (!active) return;

        const prof = profRes.data;
        const localToday = formatLocalDate(prof.time_zone, 0);
        const localTomorrow = formatLocalDate(prof.time_zone, 1);
        const startDay = formatLocalDate(prof.time_zone, -6);

        const [todayPlanRes, outcomesRes, notifRes] = await Promise.all([
          supabase
            .from("daily_plans")
            .select("*")
            .eq("user_id", uid)
            .eq("plan_date", localToday)
            .maybeSingle<DailyPlanRow>(),
          supabase
            .from("daily_outcomes")
            .select(
              "outcome_date, outcome, score, reward_coins, deducted_coins, streak_before, streak_after"
            )
            .eq("user_id", uid)
            .gte("outcome_date", startDay)
            .lte("outcome_date", localToday)
            .order("outcome_date", { ascending: true }),
          supabase
            .from("notifications")
            .select(
              "id, notif_type, ref_date, group_id, invite_id, title, body, href, read_at, resolved_at, created_at"
            )
            .eq("user_id", uid)
            .is("resolved_at", null)
            .order("created_at", { ascending: false })
            .limit(5),
        ]);

        if (!active) return;

        let loadedTasks: TaskRow[] = [];
        if (todayPlanRes.data) {
          const { data: tRows } = await supabase
            .from("tasks")
            .select("id, plan_id, position, title, assigned_marks, earned_marks")
            .eq("plan_id", todayPlanRes.data.id)
            .order("position", { ascending: true });
          loadedTasks = (tRows ?? []) as TaskRow[];
        }

        const outcomeMap = new Map<string, DailyOutcomeRow>();
        for (const row of (outcomesRes.data ?? []) as DailyOutcomeRow[]) {
          outcomeMap.set(row.outcome_date, row);
        }

        const points: SevenDayPoint[] = [];
        for (let offset = -6; offset <= 0; offset += 1) {
          const d = formatLocalDate(prof.time_zone, offset);
          const out = outcomeMap.get(d);
          const [, mm, dd] = d.split("-");
          points.push({
            date: d,
            label: `${mm}/${dd}`,
            score: out?.score ?? null,
            status: out?.outcome ?? "none",
          });
        }

        setProfile(prof);
        setStreak(streakRes.data ?? null);
        setToday(localToday);
        setTomorrow(localTomorrow);
        setHasAnyPlan((countRes.count ?? 0) > 0);
        setTodayPlan(todayPlanRes.data ?? null);
        setTodayTasks(loadedTasks);
        setSevenDays(points);
        setReminders((notifRes.data ?? []) as NotificationRow[]);
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Could not load dashboard."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [router]);

  const statusBadge = !todayPlan
    ? { label: "No plan yet", cls: "pill bubble sky text-sm" }
    : todayPlan.status === "draft"
      ? { label: "Draft plan (private)", cls: "pill bubble gold text-sm" }
      : todayPlan.score_status === "submitted"
        ? { label: "Submitted", cls: "pill bubble moss text-sm" }
        : todayPlan.score_status === "draft"
          ? { label: "Score draft", cls: "pill bubble gold text-sm" }
          : todayPlan.score_status === "missed"
            ? { label: "Missed", cls: "pill bubble flame text-sm" }
            : { label: "Pending score", cls: "pill bubble sky text-sm" };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="carved text-[38px] sm:text-[46px]">
            {profile ? `Hi, ${profile.display_name}` : "Dashboard"}
          </h1>
          <p className="mt-1 inline-block rounded-full border-2 border-ink bg-parchment-light/95 px-3 py-0.5 text-sm font-bold text-[#6e3f1c]">
            {today ? `Today: ${today} (${profile?.time_zone})` : "Loading today..."}
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <Link
            href={today ? `/score?date=${today}` : "/score"}
            className="bubble moss climb-btn"
          >
            Score today
          </Link>
          <Link
            href={tomorrow ? `/planner?date=${tomorrow}` : "/planner"}
            className="bubble gold climb-btn"
          >
            Plan tomorrow
          </Link>
        </div>
      </header>

      {error ? (
        <p
          role="alert"
          className="rounded-[var(--r-m)] border-[3px] border-ink bg-[#ffdddd] px-4 py-3 text-sm font-bold text-[#6e0f0f] shadow-[0_4px_0_#26160a]"
        >
          {error}
        </p>
      ) : null}

      {loading ? (
        <p className="panel rounded-[var(--r-l)] p-6 text-sm font-semibold">
          Loading village dashboard...
        </p>
      ) : (
        <>
          {/* Getting started card for brand-new users */}
          {!hasAnyPlan ? (
            <section className="coc-wood-frame p-3 sm:p-4">
              <div className="panel rounded-[var(--r-m)] p-6">
                <div className="coc-ribbon">
                  <h2 className="text-[24px]">Welcome to CLIMB!</h2>
                </div>
                <p className="mt-3 max-w-[60ch] text-sm font-semibold text-[#6e3f1c]">
                  Create your first 100-mark plan for today (or tomorrow). Streak
                  tracking begins on the date of your first finalized plan.
                </p>
                <div className="mt-4 flex flex-wrap gap-3">
                  <Link
                    href={`/planner?date=${today}`}
                    className="bubble gold climb-btn"
                  >
                    Plan today
                  </Link>
                  <Link
                    href={`/planner?date=${tomorrow}`}
                    className="bubble moss climb-btn"
                  >
                    Plan tomorrow
                  </Link>
                </div>
              </div>
            </section>
          ) : null}

          {/* Stats row */}
          <section className="flex flex-wrap gap-3" aria-label="Rewards summary">
            <div className="pill bubble gold inline-flex items-center gap-2">
              <Coins className="size-5" aria-hidden="true" />
              <span>{profile?.coin_balance ?? 0} coins</span>
            </div>
            <div className="pill bubble flame inline-flex items-center gap-2">
              <Flame className="size-5" aria-hidden="true" />
              <span>{streak?.current_streak ?? 0} day streak</span>
            </div>
            <div className="pill bubble sky inline-flex items-center gap-2">
              <Mountain className="size-5" aria-hidden="true" />
              <span>Best: {streak?.longest_streak ?? 0} days</span>
            </div>
          </section>

          {/* Today's tasks */}
          <section className="panel rounded-[var(--r-l)] p-5 sm:p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[24px]">Today&apos;s tasks</h2>
              <span className={statusBadge.cls}>{statusBadge.label}</span>
            </div>

            {todayTasks.length === 0 ? (
              <div className="rounded-[var(--r-m)] border-[3px] border-dashed border-ink p-5 text-center">
                <p className="text-sm font-semibold text-muted-foreground">
                  No tasks planned for today yet.
                </p>
                <Link
                  href={`/planner?date=${today}`}
                  className="bubble grape climb-btn mt-3"
                >
                  Open planner
                </Link>
              </div>
            ) : (
              <ul className="space-y-3">
                {todayTasks.map((task) => (
                  <li
                    key={task.id}
                    className="flex items-center justify-between gap-3 rounded-[var(--r-m)] border-[3px] border-ink bg-background px-4 py-3"
                  >
                    <span className="font-extrabold">{task.title}</span>
                    <span className="pill bubble grape text-sm">
                      {task.earned_marks !== null
                        ? `${task.earned_marks}/${task.assigned_marks}`
                        : task.assigned_marks}
                    </span>
                  </li>
                ))}
              </ul>
            )}

            {todayPlan?.status === "finalized" &&
            todayPlan.total_earned !== null ? (
              <p className="mt-4 text-sm font-extrabold">
                Total: {todayPlan.total_earned}/100
              </p>
            ) : null}
          </section>

          {/* Seven-day score chart */}
          <section className="panel rounded-[var(--r-l)] p-5 sm:p-6">
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-[24px]">Last 7 days</h2>
              <span className="text-xs font-extrabold text-muted-foreground">
                Dashed line = 21-mark streak threshold
              </span>
            </div>

            <div className="relative pt-2">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 border-t-[3px] border-dashed border-flame"
                style={{ bottom: "calc(21% + 28px)" }}
              />

              <div className="grid grid-cols-7 gap-2">
                {sevenDays.map((day) => {
                  const pct = day.score !== null ? Math.min(100, day.score) : 0;
                  const barColor =
                    day.score === null
                      ? "bg-muted"
                      : day.score >= 21
                        ? "bg-moss"
                        : "bg-flame";
                  return (
                    <div
                      key={day.date}
                      className="flex flex-col items-center gap-1.5"
                    >
                      <span className="text-xs font-extrabold">
                        {day.score !== null ? day.score : "—"}
                      </span>
                      <div className="flex h-[140px] w-full max-w-[44px] items-end overflow-hidden rounded-[var(--r-s)] border-[3px] border-ink bg-background">
                        <div
                          className={`w-full transition-all ${barColor}`}
                          style={{ height: `${pct}%` }}
                        />
                      </div>
                      <span className="text-[11px] font-extrabold text-muted-foreground">
                        {day.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <table className="visually-hidden">
              <caption>Seven-day daily scores</caption>
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Score</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {sevenDays.map((day) => (
                  <tr key={day.date}>
                    <th scope="row">{day.date}</th>
                    <td>{day.score !== null ? `${day.score}/100` : "No score"}</td>
                    <td>{day.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          {/* Pending reminders */}
          <section className="panel rounded-[var(--r-l)] p-5 sm:p-6">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-[24px]">
                <Bell className="size-5" aria-hidden="true" />
                Pending reminders
              </h2>
              <Link href="/notifications" className="text-sm font-extrabold underline">
                View all
              </Link>
            </div>

            {reminders.length === 0 ? (
              <p className="text-sm font-semibold text-muted-foreground">
                You&apos;re all caught up! No pending reminders.
              </p>
            ) : (
              <ul className="space-y-2">
                {reminders.map((rem) => (
                  <li key={rem.id}>
                    <Link
                      href={rem.href}
                      className="flex flex-col rounded-[var(--r-m)] border-[3px] border-ink bg-background p-3 no-underline hover:bg-muted"
                    >
                      <span className="font-extrabold">{rem.title}</span>
                      <span className="text-sm font-semibold text-muted-foreground">
                        {rem.body}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}

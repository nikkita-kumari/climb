"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bell,
  ChevronRight,
  Coins,
  Compass,
  Flame,
  Mountain,
  Trophy,
} from "lucide-react";
import { useEffect, useState } from "react";
import { DayCountdown } from "@/components/day-countdown";
import {
  EmptyState,
  GameCard,
  PageHeader,
  ProgressMeter,
  StatChip,
  StatusBadge,
} from "@/components/game-ui";
import { createClient } from "@/lib/supabase/client";
import { formatGmtOffset, formatLocalDate } from "@/lib/timezones";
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

        await supabase.rpc("sync_me");

        const [profRes, streakRes] = await Promise.all([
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
            .limit(4),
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

  const anyScoredDay = sevenDays.some((d) => d.score !== null);
  const scoredTasksCount = todayTasks.filter(
    (t) => t.earned_marks !== null
  ).length;
  const isTodaySubmitted = todayPlan?.score_status === "submitted";
  const isTodayFinalized = todayPlan?.status === "finalized";
  const isTodayDraft = todayPlan?.status === "draft";

  const statusMeta = !todayPlan
    ? { label: "No plan", tone: "neutral" as const }
    : isTodayDraft
      ? { label: "Draft", tone: "warning" as const }
      : isTodaySubmitted
        ? { label: "Completed", tone: "success" as const }
        : todayPlan.score_status === "draft"
          ? { label: "Scoring draft", tone: "warning" as const }
          : todayPlan.score_status === "missed"
            ? { label: "Missed", tone: "danger" as const }
            : { label: "In progress", tone: "info" as const };

  return (
    <div className="space-y-5">
      <PageHeader
        meta={
          today && profile
            ? `${today} · ${formatGmtOffset(profile.time_zone)}`
            : undefined
        }
        title={profile ? `Hi, ${profile.display_name}` : "Home"}
        subtitle={
          isTodaySubmitted
            ? "Great work today. Keep the climb going tomorrow."
            : isTodayFinalized
              ? "Complete your tasks, then record your score."
              : "Plan 100 points and build your daily streak."
        }
      />

      {error ? (
        <p role="alert" className="alert alert-error">
          {error}
        </p>
      ) : null}

      {loading ? (
        <GameCard>
          <p className="text-sm font-medium text-muted-foreground">
            Loading your day...
          </p>
        </GameCard>
      ) : (
        <>
          {/* Compact non-interactive HUD stat row */}
          <div className="flex flex-wrap gap-2.5" aria-label="Your stats">
            <StatChip
              tone="gold"
              icon={<Coins className="size-4" />}
              label="Coins"
              value={profile?.coin_balance ?? 0}
            />
            <StatChip
              tone="green"
              icon={<Flame className="size-4" />}
              label="Streak"
              value={`${streak?.current_streak ?? 0}d`}
            />
            <StatChip
              tone="blue"
              icon={<Trophy className="size-4" />}
              label="Best"
              value={`${streak?.longest_streak ?? 0}d`}
            />
            {profile ? <DayCountdown timeZone={profile.time_zone} /> : null}
          </div>

          {/* Single contextual primary focus card */}
          <GameCard variant="featured">
            {!todayPlan ? (
              <EmptyState
                icon={<Compass className="size-6" />}
                title="Ready to climb?"
                description="Create your first 100-point plan for today to start earning coins and building your streak."
                action={
                  <div className="flex flex-wrap justify-center gap-2.5">
                    <Link
                      href={`/planner?date=${today}`}
                      className="btn btn-primary"
                    >
                      Create today&apos;s plan
                    </Link>
                    <Link
                      href={`/planner?date=${tomorrow}`}
                      className="btn btn-secondary"
                    >
                      Plan tomorrow
                    </Link>
                  </div>
                }
              />
            ) : isTodayDraft ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="section-title">Today&apos;s draft</h2>
                    <p className="mt-0.5 text-sm font-medium text-muted-foreground">
                      Finish allocating your 100 points to lock in today&apos;s
                      tasks.
                    </p>
                  </div>
                  <StatusBadge tone={statusMeta.tone}>
                    {statusMeta.label}
                  </StatusBadge>
                </div>

                <div>
                  <div className="mb-1.5 flex items-baseline justify-between text-sm">
                    <span className="font-bold text-espresso">
                      {todayPlan.total_assigned} / 100 points allocated
                    </span>
                    <span className="text-xs font-semibold text-muted-foreground">
                      {100 - todayPlan.total_assigned} left
                    </span>
                  </div>
                  <ProgressMeter
                    label="Points allocated"
                    value={todayPlan.total_assigned}
                    tone="gold"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <Link
                    href={`/planner?date=${today}`}
                    className="btn btn-primary"
                  >
                    Finish plan
                  </Link>
                  <Link
                    href={`/planner?date=${tomorrow}`}
                    className="btn btn-tertiary btn-sm"
                  >
                    Plan tomorrow
                  </Link>
                </div>
              </div>
            ) : isTodaySubmitted ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="section-title">Today complete</h2>
                      <StatusBadge tone="success">Completed</StatusBadge>
                    </div>
                    <p className="mt-1 text-sm font-medium text-muted-foreground">
                      Final score:{" "}
                      <strong className="text-espresso">
                        {todayPlan.total_earned ?? 0} / 100
                      </strong>
                      {(todayPlan.total_earned ?? 0) >= 21
                        ? " · Streak safe!"
                        : " · Below 21-point streak goal."}
                    </p>
                  </div>
                  <span className="num text-[32px] text-espresso">
                    {todayPlan.total_earned ?? 0}
                    <span className="text-[16px] text-muted-foreground">
                      /100
                    </span>
                  </span>
                </div>

                <ProgressMeter
                  label="Today's score"
                  value={todayPlan.total_earned ?? 0}
                  threshold={21}
                  tone={(todayPlan.total_earned ?? 0) >= 21 ? "green" : "warning"}
                />

                <ul className="divide-y divide-border/20">
                  {todayTasks.map((task) => (
                    <li
                      key={task.id}
                      className="flex items-center justify-between gap-3 py-2 text-sm"
                    >
                      <span className="font-semibold text-espresso">
                        {task.title}
                      </span>
                      <span className="num text-sm text-muted-foreground">
                        {task.earned_marks ?? 0}/{task.assigned_marks}
                      </span>
                    </li>
                  ))}
                </ul>

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <Link
                    href={`/planner?date=${tomorrow}`}
                    className="btn btn-primary"
                  >
                    Plan tomorrow
                  </Link>
                  <Link
                    href={`/score?date=${today}`}
                    className="btn btn-secondary btn-sm"
                  >
                    Edit scores
                  </Link>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="section-title">Today&apos;s tasks</h2>
                      <StatusBadge tone={statusMeta.tone}>
                        {statusMeta.label}
                      </StatusBadge>
                    </div>
                    <p className="mt-0.5 text-sm font-medium text-muted-foreground">
                      {scoredTasksCount} of {todayTasks.length} tasks scored ·{" "}
                      {todayPlan.total_earned ?? 0} / 100 pts recorded
                    </p>
                  </div>
                </div>

                <ProgressMeter
                  label="Today's scoring progress"
                  value={todayPlan.total_earned ?? 0}
                  threshold={21}
                  tone={
                    (todayPlan.total_earned ?? 0) >= 21 ? "green" : "gold"
                  }
                />

                <ul className="divide-y divide-border/20">
                  {todayTasks.map((task) => (
                    <li
                      key={task.id}
                      className="flex items-center justify-between gap-3 py-2 text-sm"
                    >
                      <span className="font-semibold text-espresso">
                        {task.title}
                      </span>
                      <span className="num shrink-0 text-sm text-muted-foreground">
                        {task.earned_marks !== null
                          ? `${task.earned_marks}/${task.assigned_marks}`
                          : `${task.assigned_marks} pts`}
                      </span>
                    </li>
                  ))}
                </ul>

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <Link
                    href={`/score?date=${today}`}
                    className="btn btn-primary"
                  >
                    Score today&apos;s tasks
                  </Link>
                  <Link
                    href={`/planner?date=${tomorrow}`}
                    className="btn btn-secondary btn-sm"
                  >
                    Plan tomorrow
                  </Link>
                </div>
              </div>
            )}
          </GameCard>

          {/* Compact Last 7 Days progress chart */}
          <GameCard>
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="section-title">Last 7 days</h2>
              <span className="text-xs font-semibold text-muted-foreground">
                Dashed line: 21-pt streak goal
              </span>
            </div>

            {!anyScoredDay ? (
              <div className="flex items-center gap-3 py-2">
                <Mountain
                  className="size-8 shrink-0 text-muted-foreground/70"
                  aria-hidden="true"
                />
                <p className="text-sm font-medium text-muted-foreground">
                  No scores recorded yet. Submit your first day to start filling
                  your climb chart.
                </p>
              </div>
            ) : (
              <div className="relative pt-1">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 border-t-2 border-dashed border-[#c98b1e]/70"
                  style={{ bottom: "calc(21% + 22px)" }}
                />

                <div className="grid grid-cols-7 gap-1.5 sm:gap-2.5">
                  {sevenDays.map((day) => {
                    const pct = day.score !== null ? Math.min(100, day.score) : 0;
                    const barColor =
                      day.score === null
                        ? "bg-transparent"
                        : day.score >= 21
                          ? "bg-gradient-to-b from-[#7be84b] to-[#3ca81d]"
                          : "bg-gradient-to-b from-[#f07651] to-[#cf4127]";
                    return (
                      <div
                        key={day.date}
                        className="flex flex-col items-center gap-1"
                      >
                        <span className="num text-[12px] text-espresso">
                          {day.score !== null ? day.score : "–"}
                        </span>
                        <div className="flex h-[96px] w-full max-w-[38px] items-end overflow-hidden rounded-[8px] border-[1.5px] border-border-soft bg-[var(--track-empty)]">
                          {pct > 0 ? (
                            <div
                              className={`w-full transition-all duration-300 ${barColor}`}
                              style={{ height: `${pct}%` }}
                            />
                          ) : null}
                        </div>
                        <span className="text-[11px] font-semibold text-muted-foreground">
                          {day.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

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
                    <td>
                      {day.score !== null ? `${day.score}/100` : "No score"}
                    </td>
                    <td>{day.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </GameCard>

          {/* Pending reminders (lightweight flat rows) */}
          <GameCard>
            <div className="mb-2 flex items-center justify-between gap-2">
              <h2 className="section-title flex items-center gap-2">
                <Bell className="size-4 text-muted-foreground" aria-hidden="true" />
                Reminders
              </h2>
              <Link
                href="/notifications"
                className="text-xs font-bold text-muted-foreground hover:text-espresso hover:underline"
              >
                View all
              </Link>
            </div>

            {reminders.length === 0 ? (
              <p className="text-sm font-medium text-muted-foreground">
                You&apos;re all caught up.
              </p>
            ) : (
              <ul className="divide-y divide-border/20">
                {reminders.map((rem) => (
                  <li key={rem.id}>
                    <Link
                      href={rem.href}
                      className="flex items-center justify-between gap-3 py-2.5 no-underline transition-colors hover:text-espresso"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-espresso">
                          {rem.title}
                        </p>
                        <p className="truncate text-xs font-medium text-muted-foreground">
                          {rem.body}
                        </p>
                      </div>
                      <ChevronRight
                        className="size-4 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </GameCard>
        </>
      )}
    </div>
  );
}

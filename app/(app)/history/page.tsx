"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type {
  CoinTransactionRow,
  DailyOutcomeRow,
  DailyPlanRow,
  TaskRow,
} from "@/lib/types";

const PAGE_SIZE = 10;

type HistoryEntry = {
  date: string;
  plan: DailyPlanRow | null;
  tasks: TaskRow[];
  outcome: DailyOutcomeRow | null;
  transactions: CoinTransactionRow[];
};

export default function HistoryPage() {
  const router = useRouter();
  const [userId, setUserId] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [totalDates, setTotalDates] = useState(0);
  const [entries, setEntries] = useState<HistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadPage = useCallback(async (uid: string, pageIndex: number) => {
    setLoading(true);
    setError(null);
    try {
      const supabase = createClient();

      // Fetch distinct dates from both daily_plans and daily_outcomes.
      const [plansRes, outcomesRes] = await Promise.all([
        supabase
          .from("daily_plans")
          .select("*")
          .eq("user_id", uid)
          .order("plan_date", { ascending: false }),
        supabase
          .from("daily_outcomes")
          .select(
            "outcome_date, outcome, score, reward_coins, deducted_coins, streak_before, streak_after"
          )
          .eq("user_id", uid)
          .order("outcome_date", { ascending: false }),
      ]);

      if (plansRes.error) {
        setError(plansRes.error.message);
        return;
      }
      if (outcomesRes.error) {
        setError(outcomesRes.error.message);
        return;
      }

      const planMap = new Map<string, DailyPlanRow>();
      const dateSet = new Set<string>();
      for (const p of (plansRes.data ?? []) as DailyPlanRow[]) {
        planMap.set(p.plan_date, p);
        dateSet.add(p.plan_date);
      }

      const outcomeMap = new Map<string, DailyOutcomeRow>();
      for (const o of (outcomesRes.data ?? []) as DailyOutcomeRow[]) {
        outcomeMap.set(o.outcome_date, o);
        dateSet.add(o.outcome_date);
      }

      const allDates = Array.from(dateSet).sort((a, b) => b.localeCompare(a));
      setTotalDates(allDates.length);

      const slice = allDates.slice(
        pageIndex * PAGE_SIZE,
        (pageIndex + 1) * PAGE_SIZE
      );
      if (slice.length === 0) {
        setEntries([]);
        return;
      }

      const planIds = slice
        .map((d) => planMap.get(d)?.id)
        .filter((id): id is string => Boolean(id));

      const [tasksRes, txRes] = await Promise.all([
        planIds.length > 0
          ? supabase
              .from("tasks")
              .select(
                "id, plan_id, position, title, assigned_marks, earned_marks"
              )
              .in("plan_id", planIds)
              .order("position", { ascending: true })
          : Promise.resolve({ data: [] as TaskRow[], error: null }),
        supabase
          .from("coin_transactions")
          .select("id, plan_date, tx_type, ref_kind, amount, note, created_at")
          .eq("user_id", uid)
          .in("plan_date", slice)
          .order("created_at", { ascending: true }),
      ]);

      if (tasksRes.error) {
        setError(tasksRes.error.message);
        return;
      }
      if (txRes.error) {
        setError(txRes.error.message);
        return;
      }

      const tasksByPlan = new Map<string, TaskRow[]>();
      for (const t of (tasksRes.data ?? []) as TaskRow[]) {
        const list = tasksByPlan.get(t.plan_id) ?? [];
        list.push(t);
        tasksByPlan.set(t.plan_id, list);
      }

      const txByDate = new Map<string, CoinTransactionRow[]>();
      for (const tx of (txRes.data ?? []) as CoinTransactionRow[]) {
        const list = txByDate.get(tx.plan_date) ?? [];
        list.push(tx);
        txByDate.set(tx.plan_date, list);
      }

      setEntries(
        slice.map((d) => {
          const plan = planMap.get(d) ?? null;
          return {
            date: d,
            plan,
            tasks: plan ? tasksByPlan.get(plan.id) ?? [] : [],
            outcome: outcomeMap.get(d) ?? null,
            transactions: txByDate.get(d) ?? [],
          };
        })
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load history.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      const supabase = createClient();
      const { data, error: userErr } = await supabase.auth.getUser();
      if (userErr || !data.user) {
        router.push("/login?next=/history");
        return;
      }
      if (!active) return;
      setUserId(data.user.id);
      await loadPage(data.user.id, 0);
    }

    void init();
    return () => {
      active = false;
    };
  }, [loadPage, router]);

  async function changePage(nextPage: number) {
    if (!userId) return;
    setPage(nextPage);
    await loadPage(userId, nextPage);
  }

  const totalPages = Math.max(1, Math.ceil(totalDates / PAGE_SIZE));

  function badgeFor(entry: HistoryEntry): { label: string; cls: string } {
    if (entry.plan?.status === "draft") {
      return { label: "Unsubmitted draft", cls: "pill bubble gold text-xs" };
    }
    if (entry.outcome?.outcome === "missed" || entry.plan?.score_status === "missed") {
      return { label: "Missed", cls: "pill bubble flame text-xs" };
    }
    if (entry.plan?.score_status === "submitted") {
      return { label: "Submitted", cls: "pill bubble moss text-xs" };
    }
    if (entry.plan?.score_status === "draft") {
      return { label: "Unsubmitted score draft", cls: "pill bubble gold text-xs" };
    }
    return { label: "Pending", cls: "pill bubble sky text-xs" };
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="carved text-[38px] sm:text-[46px]">History</h1>
        <p className="mt-1 inline-block rounded-full border-2 border-ink bg-parchment-light/95 px-3 py-0.5 text-sm font-bold text-[#6e3f1c]">
          Newest first — open any date to inspect tasks, marks, rewards,
          corrections, and deductions.
        </p>
      </header>

      {error ? (
        <p
          role="alert"
          className="rounded-[var(--r-m)] border-[3px] border-ink bg-[#ffdddd] px-4 py-3 text-sm font-bold text-[#6e0f0f]"
        >
          {error}
        </p>
      ) : null}

      {loading ? (
        <p className="panel rounded-[var(--r-l)] p-6 text-sm font-semibold">
          Loading history...
        </p>
      ) : entries.length === 0 ? (
        <section className="panel rounded-[var(--r-l)] p-6 text-center">
          <p className="font-extrabold">No history yet</p>
          <p className="mt-1 text-sm font-semibold text-muted-foreground">
            Your plans, scores, and coin transactions will show up here.
          </p>
        </section>
      ) : (
        <div className="space-y-4">
          {entries.map((entry) => {
            const badge = badgeFor(entry);
            const totalText =
              entry.plan?.score_status === "submitted" &&
              entry.plan.total_earned !== null
                ? `${entry.plan.total_earned}/100`
                : entry.outcome?.score !== null &&
                    entry.outcome?.score !== undefined
                  ? `${entry.outcome.score}/100`
                  : "—";

            return (
              <details
                key={entry.date}
                className="panel rounded-[var(--r-l)] p-4 sm:p-5"
              >
                <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="num text-[24px]">{entry.date}</span>
                    <span className={badge.cls}>{badge.label}</span>
                  </div>
                  <span className="num text-[26px]">{totalText}</span>
                </summary>

                <div className="mt-4 space-y-4 border-t-[3px] border-ink pt-4">
                  <div>
                    <h2 className="text-[18px]">Tasks</h2>
                    {entry.tasks.length === 0 ? (
                      <p className="mt-1 text-sm font-semibold text-muted-foreground">
                        No finalized tasks recorded for this date.
                      </p>
                    ) : (
                      <ul className="mt-2 space-y-2">
                        {entry.tasks.map((t) => (
                          <li
                            key={t.id}
                            className="flex items-center justify-between gap-2 rounded-[var(--r-s)] border-2 border-ink bg-background px-3 py-2 text-sm font-semibold"
                          >
                            <span>{t.title}</span>
                            <span className="font-extrabold">
                              {t.earned_marks !== null ? t.earned_marks : "—"}/
                              {t.assigned_marks}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div>
                    <h2 className="text-[18px]">Coins &amp; adjustments</h2>
                    {entry.transactions.length === 0 ? (
                      <p className="mt-1 text-sm font-semibold text-muted-foreground">
                        No coin transactions for this date.
                      </p>
                    ) : (
                      <ul className="mt-2 space-y-2">
                        {entry.transactions.map((tx) => (
                          <li
                            key={tx.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--r-s)] border-2 border-ink bg-background px-3 py-2 text-sm font-semibold"
                          >
                            <span>
                              <strong className="uppercase">{tx.tx_type}</strong>
                              {tx.note ? ` · ${tx.note}` : ""}
                            </span>
                            <span
                              className={
                                tx.amount < 0
                                  ? "font-extrabold text-flame"
                                  : "font-extrabold"
                              }
                            >
                              {tx.amount > 0 ? `+${tx.amount}` : tx.amount} coins
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </details>
            );
          })}

          {totalPages > 1 ? (
            <nav
              aria-label="History pagination"
              className="flex items-center justify-between gap-3 pt-2"
            >
              <button
                type="button"
                disabled={page === 0}
                onClick={() => changePage(page - 1)}
                className="bubble sky climb-btn"
              >
                Newer
              </button>
              <span className="text-sm font-extrabold">
                Page {page + 1} of {totalPages}
              </span>
              <button
                type="button"
                disabled={page + 1 >= totalPages}
                onClick={() => changePage(page + 1)}
                className="bubble sky climb-btn"
              >
                Older
              </button>
            </nav>
          ) : null}
        </div>
      )}
    </div>
  );
}

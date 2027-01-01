"use client";

import { useRouter } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { GameCard, PageHeader, StatusBadge, type BadgeTone } from "@/components/game-ui";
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

  function badgeFor(entry: HistoryEntry): { label: string; tone: BadgeTone } {
    if (entry.plan?.status === "draft") {
      return { label: "Draft", tone: "warning" };
    }
    if (
      entry.outcome?.outcome === "missed" ||
      entry.plan?.score_status === "missed"
    ) {
      return { label: "Missed", tone: "danger" };
    }
    if (entry.plan?.score_status === "submitted") {
      return { label: "Submitted", tone: "success" };
    }
    if (entry.plan?.score_status === "draft") {
      return { label: "Score draft", tone: "warning" };
    }
    return { label: "Pending", tone: "info" };
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="History"
        subtitle="Open any day to view tasks, scores, and coin adjustments."
      />

      {error ? (
        <p role="alert" className="alert alert-error">
          {error}
        </p>
      ) : null}

      {loading ? (
        <GameCard>
          <p className="text-sm font-medium text-muted-foreground">
            Loading history...
          </p>
        </GameCard>
      ) : entries.length === 0 ? (
        <GameCard>
          <p className="text-sm font-bold text-espresso">No history yet</p>
          <p className="mt-1 text-sm font-medium text-muted-foreground">
            Your plans, scores, and coin transactions will show up here.
          </p>
        </GameCard>
      ) : (
        <div className="space-y-2.5">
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
                className="panel group p-4"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="num text-[19px] text-espresso">
                      {entry.date}
                    </span>
                    <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="num text-[20px] text-espresso">
                      {totalText}
                    </span>
                    <ChevronDown
                      className="size-4 text-muted-foreground transition-transform group-open:rotate-180"
                      aria-hidden="true"
                    />
                  </div>
                </summary>

                <div className="mt-3.5 space-y-3 border-t border-border/25 pt-3.5">
                  <div>
                    <p className="mb-1.5 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                      Tasks
                    </p>
                    {entry.tasks.length === 0 ? (
                      <p className="text-sm text-muted-foreground">
                        No finalized tasks recorded.
                      </p>
                    ) : (
                      <ul className="divide-y divide-border/15">
                        {entry.tasks.map((t) => (
                          <li
                            key={t.id}
                            className="flex items-center justify-between gap-2 py-1.5 text-sm"
                          >
                            <span className="font-medium text-espresso">
                              {t.title}
                            </span>
                            <span className="num text-sm text-muted-foreground">
                              {t.earned_marks !== null ? t.earned_marks : "—"}/
                              {t.assigned_marks}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div>
                    <p className="mb-1.5 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                      Coins &amp; adjustments
                    </p>
                    {entry.transactions.length === 0 ? (
                      <p className="text-sm text-muted-foreground">
                        No coin transactions.
                      </p>
                    ) : (
                      <ul className="divide-y divide-border/15">
                        {entry.transactions.map((tx) => (
                          <li
                            key={tx.id}
                            className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-sm"
                          >
                            <span className="text-text-body">
                              <strong className="capitalize">
                                {tx.tx_type}
                              </strong>
                              {tx.note ? ` · ${tx.note}` : ""}
                            </span>
                            <span
                              className={
                                tx.amount < 0
                                  ? "num text-sm text-danger-text"
                                  : "num text-sm text-success-text"
                              }
                            >
                              {tx.amount > 0 ? `+${tx.amount}` : tx.amount}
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
                className="btn btn-secondary btn-sm"
              >
                Newer
              </button>
              <span className="text-xs font-bold text-[#fff8e2]">
                Page {page + 1} of {totalPages}
              </span>
              <button
                type="button"
                disabled={page + 1 >= totalPages}
                onClick={() => changePage(page + 1)}
                className="btn btn-secondary btn-sm"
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

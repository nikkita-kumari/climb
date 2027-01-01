"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ClipboardList, Lock } from "lucide-react";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  EmptyState,
  GameCard,
  PageHeader,
  ProgressMeter,
  StatusBadge,
} from "@/components/game-ui";
import { playGoldChime } from "@/lib/sound";
import { createClient } from "@/lib/supabase/client";
import { formatGmtOffset, formatLocalDate } from "@/lib/timezones";
import type {
  DailyPlanRow,
  PreviewScoresResult,
  ProfileRow,
  TaskRow,
} from "@/lib/types";

function getScoreDeadlineMs(planDate: string, timeZone: string): number {
  const [y, m, d] = planDate.split("-").map(Number);
  const nextUtc = new Date(Date.UTC(y, m - 1, d + 1, 12, 0, 0));

  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(nextUtc);

  const tzY = Number(parts.find((p) => p.type === "year")?.value);
  const tzM = Number(parts.find((p) => p.type === "month")?.value);
  const tzD = Number(parts.find((p) => p.type === "day")?.value);
  const tzH = Number(parts.find((p) => p.type === "hour")?.value) % 24;
  const tzMin = Number(parts.find((p) => p.type === "minute")?.value);
  const tzS = Number(parts.find((p) => p.type === "second")?.value);

  const tzAsUtc = Date.UTC(tzY, tzM - 1, tzD, tzH, tzMin, tzS);
  const offsetMs = tzAsUtc - nextUtc.getTime();
  return nextUtc.getTime() - offsetMs;
}

function ScoreInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedDate = searchParams.get("date");
  const previewDialogRef = useRef<HTMLDialogElement>(null);

  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [today, setToday] = useState("");
  const [yesterday, setYesterday] = useState("");
  const [selectedDate, setSelectedDate] = useState("");

  const [plan, setPlan] = useState<DailyPlanRow | null>(null);
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [scores, setScores] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<PreviewScoresResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingDraft, setSavingDraft] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const loadDay = useCallback(async (userId: string, dateStr: string) => {
    const supabase = createClient();
    setError(null);
    setStatusMessage(null);
    setPreview(null);

    const { data: planData, error: planErr } = await supabase
      .from("daily_plans")
      .select("*")
      .eq("user_id", userId)
      .eq("plan_date", dateStr)
      .maybeSingle<DailyPlanRow>();

    if (planErr) {
      setError(planErr.message);
      return;
    }

    setPlan(planData ?? null);

    if (!planData || planData.status !== "finalized") {
      setTasks([]);
      setScores({});
      return;
    }

    const { data: taskRows, error: taskErr } = await supabase
      .from("tasks")
      .select("id, plan_id, position, title, assigned_marks, earned_marks")
      .eq("plan_id", planData.id)
      .order("position", { ascending: true });

    if (taskErr) {
      setError(taskErr.message);
      return;
    }

    const rows = (taskRows ?? []) as TaskRow[];
    setTasks(rows);
    const initial: Record<string, string> = {};
    for (const row of rows) {
      initial[row.id] =
        row.earned_marks !== null && row.earned_marks !== undefined
          ? String(row.earned_marks)
          : "";
    }
    setScores(initial);
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      setLoading(true);
      setError(null);
      try {
        const supabase = createClient();
        const { data: userData, error: userErr } = await supabase.auth.getUser();
        if (userErr || !userData.user) {
          router.push("/login?next=/score");
          return;
        }

        const { data: prof, error: profErr } = await supabase
          .from("profiles")
          .select("id, display_name, time_zone, coin_balance")
          .eq("id", userData.user.id)
          .single<ProfileRow>();

        if (profErr) {
          if (active) setError(profErr.message);
          return;
        }
        if (!active) return;

        const localToday = formatLocalDate(prof.time_zone, 0);
        const localYesterday = formatLocalDate(prof.time_zone, -1);

        setProfile(prof);
        setToday(localToday);
        setYesterday(localYesterday);

        const dateToLoad =
          requestedDate && /^\d{4}-\d{2}-\d{2}$/.test(requestedDate)
            ? requestedDate
            : localToday;
        setSelectedDate(dateToLoad);

        await loadDay(prof.id, dateToLoad);
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Could not load scores."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void init();
    return () => {
      active = false;
    };
  }, [loadDay, requestedDate, router]);

  async function switchDate(dateStr: string) {
    if (!profile || dateStr === selectedDate) return;
    setSelectedDate(dateStr);
    setLoading(true);
    await loadDay(profile.id, dateStr);
    setLoading(false);
  }

  const deadlineMs = useMemo(() => {
    if (!profile || !selectedDate) return Number.POSITIVE_INFINITY;
    return getScoreDeadlineMs(selectedDate, profile.time_zone);
  }, [profile, selectedDate]);

  const pastDeadline = nowMs >= deadlineMs;
  const isFuture = Boolean(today && selectedDate > today);
  const isReadOnly = pastDeadline || isFuture;

  const deadlineLabel = useMemo(() => {
    if (!profile || !selectedDate || !Number.isFinite(deadlineMs)) return "";
    return new Intl.DateTimeFormat("en-US", {
      timeZone: profile.time_zone,
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(deadlineMs));
  }, [deadlineMs, profile, selectedDate]);

  const liveTotal = useMemo(() => {
    return tasks.reduce((sum, task) => {
      const val = (scores[task.id] ?? "").trim();
      if (!/^\d+$/.test(val)) return sum;
      return sum + Math.min(task.assigned_marks, Number(val));
    }, 0);
  }, [scores, tasks]);

  function buildPayload(requireAll: boolean): {
    payload: Record<string, number | null> | null;
    message: string | null;
  } {
    const out: Record<string, number | null> = {};
    for (const task of tasks) {
      const raw = (scores[task.id] ?? "").trim();
      if (raw === "") {
        if (requireAll) {
          return {
            payload: null,
            message: `Enter a score for "${task.title}" (enter 0 if unfinished).`,
          };
        }
        out[task.id] = null;
        continue;
      }
      if (!/^\d+$/.test(raw)) {
        return {
          payload: null,
          message: `Score for "${task.title}" must be a whole number.`,
        };
      }
      const n = Number(raw);
      if (n < 0 || n > task.assigned_marks) {
        return {
          payload: null,
          message: `Score for "${task.title}" must be between 0 and ${task.assigned_marks}.`,
        };
      }
      out[task.id] = n;
    }
    return { payload: out, message: null };
  }

  async function handleSaveDraft() {
    if (!profile || !selectedDate) return;
    setError(null);
    setStatusMessage(null);

    const { payload, message } = buildPayload(false);
    if (!payload) {
      setError(message);
      return;
    }

    setSavingDraft(true);
    try {
      const supabase = createClient();
      const { error: rpcError } = await supabase.rpc("save_scores", {
        p_plan_date: selectedDate,
        p_scores: payload,
        p_submit: false,
      });

      if (rpcError) {
        setError(rpcError.message);
        return;
      }

      await loadDay(profile.id, selectedDate);
      setStatusMessage(
        "Draft saved. Submit all tasks to earn coins and unlock group leaderboards."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save draft.");
    } finally {
      setSavingDraft(false);
    }
  }

  async function handleOpenPreview() {
    if (!selectedDate) return;
    setError(null);
    setStatusMessage(null);

    const { payload, message } = buildPayload(true);
    if (!payload) {
      setError(message);
      return;
    }

    setPreviewing(true);
    try {
      const supabase = createClient();
      const { data, error: rpcError } = await supabase.rpc("preview_scores", {
        p_plan_date: selectedDate,
        p_scores: payload,
      });

      if (rpcError) {
        setError(rpcError.message);
        return;
      }

      setPreview(data as PreviewScoresResult);
      previewDialogRef.current?.showModal();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not preview scores."
      );
    } finally {
      setPreviewing(false);
    }
  }

  async function handleConfirmSubmit() {
    if (!profile || !selectedDate) return;
    const { payload, message } = buildPayload(true);
    if (!payload) {
      setError(message);
      previewDialogRef.current?.close();
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const supabase = createClient();
      const { error: rpcError } = await supabase.rpc("save_scores", {
        p_plan_date: selectedDate,
        p_scores: payload,
        p_submit: true,
      });

      if (rpcError) {
        setError(rpcError.message);
        previewDialogRef.current?.close();
        return;
      }

      previewDialogRef.current?.close();
      await loadDay(profile.id, selectedDate);
      playGoldChime();
      setStatusMessage(
        `Scores submitted for ${selectedDate}. Coins, streak, and leaderboards updated.`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not submit scores."
      );
      previewDialogRef.current?.close();
    } finally {
      setSubmitting(false);
    }
  }

  const yesterdayOpen = Boolean(
    profile && yesterday && nowMs < getScoreDeadlineMs(yesterday, profile.time_zone)
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title="Daily Scoring"
        subtitle={
          selectedDate
            ? `${selectedDate}${deadlineLabel ? ` · Deadline: ${deadlineLabel}` : ""}`
            : "Record your earned marks."
        }
        action={
          today && yesterday ? (
            <div
              role="group"
              aria-label="Choose scoring date"
              className="segmented"
            >
              <button
                type="button"
                className="segmented-item"
                onClick={() => switchDate(yesterday)}
                aria-pressed={selectedDate === yesterday}
              >
                Yesterday{!yesterdayOpen ? " · Closed" : ""}
              </button>
              <button
                type="button"
                className="segmented-item"
                onClick={() => switchDate(today)}
                aria-pressed={selectedDate === today}
              >
                Today
              </button>
            </div>
          ) : null
        }
      />

      {error ? (
        <p role="alert" className="alert alert-error">
          {error}
        </p>
      ) : null}

      {statusMessage ? (
        <p role="status" aria-live="polite" className="alert alert-success">
          {statusMessage}
        </p>
      ) : null}

      {loading ? (
        <GameCard>
          <p className="text-sm font-medium text-muted-foreground">
            Loading scoring sheet...
          </p>
        </GameCard>
      ) : !plan || plan.status !== "finalized" ? (
        <GameCard variant="featured">
          <EmptyState
            icon={<ClipboardList className="size-6" />}
            title={
              selectedDate === today
                ? "No plan for today"
                : `No plan for ${selectedDate}`
            }
            description="Create and finalize a 100-point plan to start scoring."
            action={
              selectedDate === today ? (
                <Link
                  href={`/planner?date=${today}`}
                  className="btn btn-primary"
                >
                  Create plan
                </Link>
              ) : undefined
            }
          />
        </GameCard>
      ) : (
        <>
          {/* Score trail */}
          <GameCard variant="featured">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="num text-[34px] text-espresso">
                {liveTotal}
                <span className="font-sans text-[16px] font-semibold text-muted-foreground">
                  {" "}
                  / 100 points
                </span>
              </p>
              <StatusBadge
                tone={
                  plan.score_status === "submitted"
                    ? "success"
                    : plan.score_status === "draft"
                      ? "warning"
                      : plan.score_status === "missed" || pastDeadline
                        ? "danger"
                        : "info"
                }
              >
                {plan.score_status === "submitted"
                  ? "Submitted"
                  : plan.score_status === "draft"
                    ? "Draft"
                    : pastDeadline
                      ? "Closed"
                      : "Pending"}
              </StatusBadge>
            </div>

            <ProgressMeter
              label="Earned score"
              value={liveTotal}
              threshold={21}
              tone={liveTotal >= 21 ? "green" : "warning"}
              className="mt-3"
            />

            <p
              aria-live="polite"
              className="mt-2 text-sm font-medium text-muted-foreground"
            >
              {liveTotal >= 21
                ? `Streak safe · +${liveTotal} coins on submit.`
                : `Below 21 streak goal · +${liveTotal} coins, then up to 70 deducted if breaking an active streak.`}
            </p>
          </GameCard>

          {isReadOnly ? (
            <div className="alert alert-error flex items-start gap-2.5">
              <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-bold">Scores locked (read-only)</p>
                <p className="text-xs font-medium">
                  {isFuture
                    ? "You cannot score a future date before it starts."
                    : `The noon deadline for ${selectedDate} passed on ${deadlineLabel} (${profile ? formatGmtOffset(profile.time_zone) : "GMT+00:00"}).`}
                </p>
              </div>
            </div>
          ) : null}

          <GameCard>
            <h2 className="section-title mb-3">Record earned marks</h2>

            <div className="space-y-2.5">
              {tasks.map((task) => (
                <div
                  key={task.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-border-soft bg-input-surface px-3.5 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <label
                      htmlFor={`score-${task.id}`}
                      className="block text-sm font-bold text-espresso"
                    >
                      {task.title}
                    </label>
                    <p className="text-xs font-medium text-muted-foreground">
                      Max {task.assigned_marks} pts
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      id={`score-${task.id}`}
                      type="number"
                      min={0}
                      max={task.assigned_marks}
                      step={1}
                      inputMode="numeric"
                      readOnly={isReadOnly}
                      value={scores[task.id] ?? ""}
                      onChange={(e) =>
                        setScores((prev) => ({
                          ...prev,
                          [task.id]: e.target.value,
                        }))
                      }
                      placeholder="0"
                      className="climb-input min-block-size-[40px] w-[78px] py-1.5 text-center"
                    />
                    <span className="num w-10 text-sm text-muted-foreground">
                      / {task.assigned_marks}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {!isReadOnly ? (
              <div className="flex flex-wrap items-center justify-end gap-2 pt-4">
                {plan.score_status !== "submitted" ? (
                  <button
                    type="button"
                    disabled={savingDraft || previewing || submitting}
                    onClick={handleSaveDraft}
                    className="btn btn-secondary"
                  >
                    {savingDraft ? "Saving..." : "Save draft"}
                  </button>
                ) : null}
                <button
                  type="button"
                  disabled={savingDraft || previewing || submitting}
                  onClick={handleOpenPreview}
                  className="btn btn-success"
                >
                  {previewing
                    ? "Previewing..."
                    : plan.score_status === "submitted"
                      ? "Update scores"
                      : "Submit scores"}
                </button>
              </div>
            ) : null}
          </GameCard>
        </>
      )}

      <dialog
        ref={previewDialogRef}
        aria-labelledby="preview-dialog-title"
        className="climb-dialog"
      >
        {preview ? (
          <div className="space-y-4">
            <h2 id="preview-dialog-title" className="text-[22px] text-espresso">
              Confirm submission
            </h2>
            <p className="num text-[38px] text-espresso">
              {preview.total_earned}
              <span className="font-sans text-[18px] font-semibold text-muted-foreground">
                {" "}
                / 100
              </span>
            </p>

            <div className="panel-subtle space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Coin balance</span>
                <strong className="text-espresso">
                  {preview.current_balance} → {preview.new_balance}
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Streak</span>
                <strong className="text-espresso">
                  {preview.current_streak} → {preview.new_streak} days
                </strong>
              </div>
              {preview.deduction > 0 ? (
                <p className="pt-1 text-xs font-bold text-danger-text">
                  Streak breaks: {preview.deduction} coins deducted after earned
                  coins.
                </p>
              ) : (
                <p className="pt-1 text-xs font-bold text-success-text">
                  {preview.outcome === "qualified"
                    ? "Qualifying score (21+): streak continues!"
                    : "Score below 21: no active streak to deduct."}
                </p>
              )}
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => previewDialogRef.current?.close()}
                className="btn btn-tertiary"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmSubmit}
                className="btn btn-success"
              >
                {submitting ? "Submitting..." : "Confirm & submit"}
              </button>
            </div>
          </div>
        ) : null}
      </dialog>
    </div>
  );
}

export default function ScorePage() {
  return (
    <Suspense
      fallback={
        <GameCard>
          <p className="text-sm font-medium text-muted-foreground">
            Loading scoring sheet...
          </p>
        </GameCard>
      }
    >
      <ScoreInner />
    </Suspense>
  );
}

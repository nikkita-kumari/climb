"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Lock } from "lucide-react";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { playGoldChime } from "@/lib/sound";
import { createClient } from "@/lib/supabase/client";
import { formatLocalDate } from "@/lib/timezones";
import type {
  DailyPlanRow,
  PreviewScoresResult,
  ProfileRow,
  TaskRow,
} from "@/lib/types";

function getScoreDeadlineMs(planDate: string, timeZone: string): number {
  // Compute noon (12:00) on planDate + 1 in the user's IANA time zone.
  const [y, m, d] = planDate.split("-").map(Number);
  const nextUtc = new Date(Date.UTC(y, m - 1, d + 1, 12, 0, 0));

  // Find offset of timeZone at nextUtc using formatToParts.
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
          setError(err instanceof Error ? err.message : "Could not load scores.");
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
        "Scoring draft saved. Submit all tasks to earn coins and unlock the leaderboard."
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
      setError(err instanceof Error ? err.message : "Could not preview scores.");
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
        `Scores submitted for ${selectedDate}! Coins, streaks, and group leaderboards are updated.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit scores.");
      previewDialogRef.current?.close();
    } finally {
      setSubmitting(false);
    }
  }

  const yesterdayOpen = Boolean(
    profile && yesterday && nowMs < getScoreDeadlineMs(yesterday, profile.time_zone)
  );

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="carved text-[38px] sm:text-[46px]">Daily Scoring</h1>
          <p className="mt-1 inline-block rounded-full border-2 border-ink bg-parchment-light/95 px-3 py-0.5 text-sm font-bold text-[#6e3f1c]">
            Enter earned marks for each task (0 for unfinished).
            {deadlineLabel ? ` Deadline: ${deadlineLabel} (${profile?.time_zone}).` : ""}
          </p>
        </div>

        <div
          role="group"
          aria-label="Choose scoring date"
          className="flex flex-wrap gap-2"
        >
          {yesterday ? (
            <button
              type="button"
              onClick={() => switchDate(yesterday)}
              aria-pressed={selectedDate === yesterday}
              className={
                selectedDate === yesterday
                  ? "bubble gold climb-btn"
                  : "panel flex min-h-[48px] items-center rounded-[var(--r-m)] px-4 text-sm font-extrabold"
              }
            >
              Yesterday ({yesterday}){yesterdayOpen ? " · Until noon" : " · Closed"}
            </button>
          ) : null}
          {today ? (
            <button
              type="button"
              onClick={() => switchDate(today)}
              aria-pressed={selectedDate === today}
              className={
                selectedDate === today
                  ? "bubble gold climb-btn"
                  : "panel flex min-h-[48px] items-center rounded-[var(--r-m)] px-4 text-sm font-extrabold"
              }
            >
              Today ({today})
            </button>
          ) : null}
        </div>
      </header>

      {error ? (
        <p
          role="alert"
          className="rounded-[var(--r-m)] border-[3px] border-ink bg-[#ffdddd] px-4 py-3 text-sm font-bold text-[#6e0f0f]"
        >
          {error}
        </p>
      ) : null}

      {statusMessage ? (
        <p
          role="status"
          aria-live="polite"
          className="rounded-[var(--r-m)] border-[3px] border-ink bg-[#dcfce0] px-4 py-3 text-sm font-bold text-[#14531f]"
        >
          {statusMessage}
        </p>
      ) : null}

      {loading ? (
        <p className="panel rounded-[var(--r-l)] p-6 text-sm font-semibold">
          Loading scoring sheet...
        </p>
      ) : !plan || plan.status !== "finalized" ? (
        <section className="panel space-y-3 rounded-[var(--r-l)] p-6 text-center">
          <h2 className="text-[24px]">No finalized plan for {selectedDate}</h2>
          <p className="text-sm font-semibold text-muted-foreground">
            Only finalized 100-mark plans can be scored.
          </p>
          {selectedDate === today ? (
            <div className="pt-2">
              <Link href={`/planner?date=${today}`} className="bubble grape climb-btn">
                Plan today
              </Link>
            </div>
          ) : null}
        </section>
      ) : (
        <>
          {/* Score trail */}
          <section className="panel rounded-[var(--r-l)] p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="num text-[48px] sm:text-[56px]">
                {liveTotal}
                <span className="text-[24px] text-muted-foreground">/100</span>
              </p>
              <span
                className={
                  plan.score_status === "submitted"
                    ? "pill bubble moss text-sm"
                    : plan.score_status === "draft"
                      ? "pill bubble gold text-sm"
                      : plan.score_status === "missed" || pastDeadline
                        ? "pill bubble flame text-sm"
                        : "pill bubble sky text-sm"
                }
              >
                {plan.score_status === "submitted"
                  ? "Submitted"
                  : plan.score_status === "draft"
                    ? "Draft"
                    : pastDeadline
                      ? "Closed / Missed"
                      : "Pending"}
              </span>
            </div>

            <div className="trail mt-3" aria-hidden="true">
              <div
                className="trail-fill trail-fill-elixir"
                style={{ width: `${Math.min(100, Math.max(0, liveTotal))}%` }}
              />
              <div className="trail-mark" />
            </div>

            <p aria-live="polite" className="mt-2 text-sm font-extrabold">
              {liveTotal >= 21
                ? `Streak safe. +${liveTotal} coins.`
                : `Streak breaks below 21. +${liveTotal} coins, then up to 70 deducted.`}
            </p>
          </section>

          {isReadOnly ? (
            <div className="panel flex items-start gap-3 rounded-[var(--r-l)] bg-[#ffdddd] p-5 text-[#6e0f0f]">
              <Lock className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-extrabold">Scores locked (read-only)</p>
                <p className="text-sm font-semibold">
                  {isFuture
                    ? "You cannot score a future date before it starts."
                    : `The noon submission deadline for ${selectedDate} passed on ${deadlineLabel} (${profile?.time_zone}).`}
                </p>
              </div>
            </div>
          ) : null}

          <section className="panel space-y-3 rounded-[var(--r-l)] p-5 sm:p-6">
            <h2 className="text-[24px]">Tasks</h2>

            {tasks.map((task) => (
              <div
                key={task.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--r-m)] border-[3px] border-ink bg-background p-4"
              >
                <div className="min-w-0 flex-1">
                  <label
                    htmlFor={`score-${task.id}`}
                    className="block font-extrabold"
                  >
                    {task.title}
                  </label>
                  <p className="text-xs font-semibold text-muted-foreground">
                    Assigned: {task.assigned_marks} marks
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
                    className="climb-input w-[96px] text-center"
                  />
                  <span className="pill bubble grape text-sm">
                    /{task.assigned_marks}
                  </span>
                </div>
              </div>
            ))}

            {!isReadOnly ? (
              <div className="flex flex-wrap justify-end gap-3 pt-3">
                {plan.score_status !== "submitted" ? (
                  <button
                    type="button"
                    disabled={savingDraft || previewing || submitting}
                    onClick={handleSaveDraft}
                    className="bubble gold climb-btn"
                  >
                    {savingDraft ? "Saving..." : "Save draft"}
                  </button>
                ) : null}
                <button
                  type="button"
                  disabled={savingDraft || previewing || submitting}
                  onClick={handleOpenPreview}
                  className="bubble moss climb-btn"
                >
                  {previewing
                    ? "Previewing..."
                    : plan.score_status === "submitted"
                      ? "Update submitted scores"
                      : "Submit scores"}
                </button>
              </div>
            ) : null}
          </section>
        </>
      )}

      <dialog
        ref={previewDialogRef}
        aria-labelledby="preview-dialog-title"
        className="climb-dialog"
      >
        {preview ? (
          <div className="space-y-4">
            <h2 id="preview-dialog-title" className="text-[24px]">
              Confirm score submission
            </h2>
            <p className="num text-[44px]">
              {preview.total_earned}
              <span className="text-[22px] text-muted-foreground">/100</span>
            </p>

            <div className="space-y-2 rounded-[var(--r-m)] border-[3px] border-ink bg-background p-4 text-sm font-semibold">
              <div className="flex justify-between">
                <span>Coin balance</span>
                <strong>
                  {preview.current_balance} → {preview.new_balance} coins
                </strong>
              </div>
              <div className="flex justify-between">
                <span>Streak</span>
                <strong>
                  {preview.current_streak} → {preview.new_streak} days
                </strong>
              </div>
              {preview.deduction > 0 ? (
                <p className="pt-1 font-extrabold text-flame">
                  Streak breaks: up to 70 coins deducted ({preview.deduction}{" "}
                  deducted after earned coins).
                </p>
              ) : (
                <p className="pt-1 font-extrabold">
                  {preview.outcome === "qualified"
                    ? "Qualifying score (21+): streak continues!"
                    : "Score below 21: no active streak to deduct."}
                </p>
              )}
            </div>

            <div className="flex flex-wrap justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => previewDialogRef.current?.close()}
                className="bubble sky climb-btn"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmSubmit}
                className="bubble moss climb-btn"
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
        <p className="panel rounded-[var(--r-l)] p-6 text-sm font-semibold">
          Loading scoring sheet...
        </p>
      }
    >
      <ScoreInner />
    </Suspense>
  );
}

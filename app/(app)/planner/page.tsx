"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Plus, Trash2, Lock } from "lucide-react";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { playElixirBloop, playGoldChime } from "@/lib/sound";
import { createClient } from "@/lib/supabase/client";
import { formatLocalDate } from "@/lib/timezones";
import type { DailyPlanRow, ProfileRow, TaskRow } from "@/lib/types";

type DraftTask = {
  key: string;
  title: string;
  marks: string;
};

let keySeq = 0;
function makeKey() {
  keySeq += 1;
  return `task-${keySeq}`;
}

function PlannerInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedDate = searchParams.get("date");
  const confirmDialogRef = useRef<HTMLDialogElement>(null);

  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [today, setToday] = useState<string>("");
  const [tomorrow, setTomorrow] = useState<string>("");
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [todayFinalized, setTodayFinalized] = useState(false);

  const [plan, setPlan] = useState<DailyPlanRow | null>(null);
  const [tasks, setTasks] = useState<DraftTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [finalizing, setFinalizing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const loadPlanForDate = useCallback(
    async (userId: string, planDate: string) => {
      const supabase = createClient();
      setError(null);
      setStatusMessage(null);

      const { data: planData, error: planErr } = await supabase
        .from("daily_plans")
        .select("*")
        .eq("user_id", userId)
        .eq("plan_date", planDate)
        .maybeSingle<DailyPlanRow>();

      if (planErr) {
        setError(planErr.message);
        return;
      }

      setPlan(planData ?? null);

      if (!planData) {
        setTasks([{ key: makeKey(), title: "", marks: "" }]);
        return;
      }

      const { data: taskRows, error: tasksErr } = await supabase
        .from("tasks")
        .select("id, plan_id, position, title, assigned_marks, earned_marks")
        .eq("plan_id", planData.id)
        .order("position", { ascending: true });

      if (tasksErr) {
        setError(tasksErr.message);
        return;
      }

      const rows = (taskRows ?? []) as TaskRow[];
      setTasks(
        rows.length > 0
          ? rows.map((t) => ({
              key: t.id,
              title: t.title,
              marks: String(t.assigned_marks),
            }))
          : [{ key: makeKey(), title: "", marks: "" }]
      );
    },
    []
  );

  useEffect(() => {
    let active = true;
    async function init() {
      setLoading(true);
      setError(null);
      try {
        const supabase = createClient();
        const { data: userData, error: userErr } = await supabase.auth.getUser();
        if (userErr || !userData.user) {
          router.push("/login?next=/planner");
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
        const localTomorrow = formatLocalDate(prof.time_zone, 1);

        const { data: todayPlan } = await supabase
          .from("daily_plans")
          .select("id, status")
          .eq("user_id", prof.id)
          .eq("plan_date", localToday)
          .maybeSingle<{ id: string; status: string }>();

        if (!active) return;
        const isTodayFinal = todayPlan?.status === "finalized";

        setProfile(prof);
        setToday(localToday);
        setTomorrow(localTomorrow);
        setTodayFinalized(isTodayFinal);

        const initialDate =
          requestedDate === localToday || requestedDate === localTomorrow
            ? requestedDate
            : localTomorrow;

        setSelectedDate(initialDate);
        await loadPlanForDate(prof.id, initialDate);
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : "Could not load planner.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void init();
    return () => {
      active = false;
    };
  }, [loadPlanForDate, requestedDate, router]);

  async function switchDate(dateStr: string) {
    if (!profile || dateStr === selectedDate) return;
    setSelectedDate(dateStr);
    setLoading(true);
    await loadPlanForDate(profile.id, dateStr);
    setLoading(false);
  }

  const isLocked = useMemo(() => {
    if (!plan) return false;
    if (
      plan.scoring_started_at !== null ||
      plan.score_status === "draft" ||
      plan.score_status === "submitted" ||
      plan.score_status === "missed"
    ) {
      return true;
    }
    if (plan.status === "finalized" && selectedDate <= today) {
      return true;
    }
    return false;
  }, [plan, selectedDate, today]);

  const allocated = useMemo(() => {
    return tasks.reduce((sum, t) => {
      const trimmed = t.marks.trim();
      if (!/^\d+$/.test(trimmed)) return sum;
      return sum + Number(trimmed);
    }, 0);
  }, [tasks]);

  const remaining = 100 - allocated;

  function validateTasks(requireHundred: boolean): {
    payload: { title: string; assigned_marks: number }[] | null;
    message: string | null;
  } {
    const cleaned = tasks.filter(
      (t) => t.title.trim().length > 0 || t.marks.trim().length > 0
    );

    if (requireHundred && cleaned.length === 0) {
      return { payload: null, message: "Add at least one task before finalizing." };
    }

    const payload: { title: string; assigned_marks: number }[] = [];
    let total = 0;

    for (let i = 0; i < cleaned.length; i += 1) {
      const item = cleaned[i];
      const title = item.title.trim();
      if (!title) {
        return {
          payload: null,
          message: `Task ${i + 1} needs a title.`,
        };
      }
      const marksText = item.marks.trim();
      if (!/^\d+$/.test(marksText)) {
        return {
          payload: null,
          message: `Marks for "${title}" must be a whole number starting from 1.`,
        };
      }
      const marks = Number(marksText);
      if (marks < 1 || marks > 100) {
        return {
          payload: null,
          message: `Marks for "${title}" must be between 1 and 100.`,
        };
      }
      total += marks;
      payload.push({ title, assigned_marks: marks });
    }

    if (total > 100) {
      return {
        payload: null,
        message: `Total marks cannot exceed 100 (currently ${total}).`,
      };
    }

    if (requireHundred && total !== 100) {
      return {
        payload: null,
        message: `Assign all 100 marks before finalizing (${100 - total} left).`,
      };
    }

    return { payload, message: null };
  }

  function addTask() {
    playElixirBloop();
    setTasks((prev) => [...prev, { key: makeKey(), title: "", marks: "" }]);
  }

  function updateTask(key: string, field: "title" | "marks", value: string) {
    setTasks((prev) =>
      prev.map((item) => (item.key === key ? { ...item, [field]: value } : item))
    );
  }

  function removeTask(key: string) {
    setTasks((prev) => {
      const next = prev.filter((item) => item.key !== key);
      return next.length > 0 ? next : [{ key: makeKey(), title: "", marks: "" }];
    });
  }

  async function persistPlan(finalize: boolean) {
    if (!profile || !selectedDate) return;
    setError(null);
    setStatusMessage(null);

    const { payload, message } = validateTasks(finalize);
    if (!payload) {
      setError(message);
      confirmDialogRef.current?.close();
      return;
    }

    if (finalize) setFinalizing(true);
    else setSaving(true);

    try {
      const supabase = createClient();
      const { error: rpcError } = await supabase.rpc("save_plan", {
        p_plan_date: selectedDate,
        p_tasks: payload,
        p_finalize: finalize,
      });

      if (rpcError) {
        setError(rpcError.message);
        return;
      }

      if (finalize && selectedDate === today) {
        setTodayFinalized(true);
      }

      await loadPlanForDate(profile.id, selectedDate);
      playGoldChime();
      setStatusMessage(
        finalize
          ? `Plan finalized for ${selectedDate}.`
          : `Draft saved for ${selectedDate}.`
      );
      confirmDialogRef.current?.close();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save plan.");
    } finally {
      setSaving(false);
      setFinalizing(false);
    }
  }

  function openFinalizeConfirm() {
    setError(null);
    const { payload, message } = validateTasks(true);
    if (!payload) {
      setError(message);
      return;
    }
    confirmDialogRef.current?.showModal();
  }

  const canFinalize = !isLocked && remaining === 0 && allocated === 100;
  const finalizeLabel =
    remaining > 0
      ? `${remaining} marks left`
      : remaining < 0
        ? `${Math.abs(remaining)} over 100`
        : plan?.status === "finalized"
          ? "Update finalized plan"
          : "Finalize plan";

  const isSelectedToday = selectedDate === today;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="carved text-[38px] sm:text-[46px]">Planner</h1>
          <p className="mt-1 inline-block rounded-full border-2 border-ink bg-parchment-light/95 px-3 py-0.5 text-sm font-bold text-[#6e3f1c]">
            Allocate exactly 100 marks
            {profile ? ` · Time zone: ${profile.time_zone}` : ""}.
          </p>
        </div>

        <div
          role="group"
          aria-label="Choose planning day"
          className="flex flex-wrap gap-2"
        >
          {today ? (
            <button
              type="button"
              onClick={() => switchDate(today)}
              aria-pressed={isSelectedToday}
              className={
                isSelectedToday
                  ? "bubble gold climb-btn"
                  : "panel flex min-h-[48px] items-center rounded-[var(--r-m)] px-4 text-sm font-extrabold"
              }
            >
              Today ({today})
              {!todayFinalized ? " · Open" : " · Locked"}
            </button>
          ) : null}
          {tomorrow ? (
            <button
              type="button"
              onClick={() => switchDate(tomorrow)}
              aria-pressed={selectedDate === tomorrow}
              className={
                selectedDate === tomorrow
                  ? "bubble gold climb-btn"
                  : "panel flex min-h-[48px] items-center rounded-[var(--r-m)] px-4 text-sm font-extrabold"
              }
            >
              Tomorrow ({tomorrow})
            </button>
          ) : null}
        </div>
      </header>

      {/* Live allocation meter */}
      <section className="panel rounded-[var(--r-l)] p-5" aria-live="polite">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="num text-[42px] sm:text-[52px]">
            {allocated}
            <span className="text-[24px] text-muted-foreground">/100</span>
          </p>
          <span
            className={
              remaining === 0
                ? "pill bubble moss"
                : remaining < 0
                  ? "pill bubble flame"
                  : "pill bubble sky"
            }
          >
            {remaining === 0
              ? "Ready to finalize"
              : remaining > 0
                ? `${remaining} remaining`
                : `${Math.abs(remaining)} over limit`}
          </span>
        </div>
        <div className="trail mt-3" aria-hidden="true">
          <div
            className="trail-fill trail-fill-gold"
            style={{ width: `${Math.min(100, Math.max(0, allocated))}%` }}
          />
        </div>
      </section>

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

      {isLocked ? (
        <div className="panel flex flex-wrap items-center justify-between gap-3 rounded-[var(--r-l)] bg-[#dff4ff] p-5 text-[#0c3f6e]">
          <div className="flex items-start gap-3">
            <Lock className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-extrabold">Plan locked (read-only)</p>
              <p className="text-sm font-semibold">
                {plan?.scoring_started_at
                  ? "Scoring has started for this day, so tasks and marks cannot be edited."
                  : "Today has already begun with a finalized plan, so tasks and marks cannot be changed."}
              </p>
            </div>
          </div>
          {isSelectedToday ? (
            <Link href={`/score?date=${today}`} className="bubble grape climb-btn">
              Score today
            </Link>
          ) : null}
        </div>
      ) : null}

      <section className="panel rounded-[var(--r-l)] p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[24px]">
            Tasks for {selectedDate || "..."}
          </h2>
          {plan ? (
            <span
              className={
                plan.status === "finalized"
                  ? "pill bubble moss text-sm"
                  : "pill bubble gold text-sm"
              }
            >
              {plan.status === "finalized" ? "Finalized" : "Draft (private)"}
            </span>
          ) : (
            <span className="pill bubble sky text-sm">Not saved yet</span>
          )}
        </div>

        {loading ? (
          <p className="text-sm font-semibold text-muted-foreground">
            Loading plan...
          </p>
        ) : (
          <div className="space-y-3">
            {tasks.map((task, idx) => (
              <div
                key={task.key}
                className="flex flex-col gap-3 rounded-[var(--r-m)] border-[3px] border-ink bg-background p-3 sm:flex-row sm:items-end"
              >
                <div className="flex-1">
                  <label
                    htmlFor={`title-${task.key}`}
                    className="mb-1 block text-xs font-extrabold"
                  >
                    Task {idx + 1}
                  </label>
                  <input
                    id={`title-${task.key}`}
                    type="text"
                    maxLength={200}
                    readOnly={isLocked}
                    value={task.title}
                    onChange={(e) => updateTask(task.key, "title", e.target.value)}
                    placeholder="e.g. Solve 3 graph problems"
                    className="climb-input"
                  />
                </div>

                <div className="flex items-end gap-2">
                  <div className="w-[112px]">
                    <label
                      htmlFor={`marks-${task.key}`}
                      className="mb-1 block text-xs font-extrabold"
                    >
                      Marks
                    </label>
                    <input
                      id={`marks-${task.key}`}
                      type="number"
                      min={1}
                      max={100}
                      step={1}
                      inputMode="numeric"
                      readOnly={isLocked}
                      value={task.marks}
                      onChange={(e) => updateTask(task.key, "marks", e.target.value)}
                      placeholder="25"
                      className="climb-input"
                    />
                  </div>

                  {!isLocked ? (
                    <button
                      type="button"
                      onClick={() => removeTask(task.key)}
                      aria-label={`Remove task ${idx + 1}`}
                      className="bubble flame flex min-h-[48px] min-w-[48px] items-center justify-center rounded-[var(--r-s)] text-white"
                    >
                      <Trash2 className="size-5" aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
              </div>
            ))}

            {!isLocked ? (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-3">
                <button
                  type="button"
                  onClick={addTask}
                  className="bubble sky climb-btn gap-2"
                >
                  <Plus className="size-5" aria-hidden="true" />
                  Add task
                </button>

                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    disabled={saving || finalizing}
                    onClick={() => persistPlan(false)}
                    className="bubble gold climb-btn"
                  >
                    {saving ? "Saving..." : "Save draft"}
                  </button>
                  <button
                    type="button"
                    disabled={!canFinalize || saving || finalizing}
                    onClick={openFinalizeConfirm}
                    className="bubble grape climb-btn"
                  >
                    {finalizing ? "Finalizing..." : finalizeLabel}
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        )}
      </section>

      <dialog
        ref={confirmDialogRef}
        aria-labelledby="finalize-dialog-title"
        className="climb-dialog"
      >
        <div className="space-y-4">
          <h2 id="finalize-dialog-title" className="text-[24px]">
            Finalize plan for {selectedDate}?
          </h2>
          <ul className="list-disc space-y-2 ps-5 text-sm font-semibold">
            <li>
              <strong>Group visibility:</strong> members of your groups will see
              all finalized tasks and their mark allocations. (Drafts stay
              private.)
            </li>
            <li>
              <strong>Lock rule:</strong>{" "}
              {isSelectedToday
                ? "today's plan cannot be changed after you finalize it."
                : "you can still edit tomorrow's plan until midnight in your time zone."}
            </li>
          </ul>
          <div className="flex flex-wrap justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => confirmDialogRef.current?.close()}
              className="bubble sky climb-btn"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={finalizing}
              onClick={() => persistPlan(true)}
              className="bubble moss climb-btn"
            >
              {finalizing ? "Finalizing..." : "Confirm finalize"}
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
}

export default function PlannerPage() {
  return (
    <Suspense
      fallback={
        <p className="panel rounded-[var(--r-l)] p-6 text-sm font-semibold">
          Loading planner...
        </p>
      }
    >
      <PlannerInner />
    </Suspense>
  );
}

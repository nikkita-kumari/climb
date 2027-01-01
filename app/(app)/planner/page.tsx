"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Lock, Plus, Trash2 } from "lucide-react";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  GameCard,
  PageHeader,
  ProgressMeter,
  StatusBadge,
} from "@/components/game-ui";
import { playElixirBloop, playGoldChime } from "@/lib/sound";
import { createClient } from "@/lib/supabase/client";
import { formatGmtOffset, formatLocalDate } from "@/lib/timezones";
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
          setError(
            err instanceof Error ? err.message : "Could not load planner."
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
      return {
        payload: null,
        message: "Add at least one task before finalizing.",
      };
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
        message: `Total points cannot exceed 100 (currently ${total}).`,
      };
    }

    if (requireHundred && total !== 100) {
      return {
        payload: null,
        message: `Allocate ${100 - total} more points to finalize.`,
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
          ? "Update plan"
          : "Finalize plan";

  const isSelectedToday = selectedDate === today;

  return (
    <div className="space-y-5">
      <PageHeader
        meta={profile ? formatGmtOffset(profile.time_zone) : undefined}
        title="Daily Planner"
        subtitle={
          selectedDate
            ? `Planning for ${selectedDate} · Allocate exactly 100 points.`
            : "Allocate exactly 100 points for your day."
        }
        action={
          today && tomorrow ? (
            <div
              role="group"
              aria-label="Choose planning day"
              className="segmented"
            >
              <button
                type="button"
                className="segmented-item"
                onClick={() => switchDate(today)}
                aria-pressed={isSelectedToday}
              >
                Today{todayFinalized ? " · Locked" : ""}
              </button>
              <button
                type="button"
                className="segmented-item"
                onClick={() => switchDate(tomorrow)}
                aria-pressed={selectedDate === tomorrow}
              >
                Tomorrow
              </button>
            </div>
          ) : null
        }
      />

      {/* Points allocation summary */}
      <GameCard variant="featured">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <p className="num text-[26px] text-espresso" aria-live="polite">
              {allocated}{" "}
              <span className="font-sans text-[15px] font-semibold text-muted-foreground">
                / 100 points allocated
              </span>
            </p>
            <p className="mt-0.5 text-sm font-medium text-muted-foreground">
              {remaining > 0
                ? `Allocate ${remaining} more ${remaining === 1 ? "point" : "points"} to finalize.`
                : remaining < 0
                  ? `Remove ${Math.abs(remaining)} points to reach exactly 100.`
                  : "Your plan is ready to finalize."}
            </p>
          </div>
          {plan ? (
            <StatusBadge tone={plan.status === "finalized" ? "success" : "warning"}>
              {plan.status === "finalized" ? "Finalized" : "Draft · private"}
            </StatusBadge>
          ) : (
            <StatusBadge tone="neutral">Not saved</StatusBadge>
          )}
        </div>

        <ProgressMeter
          label="Points allocated"
          value={allocated}
          tone={remaining === 0 ? "green" : remaining < 0 ? "warning" : "gold"}
          className="mt-3"
        />
      </GameCard>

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

      {isLocked ? (
        <div className="alert alert-info flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-bold">Plan locked (read-only)</p>
              <p className="text-xs font-medium">
                {plan?.scoring_started_at
                  ? "Scoring has started for this day, so tasks and marks cannot be edited."
                  : "Today has already begun with a finalized plan, so it cannot be changed."}
              </p>
            </div>
          </div>
          {isSelectedToday ? (
            <Link href={`/score?date=${today}`} className="btn btn-primary btn-sm">
              Score today
            </Link>
          ) : null}
        </div>
      ) : null}

      {/* Compact task editor */}
      <GameCard>
        <h2 className="section-title mb-3">Tasks</h2>

        {loading ? (
          <p className="text-sm font-medium text-muted-foreground">
            Loading plan...
          </p>
        ) : (
          <div className="space-y-2.5">
            {tasks.map((task, idx) => (
              <div
                key={task.key}
                className="flex flex-wrap items-center gap-2 rounded-[12px] border border-border-soft bg-input-surface p-2.5 sm:flex-nowrap"
              >
                <span
                  aria-hidden="true"
                  className="flex size-7 shrink-0 items-center justify-center rounded-full bg-parchment-deep text-xs font-bold text-espresso"
                >
                  {idx + 1}
                </span>

                <div className="min-w-[160px] flex-1">
                  <label htmlFor={`title-${task.key}`} className="visually-hidden">
                    Task {idx + 1} name
                  </label>
                  <input
                    id={`title-${task.key}`}
                    type="text"
                    maxLength={200}
                    readOnly={isLocked}
                    value={task.title}
                    onChange={(e) =>
                      updateTask(task.key, "title", e.target.value)
                    }
                    placeholder="Task name (e.g. Deep work session)"
                    className="climb-input min-block-size-[40px] py-1.5"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <div className="w-[84px]">
                    <label htmlFor={`marks-${task.key}`} className="visually-hidden">
                      Task {idx + 1} marks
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
                      onChange={(e) =>
                        updateTask(task.key, "marks", e.target.value)
                      }
                      placeholder="Pts"
                      className="climb-input min-block-size-[40px] py-1.5 text-center"
                    />
                  </div>

                  {!isLocked ? (
                    <button
                      type="button"
                      onClick={() => removeTask(task.key)}
                      aria-label={`Remove task ${idx + 1}`}
                      className="btn btn-destructive-ghost btn-icon"
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
              </div>
            ))}

            {!isLocked ? (
              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3">
                <button
                  type="button"
                  onClick={addTask}
                  className="btn btn-secondary btn-sm"
                >
                  <Plus className="size-4" aria-hidden="true" />
                  Add task
                </button>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={saving || finalizing}
                    onClick={() => persistPlan(false)}
                    className="btn btn-secondary"
                  >
                    {saving ? "Saving..." : "Save draft"}
                  </button>
                  <button
                    type="button"
                    disabled={!canFinalize || saving || finalizing}
                    onClick={openFinalizeConfirm}
                    className="btn btn-primary"
                  >
                    {finalizing ? "Finalizing..." : finalizeLabel}
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        )}
      </GameCard>

      <dialog
        ref={confirmDialogRef}
        aria-labelledby="finalize-dialog-title"
        className="climb-dialog"
      >
        <div className="space-y-4">
          <h2 id="finalize-dialog-title" className="text-[22px] text-espresso">
            Finalize plan for {selectedDate}?
          </h2>
          <ul className="list-disc space-y-1.5 ps-5 text-sm font-medium text-text-body">
            <li>
              <strong>Group visibility:</strong> group members will see these
              tasks and mark allocations. Drafts stay private until finalized.
            </li>
            <li>
              <strong>Lock rule:</strong>{" "}
              {isSelectedToday
                ? "today's plan cannot be changed after you finalize it."
                : "you can still edit tomorrow's plan until midnight in your GMT offset."}
            </li>
          </ul>
          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => confirmDialogRef.current?.close()}
              className="btn btn-tertiary"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={finalizing}
              onClick={() => persistPlan(true)}
              className="btn btn-primary"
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
        <GameCard>
          <p className="text-sm font-medium text-muted-foreground">
            Loading planner...
          </p>
        </GameCard>
      }
    >
      <PlannerInner />
    </Suspense>
  );
}

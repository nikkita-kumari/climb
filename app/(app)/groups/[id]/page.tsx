"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Lock } from "lucide-react";
import {
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { createClient } from "@/lib/supabase/client";
import type { GroupDayResult } from "@/lib/types";

function GroupDetailInner() {
  const params = useParams<{ id: string }>();
  const groupId = params.id;
  const router = useRouter();
  const leaveDialogRef = useRef<HTMLDialogElement>(null);

  const [selectedDate, setSelectedDate] = useState<string>("");
  const [groupDay, setGroupDay] = useState<GroupDayResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [inviteEmail, setInviteEmail] = useState("");
  const [inviting, setInviting] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const loadGroupDay = useCallback(
    async (dateParam: string | null) => {
      try {
        const supabase = createClient();
        const { data: userData, error: userErr } = await supabase.auth.getUser();
        if (userErr || !userData.user) {
          router.push(`/login?next=/groups/${groupId}`);
          return;
        }

        const { data, error: rpcErr } = await supabase.rpc("group_day", {
          p_group_id: groupId,
          p_date: dateParam,
        });

        if (rpcErr) {
          setError(rpcErr.message);
          return;
        }

        const result = data as GroupDayResult;
        setGroupDay(result);
        setSelectedDate(result.date);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Could not load group day."
        );
      } finally {
        setLoading(false);
      }
    },
    [groupId, router]
  );

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const supabase = createClient();
        const { data: userData, error: userErr } = await supabase.auth.getUser();
        if (userErr || !userData.user) {
          router.push(`/login?next=/groups/${groupId}`);
          return;
        }

        const { data, error: rpcErr } = await supabase.rpc("group_day", {
          p_group_id: groupId,
          p_date: null,
        });

        if (!active) return;
        if (rpcErr) {
          setError(rpcErr.message);
          return;
        }

        const result = data as GroupDayResult;
        setGroupDay(result);
        setSelectedDate(result.date);
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Could not load group day."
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
  }, [groupId, router]);

  // Subscribe to group_pings for this group and active date.
  useEffect(() => {
    if (!groupId || !selectedDate) return;
    const supabase = createClient();

    const channel = supabase
      .channel(`group-pings-${groupId}-${selectedDate}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "group_pings",
          filter: `group_id=eq.${groupId}`,
        },
        (payload) => {
          const pingDate = (payload.new as { ping_date?: string } | null)
            ?.ping_date;
          if (!pingDate || pingDate === selectedDate) {
            void loadGroupDay(selectedDate);
          }
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [groupId, loadGroupDay, selectedDate]);

  async function handleDateChange(nextDate: string) {
    if (!nextDate) return;
    setSelectedDate(nextDate);
    setError(null);
    setLoading(true);
    await loadGroupDay(nextDate);
  }

  async function handleInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setStatusMessage(null);
    const trimmed = inviteEmail.trim();
    if (!trimmed) {
      setError("Enter an email address to invite.");
      return;
    }

    setInviting(true);
    try {
      const supabase = createClient();
      const { error: rpcErr } = await supabase.rpc("invite_to_group", {
        p_group_id: groupId,
        p_email: trimmed,
      });

      if (rpcErr) {
        setError(rpcErr.message);
        return;
      }

      setInviteEmail("");
      setStatusMessage(`Invitation sent to ${trimmed}.`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not send invitation."
      );
    } finally {
      setInviting(false);
    }
  }

  async function handleLeaveGroup() {
    setLeaving(true);
    setError(null);
    try {
      const supabase = createClient();
      const { error: rpcErr } = await supabase.rpc("leave_group", {
        p_group_id: groupId,
      });

      if (rpcErr) {
        setError(rpcErr.message);
        leaveDialogRef.current?.close();
        setLeaving(false);
        return;
      }

      leaveDialogRef.current?.close();
      router.push("/groups");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not leave group.");
      setLeaving(false);
    }
  }

  const unsubmittedMembers = (groupDay?.members ?? []).filter(
    (m) => m.status !== "submitted"
  );

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            href="/groups"
            className="inline-block rounded-full border-2 border-ink bg-parchment-light/95 px-3 py-0.5 text-sm font-bold text-[#26160a] no-underline"
          >
            ← All groups
          </Link>
          <h1 className="carved mt-2 text-[38px] sm:text-[46px]">
            {groupDay?.group_name ?? "Group"}
          </h1>
          <p className="mt-1 inline-block rounded-full border-2 border-ink bg-parchment-light/95 px-3 py-0.5 text-sm font-bold text-[#6e3f1c]">
            {groupDay
              ? `Time zone: ${groupDay.group_time_zone} · ${groupDay.members.length} members`
              : "Loading group..."}
          </p>
        </div>

        <button
          type="button"
          onClick={() => leaveDialogRef.current?.showModal()}
          className="bubble flame climb-btn"
        >
          Leave group
        </button>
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

      {/* Date picker */}
      <section className="panel flex flex-wrap items-end justify-between gap-4 rounded-[var(--r-l)] p-5">
        <div>
          <label
            htmlFor="group-date"
            className="mb-1 block text-sm font-extrabold"
          >
            Leaderboard date
          </label>
          <input
            id="group-date"
            type="date"
            value={selectedDate}
            onChange={(e) => handleDateChange(e.target.value)}
            className="climb-input w-auto"
          />
        </div>

        {groupDay?.final ? (
          <span className="pill bubble moss text-sm">Final</span>
        ) : groupDay ? (
          <span className="pill bubble sky text-sm">In progress</span>
        ) : null}
      </section>

      {loading ? (
        <p className="panel rounded-[var(--r-l)] p-6 text-sm font-semibold">
          Loading standings and tasks...
        </p>
      ) : groupDay ? (
        <>
          {/* Daily Leaderboard — renders strictly what group_day returns */}
          <section className="panel rounded-[var(--r-l)] p-5 sm:p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[24px]">Leaderboard · {groupDay.date}</h2>
              {groupDay.final ? (
                <span className="pill bubble moss text-xs">Final</span>
              ) : null}
            </div>

            {!groupDay.unlocked ? (
              <div className="rounded-[var(--r-m)] border-[3px] border-ink bg-background p-6 text-center">
                <div className="inline-flex items-center gap-2">
                  <Lock className="size-5 shrink-0" aria-hidden="true" />
                  <h3 className="text-[22px]">Leaderboard locked</h3>
                </div>
                <p className="mt-2 text-sm font-semibold">
                  Leaderboard locked. Submit today&apos;s marks to see where you
                  stand.
                </p>
                <Link
                  href={`/score?date=${groupDay.date}`}
                  className="bubble grape climb-btn mt-4"
                >
                  Submit marks for {groupDay.date}
                </Link>
              </div>
            ) : (
              <div className="space-y-2">
                {groupDay.leaderboard.map((entry) => (
                  <div
                    key={entry.user_id}
                    className={
                      entry.is_me
                        ? "rank-me flex items-center justify-between rounded-[var(--r-s)] px-4 py-3 font-extrabold"
                        : "flex items-center justify-between rounded-[var(--r-s)] border-2 border-ink bg-background px-4 py-3 font-extrabold"
                    }
                  >
                    <span>
                      {entry.rank}. {entry.display_name}
                      {entry.is_me ? " (You)" : ""}
                    </span>
                    <span>{entry.score}</span>
                  </div>
                ))}

                {unsubmittedMembers.length > 0 ? (
                  <div className="pt-3">
                    <h3 className="mb-2 text-sm font-extrabold uppercase text-muted-foreground">
                      Not yet ranked
                    </h3>
                    <ul className="space-y-2">
                      {unsubmittedMembers.map((m) => (
                        <li
                          key={m.user_id}
                          className="flex items-center justify-between rounded-[var(--r-s)] border-2 border-dashed border-ink px-4 py-2 text-sm font-semibold"
                        >
                          <span>{m.display_name}</span>
                          <span
                            className={
                              m.status === "missed"
                                ? "pill bubble flame text-xs"
                                : "pill bubble gold text-xs"
                            }
                          >
                            {m.status === "missed" ? "Missed" : "Pending"}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            )}
          </section>

          {/* Members & finalized daily tasks */}
          <section className="panel rounded-[var(--r-l)] p-5 sm:p-6">
            <h2 className="mb-4 text-[24px]">Members &amp; finalized tasks</h2>

            <div className="space-y-4">
              {groupDay.members.map((member) => (
                <article
                  key={member.user_id}
                  className="rounded-[var(--r-m)] border-[3px] border-ink bg-background p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-[20px]">{member.display_name}</h3>
                      <p className="text-xs font-semibold text-muted-foreground">
                        {member.role} · {member.time_zone}
                      </p>
                    </div>
                    <span
                      className={
                        member.status === "submitted"
                          ? "pill bubble moss text-xs"
                          : member.status === "missed"
                            ? "pill bubble flame text-xs"
                            : "pill bubble gold text-xs"
                      }
                    >
                      {member.status === "submitted"
                        ? "Submitted"
                        : member.status === "missed"
                          ? "Missed"
                          : "Pending"}
                    </span>
                  </div>

                  {!member.plan_finalized || member.tasks.length === 0 ? (
                    <p className="mt-3 text-sm font-semibold text-muted-foreground">
                      No finalized plan for {groupDay.date}.
                    </p>
                  ) : (
                    <ul className="mt-3 space-y-2">
                      {member.tasks.map((task) => (
                        <li
                          key={task.id}
                          className="flex items-center justify-between gap-2 rounded-[var(--r-s)] border-2 border-ink bg-card px-3 py-2 text-sm font-semibold"
                        >
                          <span>{task.title}</span>
                          <span className="font-extrabold">
                            {task.earned_marks !== null
                              ? `${task.earned_marks}/${task.assigned_marks}`
                              : `${task.assigned_marks} marks`}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </article>
              ))}
            </div>
          </section>

          {/* Invite by email */}
          <section className="panel rounded-[var(--r-l)] p-5 sm:p-6">
            <h2 className="text-[24px]">Invite a friend</h2>
            <form
              onSubmit={handleInvite}
              className="mt-3 flex flex-wrap items-end gap-3"
            >
              <div className="min-w-[220px] flex-1">
                <label
                  htmlFor="invite-email"
                  className="mb-1 block text-sm font-extrabold"
                >
                  Friend&apos;s email
                </label>
                <input
                  id="invite-email"
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="friend@example.com"
                  className="climb-input"
                />
              </div>
              <button
                type="submit"
                disabled={inviting}
                className="bubble grape climb-btn"
              >
                {inviting ? "Inviting..." : "Send invite"}
              </button>
            </form>
          </section>
        </>
      ) : null}

      <dialog
        ref={leaveDialogRef}
        aria-labelledby="leave-dialog-title"
        className="climb-dialog"
      >
        <div className="space-y-4">
          <h2 id="leave-dialog-title" className="text-[24px]">
            Leave {groupDay?.group_name ?? "this group"}?
          </h2>
          <p className="text-sm font-semibold text-muted-foreground">
            You will no longer see members&apos; finalized tasks or this
            group&apos;s daily leaderboard unless invited again.
          </p>
          <div className="flex flex-wrap justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => leaveDialogRef.current?.close()}
              className="bubble sky climb-btn"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={leaving}
              onClick={handleLeaveGroup}
              className="bubble flame climb-btn"
            >
              {leaving ? "Leaving..." : "Confirm leave"}
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
}

export default function GroupDetailPage() {
  return (
    <Suspense
      fallback={
        <p className="panel rounded-[var(--r-l)] p-6 text-sm font-semibold">
          Loading group...
        </p>
      }
    >
      <GroupDetailInner />
    </Suspense>
  );
}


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
import {
  EmptyState,
  GameCard,
  PageHeader,
  StatusBadge,
} from "@/components/game-ui";
import { createClient } from "@/lib/supabase/client";
import { formatGmtOffset } from "@/lib/timezones";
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
    <div className="space-y-5">
      <div>
        <Link
          href="/groups"
          className="text-xs font-bold text-[#fff8e2] hover:underline"
        >
          ← All groups
        </Link>
        <div className="mt-1">
          <PageHeader
            title={groupDay?.group_name ?? "Group"}
            subtitle={
              groupDay
                ? `${formatGmtOffset(groupDay.group_time_zone)} · ${groupDay.members.length} members`
                : "Loading group..."
            }
            action={
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="group-date" className="visually-hidden">
                  Leaderboard date
                </label>
                <input
                  id="group-date"
                  type="date"
                  value={selectedDate}
                  onChange={(e) => handleDateChange(e.target.value)}
                  className="climb-input min-block-size-[40px] w-auto py-1.5 text-sm"
                />
                <button
                  type="button"
                  onClick={() => leaveDialogRef.current?.showModal()}
                  className="btn btn-destructive-ghost btn-sm"
                >
                  Leave
                </button>
              </div>
            }
          />
        </div>
      </div>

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
            Loading standings and tasks...
          </p>
        </GameCard>
      ) : groupDay ? (
        <>
          {/* Daily Leaderboard — rendered strictly from group_day */}
          <GameCard variant="featured">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="section-title">Leaderboard · {groupDay.date}</h2>
              <StatusBadge tone={groupDay.final ? "success" : "info"}>
                {groupDay.final ? "Final" : "In progress"}
              </StatusBadge>
            </div>

            {!groupDay.unlocked ? (
              <EmptyState
                icon={<Lock className="size-6" />}
                title="Leaderboard locked"
                description="Leaderboard locked. Submit today's marks to see where you stand."
                action={
                  <Link
                    href={`/score?date=${groupDay.date}`}
                    className="btn btn-primary"
                  >
                    Submit marks
                  </Link>
                }
              />
            ) : (
              <div className="space-y-2">
                {groupDay.leaderboard.map((entry) => (
                  <div
                    key={entry.user_id}
                    className={
                      entry.is_me
                        ? "rank-me flex items-center justify-between rounded-[12px] px-3.5 py-2.5 text-sm font-bold"
                        : "flex items-center justify-between rounded-[12px] border border-border-soft bg-input-surface px-3.5 py-2.5 text-sm font-semibold text-espresso"
                    }
                  >
                    <span>
                      {entry.rank}. {entry.display_name}
                      {entry.is_me ? " (You)" : ""}
                    </span>
                    <span className="num text-[18px]">{entry.score}</span>
                  </div>
                ))}

                {unsubmittedMembers.length > 0 ? (
                  <div className="pt-2">
                    <p className="mb-1.5 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                      Not yet ranked
                    </p>
                    <ul className="divide-y divide-border/15">
                      {unsubmittedMembers.map((m) => (
                        <li
                          key={m.user_id}
                          className="flex items-center justify-between py-2 text-sm"
                        >
                          <span className="font-medium text-espresso">
                            {m.display_name}
                          </span>
                          <StatusBadge
                            tone={m.status === "missed" ? "danger" : "warning"}
                          >
                            {m.status === "missed" ? "Missed" : "Pending"}
                          </StatusBadge>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            )}
          </GameCard>

          {/* Members & finalized daily tasks */}
          <GameCard>
            <h2 className="section-title mb-3">Members &amp; tasks</h2>
            <div className="space-y-4">
              {groupDay.members.map((member) => (
                <article
                  key={member.user_id}
                  className="border-b border-border/20 pb-3.5 last:border-b-0 last:pb-0"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-sans text-sm font-bold text-espresso">
                        {member.display_name}
                      </h3>
                      <p className="text-xs font-medium text-muted-foreground">
                        {member.role} · {formatGmtOffset(member.time_zone)}
                      </p>
                    </div>
                    <StatusBadge
                      tone={
                        member.status === "submitted"
                          ? "success"
                          : member.status === "missed"
                            ? "danger"
                            : "warning"
                      }
                    >
                      {member.status === "submitted"
                        ? "Submitted"
                        : member.status === "missed"
                          ? "Missed"
                          : "Pending"}
                    </StatusBadge>
                  </div>

                  {!member.plan_finalized || member.tasks.length === 0 ? (
                    <p className="mt-2 text-xs font-medium text-muted-foreground">
                      No finalized plan for {groupDay.date}.
                    </p>
                  ) : (
                    <ul className="mt-2 space-y-1">
                      {member.tasks.map((task) => (
                        <li
                          key={task.id}
                          className="flex items-center justify-between gap-2 text-sm"
                        >
                          <span className="text-text-body">{task.title}</span>
                          <span className="num text-xs text-muted-foreground">
                            {task.earned_marks !== null
                              ? `${task.earned_marks}/${task.assigned_marks}`
                              : `${task.assigned_marks} pts`}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </article>
              ))}
            </div>
          </GameCard>

          {/* Invite */}
          <GameCard>
            <h2 className="section-title">Invite a friend</h2>
            <form
              onSubmit={handleInvite}
              className="mt-3 flex flex-wrap items-end gap-2.5"
            >
              <div className="min-w-[210px] flex-1">
                <label
                  htmlFor="invite-email"
                  className="mb-1 block text-xs font-bold text-espresso"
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
                className="btn btn-secondary"
              >
                {inviting ? "Inviting..." : "Send invite"}
              </button>
            </form>
          </GameCard>
        </>
      ) : null}

      <dialog
        ref={leaveDialogRef}
        aria-labelledby="leave-dialog-title"
        className="climb-dialog"
      >
        <div className="space-y-4">
          <h2 id="leave-dialog-title" className="text-[22px] text-espresso">
            Leave {groupDay?.group_name ?? "this group"}?
          </h2>
          <p className="text-sm font-medium text-muted-foreground">
            You will no longer see members&apos; finalized tasks or this
            group&apos;s leaderboard unless invited again.
          </p>
          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => leaveDialogRef.current?.close()}
              className="btn btn-tertiary"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={leaving}
              onClick={handleLeaveGroup}
              className="btn btn-destructive"
            >
              {leaving ? "Leaving..." : "Leave group"}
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
        <GameCard>
          <p className="text-sm font-medium text-muted-foreground">
            Loading group...
          </p>
        </GameCard>
      }
    >
      <GroupDetailInner />
    </Suspense>
  );
}

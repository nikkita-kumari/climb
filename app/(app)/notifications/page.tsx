"use client";

import { useRouter } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { GameCard, PageHeader, StatusBadge } from "@/components/game-ui";
import { createClient } from "@/lib/supabase/client";
import type { NotificationRow } from "@/lib/types";

export default function NotificationsPage() {
  const router = useRouter();
  const [items, setItems] = useState<NotificationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const supabase = createClient();
        const { data: userData, error: userErr } = await supabase.auth.getUser();
        if (userErr || !userData.user) {
          router.push("/login?next=/notifications");
          return;
        }

        const { data, error: fetchErr } = await supabase
          .from("notifications")
          .select(
            "id, notif_type, ref_date, group_id, invite_id, title, body, href, read_at, resolved_at, created_at"
          )
          .eq("user_id", userData.user.id)
          .is("resolved_at", null)
          .order("created_at", { ascending: false });

        if (fetchErr) {
          if (active) setError(fetchErr.message);
          return;
        }
        if (active) setItems((data ?? []) as NotificationRow[]);
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Could not load notifications."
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

  async function openNotification(item: NotificationRow) {
    try {
      const supabase = createClient();
      if (!item.read_at) {
        await supabase.rpc("mark_read", { p_notification_id: item.id });
        setItems((prev) =>
          prev.map((n) =>
            n.id === item.id ? { ...n, read_at: new Date().toISOString() } : n
          )
        );
      }
    } finally {
      router.push(item.href);
    }
  }

  const unread = items.filter((n) => !n.read_at);
  const read = items.filter((n) => Boolean(n.read_at));

  return (
    <div className="space-y-5">
      <PageHeader
        title="Alerts"
        subtitle="Active reminders and group updates. Completed reminders clear automatically."
      />

      {error ? (
        <p role="alert" className="alert alert-error">
          {error}
        </p>
      ) : null}

      {loading ? (
        <GameCard>
          <p className="text-sm font-medium text-muted-foreground">
            Loading alerts...
          </p>
        </GameCard>
      ) : items.length === 0 ? (
        <GameCard>
          <p className="text-sm font-bold text-espresso">All caught up</p>
          <p className="mt-1 text-sm font-medium text-muted-foreground">
            You have no active reminders or group alerts right now.
          </p>
        </GameCard>
      ) : (
        <div className="space-y-4">
          <GameCard>
            <div className="mb-2 flex items-center gap-2">
              <h2 className="section-title">Unread</h2>
              <StatusBadge tone={unread.length > 0 ? "warning" : "neutral"}>
                {unread.length}
              </StatusBadge>
            </div>

            {unread.length === 0 ? (
              <p className="text-sm font-medium text-muted-foreground">
                No unread alerts.
              </p>
            ) : (
              <ul className="divide-y divide-border/20">
                {unread.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => openNotification(item)}
                      className="flex w-full items-center justify-between gap-3 py-3 text-start transition-colors hover:bg-gold-soft/60"
                    >
                      <div className="min-w-0">
                        <p className="flex items-center gap-2 text-sm font-bold text-espresso">
                          <span
                            aria-hidden="true"
                            className="size-2 shrink-0 rounded-full bg-gold-orange"
                          />
                          {item.title}
                        </p>
                        <p className="mt-0.5 ps-4 text-xs font-medium text-muted-foreground">
                          {item.body}
                        </p>
                      </div>
                      <ChevronRight
                        className="size-4 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </GameCard>

          {read.length > 0 ? (
            <GameCard>
              <div className="mb-2 flex items-center gap-2">
                <h2 className="section-title">Read</h2>
                <StatusBadge tone="neutral">{read.length}</StatusBadge>
              </div>
              <ul className="divide-y divide-border/20">
                {read.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => openNotification(item)}
                      className="flex w-full items-center justify-between gap-3 py-3 text-start opacity-80 transition-opacity hover:opacity-100"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-espresso">
                          {item.title}
                        </p>
                        <p className="mt-0.5 text-xs font-medium text-muted-foreground">
                          {item.body}
                        </p>
                      </div>
                      <ChevronRight
                        className="size-4 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                    </button>
                  </li>
                ))}
              </ul>
            </GameCard>
          ) : null}
        </div>
      )}
    </div>
  );
}

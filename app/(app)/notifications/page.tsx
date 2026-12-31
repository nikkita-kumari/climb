"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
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

        // Hide resolved reminders.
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
    <div className="space-y-6">
      <header>
        <h1 className="carved text-[38px] sm:text-[46px]">Notifications</h1>
        <p className="mt-1 inline-block rounded-full border-2 border-ink bg-parchment-light/95 px-3 py-0.5 text-sm font-bold text-[#6e3f1c]">
          Active reminders and group updates. Resolved reminders are hidden
          automatically.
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
          Loading notifications...
        </p>
      ) : items.length === 0 ? (
        <section className="panel rounded-[var(--r-l)] p-6 text-center">
          <p className="font-extrabold">All caught up!</p>
          <p className="mt-1 text-sm font-semibold text-muted-foreground">
            You have no active reminders or group alerts right now.
          </p>
        </section>
      ) : (
        <div className="space-y-6">
          <section className="space-y-3">
            <h2 className="text-[22px]">Unread ({unread.length})</h2>
            {unread.length === 0 ? (
              <p className="text-sm font-semibold text-muted-foreground">
                No unread notifications.
              </p>
            ) : (
              <ul className="space-y-3">
                {unread.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => openNotification(item)}
                      className="panel w-full rounded-[var(--r-m)] border-[3.5px] border-ink bg-gold p-4 text-start text-[#26160a]"
                    >
                      <p className="font-display text-lg">{item.title}</p>
                      <p className="mt-1 text-sm font-semibold">{item.body}</p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="space-y-3">
            <h2 className="text-[22px]">Read ({read.length})</h2>
            {read.length === 0 ? (
              <p className="text-sm font-semibold text-muted-foreground">
                No read notifications yet.
              </p>
            ) : (
              <ul className="space-y-3">
                {read.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => openNotification(item)}
                      className="panel w-full rounded-[var(--r-m)] p-4 text-start hover:bg-muted"
                    >
                      <p className="font-extrabold">{item.title}</p>
                      <p className="mt-1 text-sm font-semibold text-muted-foreground">
                        {item.body}
                      </p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

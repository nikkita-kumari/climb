"use client";

import { Clock } from "lucide-react";
import { useEffect, useState } from "react";
import { formatCountdown, getLocalDayEndMs } from "@/lib/timezones";

export function DayCountdown({ timeZone }: { timeZone: string }) {
  const [remainingMs, setRemainingMs] = useState<number | null>(null);

  useEffect(() => {
    function tick() {
      const now = new Date();
      setRemainingMs(getLocalDayEndMs(timeZone, now) - now.getTime());
    }

    const raf = window.requestAnimationFrame(tick);
    const id = window.setInterval(tick, 1000);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearInterval(id);
    };
  }, [timeZone]);

  const urgent = remainingMs !== null && remainingMs < 2 * 60 * 60 * 1000;
  const display = remainingMs !== null ? formatCountdown(remainingMs) : "--:--:--";

  return (
    <div className="stat-chip" aria-live="off">
      <span
        aria-hidden="true"
        className={`flex size-8 shrink-0 items-center justify-center rounded-[10px] border-[1.5px] ${
          urgent
            ? "border-[var(--red-border)] bg-[var(--red-soft)] text-[var(--red-text)]"
            : "border-[var(--blue-border)] bg-[var(--blue-soft)] text-[var(--blue-text)]"
        }`}
      >
        <Clock className="size-4" />
      </span>
      <div className="leading-tight">
        <p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
          Day left
        </p>
        <p className="num text-[20px] text-espresso">{display}</p>
      </div>
    </div>
  );
}


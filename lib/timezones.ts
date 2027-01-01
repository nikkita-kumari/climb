export type GmtOption = {
  value: string;
  label: string;
};

// Note: POSIX Etc/GMT signs are inverted relative to ISO GMT offsets
// (e.g. Etc/GMT-5 is GMT+05:00, Etc/GMT+5 is GMT-05:00).
const GMT_PRESETS: GmtOption[] = [
  { value: "Etc/GMT+12", label: "GMT-12:00" },
  { value: "Etc/GMT+11", label: "GMT-11:00" },
  { value: "Etc/GMT+10", label: "GMT-10:00" },
  { value: "Etc/GMT+9", label: "GMT-09:00" },
  { value: "Etc/GMT+8", label: "GMT-08:00" },
  { value: "Etc/GMT+7", label: "GMT-07:00" },
  { value: "Etc/GMT+6", label: "GMT-06:00" },
  { value: "Etc/GMT+5", label: "GMT-05:00" },
  { value: "Etc/GMT+4", label: "GMT-04:00" },
  { value: "America/St_Johns", label: "GMT-03:30" },
  { value: "Etc/GMT+3", label: "GMT-03:00" },
  { value: "Etc/GMT+2", label: "GMT-02:00" },
  { value: "Etc/GMT+1", label: "GMT-01:00" },
  { value: "UTC", label: "GMT+00:00" },
  { value: "Etc/GMT-1", label: "GMT+01:00" },
  { value: "Etc/GMT-2", label: "GMT+02:00" },
  { value: "Etc/GMT-3", label: "GMT+03:00" },
  { value: "Asia/Tehran", label: "GMT+03:30" },
  { value: "Etc/GMT-4", label: "GMT+04:00" },
  { value: "Asia/Kabul", label: "GMT+04:30" },
  { value: "Etc/GMT-5", label: "GMT+05:00" },
  { value: "Asia/Kolkata", label: "GMT+05:30" },
  { value: "Asia/Kathmandu", label: "GMT+05:45" },
  { value: "Etc/GMT-6", label: "GMT+06:00" },
  { value: "Asia/Yangon", label: "GMT+06:30" },
  { value: "Etc/GMT-7", label: "GMT+07:00" },
  { value: "Etc/GMT-8", label: "GMT+08:00" },
  { value: "Australia/Eucla", label: "GMT+08:45" },
  { value: "Etc/GMT-9", label: "GMT+09:00" },
  { value: "Australia/Darwin", label: "GMT+09:30" },
  { value: "Etc/GMT-10", label: "GMT+10:00" },
  { value: "Etc/GMT-11", label: "GMT+11:00" },
  { value: "Etc/GMT-12", label: "GMT+12:00" },
  { value: "Etc/GMT-13", label: "GMT+13:00" },
  { value: "Etc/GMT-14", label: "GMT+14:00" },
];

export function getBrowserTimeZone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && tz.trim().length > 0) return tz;
  } catch {
    // Fall through to UTC.
  }
  return "UTC";
}

const REFERENCE_INSTANT = new Date(Date.UTC(2027, 0, 1, 12, 0, 0));

/** Format any IANA time zone as normalized "GMT±HH:MM" (e.g. "GMT+05:30"). */
export function formatGmtOffset(timeZone: string, now?: Date): string {
  const safeTz = timeZone || "UTC";
  if (!now) {
    const preset = GMT_PRESETS.find((p) => p.value === safeTz);
    if (preset) return preset.label;
  }
  const ref = now ?? REFERENCE_INSTANT;
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: safeTz,
      timeZoneName: "shortOffset",
    }).formatToParts(ref);

    const raw = parts.find((p) => p.type === "timeZoneName")?.value ?? "GMT";
    if (raw === "GMT" || raw === "UTC") return "GMT+00:00";

    const match = raw.match(/^GMT([+-])(\d{1,2})(?::(\d{2}))?$/);
    if (match) {
      const sign = match[1];
      const hh = match[2].padStart(2, "0");
      const mm = (match[3] ?? "00").padStart(2, "0");
      return `GMT${sign}${hh}:${mm}`;
    }
  } catch {
    // Fallback below.
  }
  return "GMT+00:00";
}

/** Returns clean GMT-labelled options backed by valid PostgreSQL IANA zones. */
export function getGmtSelectOptions(current?: string): GmtOption[] {
  const currentOffset = current ? formatGmtOffset(current) : null;
  let matched = false;

  const list = GMT_PRESETS.map((opt) => {
    if (current && opt.label === currentOffset && !matched) {
      matched = true;
      // Preserve the user's stored IANA value so the select stays accurately bound.
      return { value: current, label: opt.label };
    }
    return opt;
  });

  if (current && !matched) {
    list.push({ value: current, label: currentOffset ?? "GMT+00:00" });
    list.sort((a, b) => a.label.localeCompare(b.label));
  }

  return list;
}

export function formatLocalDate(
  timeZone: string,
  offsetDays = 0,
  now = new Date()
): string {
  const safeTz = timeZone || "UTC";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: safeTz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const year = Number(parts.find((p) => p.type === "year")?.value);
  const month = Number(parts.find((p) => p.type === "month")?.value);
  const day = Number(parts.find((p) => p.type === "day")?.value);

  const utcDate = new Date(Date.UTC(year, month - 1, day + offsetDays));
  return utcDate.toISOString().slice(0, 10);
}

/** Timestamp (ms) of the next 12:00 AM midnight in the given time zone. */
export function getLocalDayEndMs(timeZone: string, now = new Date()): number {
  const safeTz = timeZone || "UTC";
  const tomorrow = formatLocalDate(safeTz, 1, now);
  const [y, m, d] = tomorrow.split("-").map(Number);
  const targetUtc = new Date(Date.UTC(y, m - 1, d, 0, 0, 0));

  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: safeTz,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(targetUtc);

  const tzY = Number(parts.find((p) => p.type === "year")?.value);
  const tzM = Number(parts.find((p) => p.type === "month")?.value);
  const tzD = Number(parts.find((p) => p.type === "day")?.value);
  const tzH = Number(parts.find((p) => p.type === "hour")?.value) % 24;
  const tzMin = Number(parts.find((p) => p.type === "minute")?.value);
  const tzS = Number(parts.find((p) => p.type === "second")?.value);

  const tzAsUtc = Date.UTC(tzY, tzM - 1, tzD, tzH, tzMin, tzS);
  const offsetMs = tzAsUtc - targetUtc.getTime();
  return targetUtc.getTime() - offsetMs;
}

export function formatCountdown(remainingMs: number): string {
  const totalSec = Math.max(0, Math.floor(remainingMs / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return [hrs, mins, secs].map((v) => String(v).padStart(2, "0")).join(":");
}

export function safeNextPath(
  next: string | null | undefined,
  fallback = "/dashboard"
): string {
  if (!next) return fallback;
  if (!next.startsWith("/") || next.startsWith("//")) return fallback;
  return next;
}

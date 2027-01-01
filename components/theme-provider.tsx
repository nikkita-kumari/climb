"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

export type ThemePreference = "system" | "light" | "dark";
type ResolvedTheme = "light" | "dark";

const STORAGE_KEY = "color-scheme";

function getSystemTheme(): ResolvedTheme {
  if (typeof window === "undefined") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

function readStoredPreference(): ThemePreference {
  if (typeof window === "undefined") return "system";
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === "light" || raw === "dark") return raw;
  } catch {
    // Storage blocked — fall back to system.
  }
  return "system";
}

function applyMeta(pref: ThemePreference) {
  const meta = document.querySelector<HTMLMetaElement>(
    'meta[name="color-scheme"]'
  );
  const content = pref === "system" ? "light dark" : pref;
  if (meta) {
    meta.content = content;
  } else {
    const el = document.createElement("meta");
    el.name = "color-scheme";
    el.content = content;
    document.head.appendChild(el);
  }
}

type ThemeContextValue = {
  preference: ThemePreference;
  systemTheme: ResolvedTheme;
  resolved: ResolvedTheme;
  setPreference: (next: ThemePreference) => void;
  toggle: () => void;
};

const ThemeContext = createContext<ThemeContextValue>({
  preference: "system",
  systemTheme: "light",
  resolved: "light",
  setPreference: () => {},
  toggle: () => {},
});

export function useTheme() {
  return useContext(ThemeContext);
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState<ThemePreference>("system");
  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>("light");

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      const stored = readStoredPreference();
      setPreferenceState(stored);
      setSystemTheme(getSystemTheme());
      applyMeta(stored);
    });

    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onSystemChange = (event: MediaQueryListEvent) => {
      setSystemTheme(event.matches ? "dark" : "light");
    };
    mq.addEventListener("change", onSystemChange);

    // Stay in sync when toggled in another tab.
    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) {
        const next = readStoredPreference();
        setPreferenceState(next);
        applyMeta(next);
      }
    };
    window.addEventListener("storage", onStorage);

    return () => {
      window.cancelAnimationFrame(raf);
      mq.removeEventListener("change", onSystemChange);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next);
    applyMeta(next);
    try {
      if (next === "system") {
        window.localStorage.removeItem(STORAGE_KEY);
      } else {
        window.localStorage.setItem(STORAGE_KEY, next);
      }
    } catch {
      // Theme still applied in memory even if storage is blocked.
    }
  }, []);

  // Two-state toggle: target opposite of what's currently rendered.
  // If that matches the OS setting, clear storage to revert to System.
  const toggle = useCallback(() => {
    const currentSys = getSystemTheme();
    const currentRendered: ResolvedTheme =
      preference === "system" ? currentSys : preference;
    const target: ResolvedTheme = currentRendered === "dark" ? "light" : "dark";
    setPreference(target === currentSys ? "system" : target);
  }, [preference, setPreference]);

  const resolved: ResolvedTheme =
    preference === "system" ? systemTheme : preference;

  return (
    <ThemeContext.Provider
      value={{ preference, systemTheme, resolved, setPreference, toggle }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

/** Compact two-state toggle for nav / header. */
export function ThemeToggleButton({ compact = false }: { compact?: boolean }) {
  const { resolved, toggle } = useTheme();
  const isDark = resolved === "dark";
  const actionLabel = isDark ? "Switch to light mode" : "Switch to dark mode";

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={actionLabel}
      title={actionLabel}
      className={
        compact
          ? "inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-[10px] border-2 border-ink bg-parchment-light/95 p-2 text-espresso shadow-[0_2px_0_rgba(15,9,5,0.3)] hover:bg-gold-soft"
          : "btn btn-sm w-full justify-start border border-[#f8ecd6]/25 bg-[#5e3518]/60 text-[#f8ecd6] hover:bg-[#5e3518]"
      }
    >
      {isDark ? (
        <Sun className="size-4 shrink-0" aria-hidden="true" />
      ) : (
        <Moon className="size-4 shrink-0" aria-hidden="true" />
      )}
      {!compact ? <span>{isDark ? "Light mode" : "Dark mode"}</span> : null}
    </button>
  );
}

/** Explicit three-state selector for Settings page. */
export function ThemeSelector() {
  const { preference, systemTheme, setPreference } = useTheme();

  const options: { id: ThemePreference; label: string; Icon: typeof Sun }[] = [
    { id: "light", label: "Light", Icon: Sun },
    { id: "dark", label: "Dark", Icon: Moon },
    {
      id: "system",
      label: `System (${systemTheme})`,
      Icon: Monitor,
    },
  ];

  return (
    <div
      role="group"
      aria-label="Color theme"
      className="flex flex-wrap gap-2"
    >
      {options.map(({ id, label, Icon }) => {
        const active = preference === id;
        return (
          <button
            key={id}
            type="button"
            aria-pressed={active}
            onClick={() => setPreference(id)}
            className={
              active
                ? "btn btn-primary btn-sm"
                : "btn btn-secondary btn-sm"
            }
          >
            <Icon className="size-4 shrink-0" aria-hidden="true" />
            <span>{label}</span>
          </button>
        );
      })}
    </div>
  );
}


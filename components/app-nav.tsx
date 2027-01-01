"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  History,
  LayoutDashboard,
  ListChecks,
  Settings,
  Target,
  Users,
} from "lucide-react";
import { InstallAppButton } from "@/components/install-app-button";
import { SoundToggleButton } from "@/components/sound-provider";
import { ThemeToggleButton } from "@/components/theme-provider";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboard", shortLabel: "Home", Icon: LayoutDashboard },
  { href: "/planner", label: "Planner", shortLabel: "Plan", Icon: ListChecks },
  { href: "/score", label: "Scoring", shortLabel: "Score", Icon: Target },
  { href: "/history", label: "History", shortLabel: "History", Icon: History },
  { href: "/groups", label: "Groups", shortLabel: "Groups", Icon: Users },
  { href: "/notifications", label: "Alerts", shortLabel: "Alerts", Icon: Bell },
  { href: "/settings", label: "Settings", shortLabel: "Settings", Icon: Settings },
] as const;

export function AppNav() {
  const pathname = usePathname();

  function isActive(href: string): boolean {
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  return (
    <>
      <a href="#main-content" className="visually-hidden skip-link">
        Skip to main content
      </a>

      {/* Desktop sidebar: calm carved oak navigation */}
      <aside className="coc-wood-frame hidden rounded-none border-y-0 border-s-0 md:sticky md:top-0 md:z-20 md:flex md:h-dvh md:w-[224px] md:shrink-0 md:flex-col md:px-3.5 md:py-5">
        <Link
          href="/dashboard"
          className="carved mb-6 block text-center text-[38px] leading-none tracking-wide no-underline"
        >
          CLIMB
        </Link>

        <nav aria-label="Primary" className="flex flex-1 flex-col gap-1">
          {NAV_ITEMS.map(({ href, label, Icon }) => {
            const active = isActive(href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={
                  active
                    ? "flex min-h-[42px] items-center gap-3 rounded-[12px] border-2 border-ink bg-gold px-3 text-[15px] font-bold text-[#2c1a0e] no-underline shadow-[0_2px_0_#1f1108]"
                    : "flex min-h-[42px] items-center gap-3 rounded-[12px] border-2 border-transparent px-3 text-[15px] font-semibold text-[#f8ecd6] no-underline transition-colors hover:bg-[#5e3518]/65 hover:text-white"
                }
              >
                <Icon className="size-[18px] shrink-0" aria-hidden="true" />
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="mt-4 space-y-2 border-t border-[#f8ecd6]/15 pt-3">
          <InstallAppButton className="w-full" label="Install app" />
          <ThemeToggleButton />
          <SoundToggleButton />
        </div>
      </aside>

      {/* Mobile bottom bar: clean, compact, thumb-friendly */}
      <nav
        aria-label="Primary"
        className="coc-wood-frame fixed inset-x-0 bottom-0 z-40 rounded-none border-x-0 border-b-0 pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        <ul className="grid grid-cols-7 gap-0.5 px-1 py-1.5">
          {NAV_ITEMS.map(({ href, shortLabel, Icon }) => {
            const active = isActive(href);
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={
                    active
                      ? "flex min-h-[48px] flex-col items-center justify-center rounded-[10px] bg-parchment-light px-0.5 py-1 text-[10px] font-bold leading-tight text-espresso no-underline shadow-[0_1px_0_#2c1a0e]"
                      : "flex min-h-[48px] flex-col items-center justify-center rounded-[10px] px-0.5 py-1 text-[10px] font-semibold leading-tight text-[#f4e5c8] no-underline"
                  }
                >
                  <Icon className="size-[18px] shrink-0" aria-hidden="true" />
                  <span className="mt-0.5 truncate">{shortLabel}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}

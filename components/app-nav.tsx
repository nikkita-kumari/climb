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

const NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboard", shortLabel: "Home", Icon: LayoutDashboard },
  { href: "/planner", label: "Planner", shortLabel: "Plan", Icon: ListChecks },
  { href: "/score", label: "Scoring", shortLabel: "Score", Icon: Target },
  { href: "/history", label: "History", shortLabel: "History", Icon: History },
  { href: "/groups", label: "Groups", shortLabel: "Groups", Icon: Users },
  { href: "/notifications", label: "Notifications", shortLabel: "Alerts", Icon: Bell },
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

      {/* Desktop carved oak wood sidebar */}
      <aside className="coc-wood-frame hidden rounded-none border-y-0 border-s-0 md:sticky md:top-0 md:z-20 md:flex md:h-dvh md:w-[244px] md:shrink-0 md:flex-col md:px-4 md:py-6">
        <Link
          href="/dashboard"
          className="carved mb-6 block text-center text-[44px] leading-none tracking-wide no-underline"
        >
          CLIMB
        </Link>

        <nav aria-label="Primary" className="flex flex-1 flex-col gap-2">
          {NAV_ITEMS.map(({ href, label, Icon }) => {
            const active = isActive(href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={
                  active
                    ? "bubble gold flex min-h-[46px] items-center gap-3 rounded-[14px] px-3.5 py-2 text-[17px] font-display tracking-wide no-underline"
                    : "flex min-h-[46px] items-center gap-3 rounded-[14px] border-[3px] border-transparent px-3.5 py-2 text-[16px] font-bold text-[#fff4df] no-underline transition hover:border-[#26160a] hover:bg-[#6e3f1c]/70"
                }
              >
                <Icon className="size-5 shrink-0" aria-hidden="true" />
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="mt-4 space-y-2 pt-3">
          <InstallAppButton className="w-full text-sm" label="Install app" />
          <SoundToggleButton />
        </div>
      </aside>

      {/* Mobile carved oak bottom bar */}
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
                      ? "bubble gold flex min-h-[48px] flex-col items-center justify-center rounded-[12px] px-0.5 py-1 text-[10px] font-display leading-tight no-underline"
                      : "flex min-h-[48px] flex-col items-center justify-center rounded-[12px] border-2 border-transparent px-0.5 py-1 text-[10px] font-bold leading-tight text-[#fff4df] no-underline"
                  }
                >
                  <Icon className="size-4 shrink-0" aria-hidden="true" />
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

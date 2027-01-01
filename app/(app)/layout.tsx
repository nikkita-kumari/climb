import { Suspense, type ReactNode } from "react";
import { AppNav } from "@/components/app-nav";
import { AppSync } from "@/components/app-sync";
import { SoundToggleButton } from "@/components/sound-provider";
import { ThemeToggleButton } from "@/components/theme-provider";

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      <AppSync />
      <Suspense fallback={null}>
        <AppNav />
      </Suspense>
      <main
        id="main-content"
        className="mx-auto w-full max-w-[820px] flex-1 px-4 pt-4 pb-24 sm:px-6 md:py-8 md:pb-12"
      >
        <div className="mb-2 flex justify-end gap-2 md:hidden">
          <ThemeToggleButton compact />
          <SoundToggleButton compact />
        </div>
        {children}
      </main>
    </div>
  );
}


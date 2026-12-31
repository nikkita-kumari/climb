import { Suspense, type ReactNode } from "react";
import { AppNav } from "@/components/app-nav";
import { AppSync } from "@/components/app-sync";
import { SoundToggleButton } from "@/components/sound-provider";

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      <AppSync />
      <Suspense fallback={null}>
        <AppNav />
      </Suspense>
      <main
        id="main-content"
        className="mx-auto w-full max-w-[940px] flex-1 px-4 pt-5 pb-28 sm:px-6 md:py-10 md:pb-12"
      >
        <div className="mb-3 flex justify-end md:hidden">
          <SoundToggleButton compact />
        </div>
        {children}
      </main>
    </div>
  );
}


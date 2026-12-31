import Link from "next/link";
import { InstallAppButton } from "@/components/install-app-button";
import { SoundToggleButton } from "@/components/sound-provider";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-[740px] flex-1 flex-col items-center justify-center px-4 py-12">
      <div className="mb-4 flex w-full justify-end">
        <div className="w-auto">
          <SoundToggleButton compact />
        </div>
      </div>

      <header className="coc-wood-frame w-full p-4 sm:p-6">
        <div className="panel rounded-[var(--r-m)] px-6 py-10 text-center sm:px-10 sm:py-12">
          <div className="coc-ribbon mx-auto max-w-[340px] text-base uppercase tracking-wider sm:text-lg">
            Village Base · Daily Quests
          </div>

          <h1 className="carved mt-5 text-[clamp(66px,20vw,138px)] leading-none tracking-wide">
            CLIMB
          </h1>

          <p className="mt-4 text-lg font-bold text-[#6e3f1c] sm:text-xl">
            Plan 100 marks. Earn your height.
          </p>

          <nav
            aria-label="Account"
            className="mt-8 flex flex-wrap items-center justify-center gap-4"
          >
            <Link
              href="/signup"
              className="bubble gold climb-btn min-w-[164px] text-xl"
            >
              Sign up
            </Link>
            <Link
              href="/login"
              className="bubble moss climb-btn min-w-[164px] text-xl"
            >
              Log in
            </Link>
          </nav>

          <div className="mt-5 flex justify-center">
            <InstallAppButton label="Install app" />
          </div>
        </div>
      </header>
    </main>
  );
}

import { GoogleSignInButton } from "@/components/google-sign-in-button";
import { InstallAppButton } from "@/components/install-app-button";
import { SoundToggleButton } from "@/components/sound-provider";
import { ThemeToggleButton } from "@/components/theme-provider";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-[540px] flex-1 flex-col items-center justify-center px-4 py-12">
      <div className="mb-4 flex w-full justify-end gap-2">
        <ThemeToggleButton compact />
        <SoundToggleButton compact />
      </div>

      <header className="coc-wood-frame w-full p-3.5 sm:p-5">
        <div className="panel panel-featured rounded-[var(--r-m)] px-6 py-10 text-center sm:px-10 sm:py-12">
          <span className="coc-ribbon">Daily 100-Point Challenge</span>

          <h1 className="carved mt-5 text-[clamp(64px,19vw,122px)] leading-none tracking-wide">
            CLIMB
          </h1>

          <p className="mt-3 text-base font-semibold text-muted-foreground sm:text-lg">
            Plan 100 marks. Earn your height.
          </p>

          <div className="mx-auto mt-8 flex max-w-[300px] flex-col items-center gap-2.5">
            <GoogleSignInButton
              nextPath="/dashboard"
              label="Continue with Google"
            />
            <InstallAppButton label="Install app" />
          </div>
        </div>
      </header>
    </main>
  );
}

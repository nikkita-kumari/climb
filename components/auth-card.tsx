import Link from "next/link";
import type { ReactNode } from "react";
import { SoundToggleButton } from "@/components/sound-provider";

type AuthCardProps = {
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
};

export function AuthCard({ title, subtitle, children, footer }: AuthCardProps) {
  return (
    <main className="mx-auto flex w-full max-w-[500px] flex-1 flex-col justify-center px-4 py-10">
      <div className="mb-4 flex items-center justify-between">
        <Link
          href="/"
          className="carved inline-block text-[clamp(38px,10vw,54px)] leading-none tracking-wide no-underline"
        >
          CLIMB
        </Link>
        <SoundToggleButton compact />
      </div>

      <section className="coc-wood-frame p-3 sm:p-4">
        <div className="panel rounded-[var(--r-m)] p-6 sm:p-7">
          <div className="coc-ribbon">
            <h1 className="text-[24px] sm:text-[26px]">{title}</h1>
          </div>
          {subtitle ? (
            <p className="mt-3 text-sm font-semibold text-[#6e3f1c]">
              {subtitle}
            </p>
          ) : null}

          <div className="mt-5">{children}</div>
        </div>
      </section>

      {footer ? (
        <div className="mt-5 rounded-[14px] border-[3px] border-ink bg-parchment-light px-4 py-2.5 text-center text-sm font-semibold shadow-[0_4px_0_#26160a]">
          {footer}
        </div>
      ) : null}
    </main>
  );
}

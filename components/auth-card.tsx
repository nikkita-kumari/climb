import Link from "next/link";
import type { ReactNode } from "react";
import { SoundToggleButton } from "@/components/sound-provider";
import { ThemeToggleButton } from "@/components/theme-provider";

type AuthCardProps = {
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
};

export function AuthCard({ title, subtitle, children, footer }: AuthCardProps) {
  return (
    <main className="mx-auto flex w-full max-w-[460px] flex-1 flex-col justify-center px-4 py-10">
      <div className="mb-5 flex items-center justify-between">
        <Link
          href="/"
          className="carved inline-block text-[clamp(36px,10vw,48px)] leading-none tracking-wide no-underline"
        >
          CLIMB
        </Link>
        <div className="flex items-center gap-2">
          <ThemeToggleButton compact />
          <SoundToggleButton compact />
        </div>
      </div>

      <section className="panel panel-featured p-6 sm:p-7">
        <h1 className="text-[26px] text-espresso">{title}</h1>
        {subtitle ? (
          <p className="mt-1.5 text-sm font-medium text-muted-foreground">
            {subtitle}
          </p>
        ) : null}

        <div className="mt-6">{children}</div>
      </section>

      {footer ? (
        <p className="mt-4 text-center text-sm font-semibold text-[#fff8e2]">
          {footer}
        </p>
      ) : null}
    </main>
  );
}

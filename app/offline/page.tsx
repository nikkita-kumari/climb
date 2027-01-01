"use client";

import Link from "next/link";

export default function OfflinePage() {
  return (
    <main className="mx-auto flex w-full max-w-[460px] flex-1 flex-col items-center justify-center px-4 py-12">
      <section className="panel panel-featured w-full p-6 text-center sm:p-8">
        <h1 className="text-[28px] text-espresso">You&apos;re offline</h1>
        <p className="mt-2 text-sm font-medium text-muted-foreground">
          Check your connection to sync plans, scores, and group leaderboards.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2.5">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="btn btn-primary"
          >
            Try again
          </button>
          <Link href="/dashboard" className="btn btn-secondary">
            Home
          </Link>
        </div>
      </section>
    </main>
  );
}

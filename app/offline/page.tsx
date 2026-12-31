"use client";

import Link from "next/link";

export default function OfflinePage() {
  return (
    <main className="mx-auto flex w-full max-w-[500px] flex-1 flex-col items-center justify-center px-4 py-12">
      <section className="coc-wood-frame w-full p-4">
        <div className="panel rounded-[var(--r-m)] p-6 text-center sm:p-8">
          <div className="coc-ribbon">
            <h1 className="text-[28px]">You&apos;re Offline</h1>
          </div>
          <p className="mt-4 text-sm font-semibold text-[#6e3f1c]">
            Check your internet connection to sync your plans, scores, and group
            leaderboards.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="bubble gold climb-btn"
            >
              Try again
            </button>
            <Link href="/dashboard" className="bubble moss climb-btn">
              Dashboard
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}


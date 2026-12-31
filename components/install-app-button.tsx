"use client";

import { Download, Share2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

function isStandaloneMode(): boolean {
  if (typeof window === "undefined") return false;
  const displayStandalone = window.matchMedia?.(
    "(display-mode: standalone)"
  ).matches;
  const iosStandalone =
    (window.navigator as Navigator & { standalone?: boolean }).standalone ===
    true;
  return Boolean(displayStandalone || iosStandalone);
}

function isIosSafari(): boolean {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent;
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (window.navigator.platform === "MacIntel" &&
      window.navigator.maxTouchPoints > 1);
  const isSafari = /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS/i.test(ua);
  return isIos && isSafari;
}

export function InstallAppButton({
  className = "",
  label = "Install app",
  showWhenUnavailable = false,
}: {
  className?: string;
  label?: string;
  showWhenUnavailable?: boolean;
}) {
  const iosDialogRef = useRef<HTMLDialogElement>(null);
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [iosGuideAvailable, setIosGuideAvailable] = useState(false);

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      setInstalled(isStandaloneMode());
      setIosGuideAvailable(isIosSafari());
    });

    function handleBeforeInstall(event: Event) {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    }

    function handleAppInstalled() {
      setDeferredPrompt(null);
      setInstalled(true);
    }

    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    window.addEventListener("appinstalled", handleAppInstalled);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  if (installed) return null;

  const canPrompt = Boolean(deferredPrompt);
  const canShowIos = !canPrompt && iosGuideAvailable;

  if (!canPrompt && !canShowIos && !showWhenUnavailable) {
    return null;
  }

  async function handleClick() {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === "accepted") {
        setInstalled(true);
      }
      setDeferredPrompt(null);
      return;
    }

    iosDialogRef.current?.showModal();
  }

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`bubble sky climb-btn gap-2 ${className}`}
      >
        <Download className="size-4 shrink-0" aria-hidden="true" />
        <span>{label}</span>
      </button>

      <dialog
        ref={iosDialogRef}
        aria-labelledby="install-dialog-title"
        className="climb-dialog"
      >
        <div className="space-y-4">
          <div className="coc-ribbon">
            <h2 id="install-dialog-title" className="text-[22px]">
              Install CLIMB
            </h2>
          </div>

          {canShowIos ? (
            <ol className="list-decimal space-y-2 ps-5 text-sm font-semibold text-[#6e3f1c]">
              <li>
                Tap the <Share2 className="inline size-4" aria-hidden="true" />{" "}
                <strong>Share</strong> button in Safari.
              </li>
              <li>
                Scroll down and tap <strong>Add to Home Screen</strong>.
              </li>
              <li>
                Tap <strong>Add</strong> — CLIMB launches full screen like a
                native app!
              </li>
            </ol>
          ) : (
            <div className="space-y-2 text-sm font-semibold text-[#6e3f1c]">
              <p>
                <strong>Desktop (Chrome / Edge):</strong> click the{" "}
                <strong>Install CLIMB</strong> icon in the address bar (or
                browser menu → <em>Install app</em>).
              </p>
              <p>
                <strong>Android (Chrome):</strong> tap the menu{" "}
                <strong>⋮</strong> → <strong>Install app</strong> /{" "}
                <strong>Add to Home screen</strong>.
              </p>
              <p>
                <strong>iPhone / iPad (Safari):</strong> tap{" "}
                <strong>Share → Add to Home Screen</strong>.
              </p>
            </div>
          )}

          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={() => iosDialogRef.current?.close()}
              className="bubble gold climb-btn"
            >
              Got it!
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}


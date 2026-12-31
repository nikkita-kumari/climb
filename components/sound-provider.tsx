"use client";

import { Volume2, VolumeX } from "lucide-react";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { isSoundMuted, playWoodClick, setSoundMuted } from "@/lib/sound";

type SoundContextValue = {
  muted: boolean;
  toggleMute: () => void;
};

const SoundContext = createContext<SoundContextValue>({
  muted: false,
  toggleMute: () => {},
});

export function useSound() {
  return useContext(SoundContext);
}

export function SoundProvider({ children }: { children: ReactNode }) {
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    // Sync from localStorage on client mount.
    const saved = isSoundMuted();
    if (saved) {
      queueMicrotask(() => setMuted(true));
    }
  }, []);

  useEffect(() => {
    function handleClick(event: MouseEvent) {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      const interactive = target.closest(
        "button:not(:disabled), a[href], summary"
      );
      if (interactive && !interactive.hasAttribute("data-sound-toggle")) {
        playWoodClick();
      }
    }

    document.addEventListener("click", handleClick);
    return () => document.removeEventListener("click", handleClick);
  }, []);

  function toggleMute() {
    setMuted((prev) => {
      const next = !prev;
      setSoundMuted(next);
      return next;
    });
  }

  return (
    <SoundContext.Provider value={{ muted, toggleMute }}>
      {children}
    </SoundContext.Provider>
  );
}

export function SoundToggleButton({ compact = false }: { compact?: boolean }) {
  const { muted, toggleMute } = useSound();

  return (
    <button
      type="button"
      data-sound-toggle="true"
      onClick={toggleMute}
      aria-pressed={!muted}
      aria-label={muted ? "Unmute sound effects" : "Mute sound effects"}
      title={muted ? "Unmute sound effects" : "Mute sound effects"}
      className={
        compact
          ? "bubble gold flex min-h-[40px] min-w-[40px] items-center justify-center rounded-[12px] p-2 text-[#26160a]"
          : "bubble gold climb-btn w-full gap-2 text-sm"
      }
    >
      {muted ? (
        <VolumeX className="size-4 shrink-0" aria-hidden="true" />
      ) : (
        <Volume2 className="size-4 shrink-0" aria-hidden="true" />
      )}
      {!compact ? <span>{muted ? "Sound off" : "Sound on"}</span> : null}
    </button>
  );
}


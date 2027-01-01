"use client";

import { useEffect, useRef } from "react";
import { createClient } from "@/lib/supabase/client";
import { getBrowserTimeZone } from "@/lib/timezones";

export function AppSync() {
  const ranRef = useRef(false);

  useEffect(() => {
    if (ranRef.current) return;
    ranRef.current = true;

    async function sync() {
      const supabase = createClient();
      const { data: userData } = await supabase.auth.getUser();
      const uid = userData.user?.id;

      // On first Google sign-in, auto-save the browser's time zone once if still default UTC.
      if (uid) {
        const key = `climb:tz-initialized:${uid}`;
        let alreadyChecked = false;
        try {
          alreadyChecked = window.localStorage.getItem(key) === "1";
        } catch {
          alreadyChecked = false;
        }

        if (!alreadyChecked) {
          const browserTz = getBrowserTimeZone();
          const { data: prof } = await supabase
            .from("profiles")
            .select("display_name, time_zone")
            .eq("id", uid)
            .maybeSingle<{ display_name: string; time_zone: string }>();

          if (prof && prof.time_zone === "UTC" && browserTz !== "UTC") {
            await supabase.rpc("update_profile", {
              p_display_name: prof.display_name,
              p_time_zone: browserTz,
            });
          }

          try {
            window.localStorage.setItem(key, "1");
          } catch {
            // Ignore storage errors in private mode.
          }
        }
      }

      await supabase.rpc("sync_me");
    }

    void sync().catch(() => {
      // Errors (e.g. offline/unauthenticated) are handled by individual views.
    });
  }, []);

  return null;
}

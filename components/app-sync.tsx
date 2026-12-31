"use client";

import { useEffect, useRef } from "react";
import { createClient } from "@/lib/supabase/client";

export function AppSync() {
  const ranRef = useRef(false);

  useEffect(() => {
    if (ranRef.current) return;
    ranRef.current = true;

    const supabase = createClient();
    void supabase.rpc("sync_me").then(() => {
      // Errors (e.g. offline/unauthenticated) are handled by individual views.
    });
  }, []);

  return null;
}


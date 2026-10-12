"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { sessionApiService } from "@/core/services/client/session-api.service";

const RENEW_INTERVAL_MS = 5 * 60 * 1000;

/** Renew only while the signed-in user is interacting with a visible page. */
export function SessionActivity() {
  const pathname = usePathname();
  const lastRequestAt = useRef(0);

  useEffect(() => {
    if (pathname === "/login") return;
    if (lastRequestAt.current === 0) lastRequestAt.current = Date.now();
    let pending = false;
    const onActivity = () => {
      const now = Date.now();
      if (document.visibilityState !== "visible" || pending || now - lastRequestAt.current < RENEW_INTERVAL_MS) return;
      lastRequestAt.current = now;
      pending = true;
      void sessionApiService.getSession({ fresh: true }).catch(() => {
        // A failed renewal leaves the server-side expiry intact.
      }).finally(() => { pending = false; });
    };

    window.addEventListener("pointerdown", onActivity);
    window.addEventListener("pointermove", onActivity);
    window.addEventListener("keydown", onActivity);
    window.addEventListener("scroll", onActivity, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", onActivity);
      window.removeEventListener("pointermove", onActivity);
      window.removeEventListener("keydown", onActivity);
      window.removeEventListener("scroll", onActivity);
    };
  }, [pathname]);

  return null;
}

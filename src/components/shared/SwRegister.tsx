"use client";

import { useEffect } from "react";

export function SwRegister() {
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;

    const isLocal =
      window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";

    if (isLocal) {
      // Unregister any old dev Service Worker and wipe stale caches so hot updates show immediately
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => Promise.all(regs.map((r) => r.unregister())))
        .catch(() => {});
      if ("caches" in window) {
        caches
          .keys()
          .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
          .catch(() => {});
      }
      return;
    }

    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Ignore SW errors in restricted environments
    });
  }, []);
  return null;
}

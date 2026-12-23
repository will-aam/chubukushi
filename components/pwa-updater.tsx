"use client";

import { useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";

export function PWAUpdater() {
  const [updating, setUpdating] = useState(false);
  const hadControllerRef = useRef(false);
  const reloadingRef = useRef(false);
  const reloadTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;

    if (process.env.NODE_ENV !== "production") {
      navigator.serviceWorker
        .getRegistrations()
        .then((registrations) => Promise.all(registrations.map((registration) => registration.unregister())))
        .catch(() => {});
      return;
    }

    let cancelled = false;
    let activeRegistration: ServiceWorkerRegistration | undefined;
    hadControllerRef.current = Boolean(navigator.serviceWorker.controller);

    const onControllerChange = () => {
      if (!hadControllerRef.current) {
        hadControllerRef.current = true;
        return;
      }
      if (reloadingRef.current) return;
      reloadingRef.current = true;
      setUpdating(true);
      reloadTimerRef.current = window.setTimeout(() => {
        window.location.reload();
      }, 1500);
    };

    const checkForUpdate = () => {
      if (document.visibilityState === "visible") {
        activeRegistration?.update().catch(() => {});
      }
    };

    const onOnline = () => {
      activeRegistration?.update().catch(() => {});
    };

    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);
    document.addEventListener("visibilitychange", checkForUpdate);
    window.addEventListener("online", onOnline);

    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then((registration) => {
        if (cancelled) return;
        activeRegistration = registration;
        if (registration.waiting) {
          registration.update().catch(() => {});
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
      document.removeEventListener("visibilitychange", checkForUpdate);
      window.removeEventListener("online", onOnline);
      if (reloadTimerRef.current !== null) {
        window.clearTimeout(reloadTimerRef.current);
        reloadTimerRef.current = null;
      }
    };
  }, []);

  if (!updating) return null;

  return (
    <div className="toast pwa-toast" role="status" aria-live="polite">
      <RefreshCw size={16} className="pwa-toast-icon" aria-hidden />
      <div>
        <strong className="block text-[13px] font-extrabold text-white">Atualização disponível</strong>
        <span className="block text-xs text-muted">Aplicando a nova versão do sistema...</span>
      </div>
    </div>
  );
}

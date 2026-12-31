"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { RefreshCw, X } from "lucide-react";

type UpdateStatus = "idle" | "available" | "applying";

const CHECK_THROTTLE_MS = 30_000;
const CHECK_INTERVAL_MS = 5 * 60_000;
const RELOAD_FALLBACK_MS = 2_500;
const CURRENT_BUILD_ID = process.env.NEXT_PUBLIC_PWA_BUILD_ID || "dev";

export function PWAUpdater() {
  const [status, setStatus] = useState<UpdateStatus>("idle");
  const [dismissed, setDismissed] = useState(false);

  const registrationRef = useRef<ServiceWorkerRegistration | undefined>(undefined);
  const hadControllerRef = useRef(false);
  const applyingRef = useRef(false);
  const reloadingRef = useRef(false);
  const reloadTimerRef = useRef<number | null>(null);
  const lastCheckRef = useRef(0);
  const serverVersionRef = useRef<string | null>(null);

  const triggerReload = useCallback(() => {
    if (reloadingRef.current) return;
    reloadingRef.current = true;
    if (reloadTimerRef.current !== null) {
      window.clearTimeout(reloadTimerRef.current);
      reloadTimerRef.current = null;
    }
    window.location.reload();
  }, []);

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
    let trackedInstalling: ServiceWorker | undefined;
    hadControllerRef.current = Boolean(navigator.serviceWorker.controller);

    const showAvailable = (force = false) => {
      if (cancelled || applyingRef.current) return;
      setStatus("available");
      if (force) setDismissed(false);
    };

    const watchInstalling = (worker: ServiceWorker) => {
      if (trackedInstalling === worker) return;
      trackedInstalling = worker;
      worker.addEventListener("statechange", () => {
        if (worker.state === "installed" && navigator.serviceWorker.controller) {
          showAvailable(true);
        }
      });
    };

    const checkServerVersion = async () => {
      try {
        const response = await fetch("/api/version", { cache: "no-store" });
        if (!response.ok) return;
        const payload = await response.json() as { version?: string } | null;
        const latest = typeof payload?.version === "string" ? payload.version : "";
        if (latest && latest !== "dev" && CURRENT_BUILD_ID !== "dev" && latest !== CURRENT_BUILD_ID) {
          const isNewVersion = serverVersionRef.current !== latest;
          serverVersionRef.current = latest;
          registrationRef.current?.update().catch(() => {});
          showAvailable(isNewVersion);
        }
      } catch {
        // Offline or transient network failure; ignore silently.
      }
    };

    const checkForUpdate = (force = false) => {
      if (applyingRef.current) return;
      if (!force && document.visibilityState !== "visible") return;
      const now = Date.now();
      if (!force && now - lastCheckRef.current < CHECK_THROTTLE_MS) return;
      lastCheckRef.current = now;
      registrationRef.current?.update().catch(() => {});
      void checkServerVersion();
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") checkForUpdate(false);
    };
    const onFocus = () => checkForUpdate(false);
    const onOnline = () => checkForUpdate(true);

    const onControllerChange = () => {
      if (applyingRef.current) {
        triggerReload();
        return;
      }
      if (!hadControllerRef.current) {
        hadControllerRef.current = true;
        return;
      }
      showAvailable(true);
    };

    const onUpdateFound = () => {
      const installing = registrationRef.current?.installing;
      if (installing) watchInstalling(installing);
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onOnline);
    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);

    const interval = window.setInterval(() => checkForUpdate(false), CHECK_INTERVAL_MS);

    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then((registration) => {
        if (cancelled) return;
        registrationRef.current = registration;
        registration.addEventListener("updatefound", onUpdateFound);

        if (registration.waiting && navigator.serviceWorker.controller) {
          showAvailable(true);
        } else if (registration.installing) {
          watchInstalling(registration.installing);
        }

        checkForUpdate(true);
      })
      .catch(() => {
        checkForUpdate(true);
      });

    return () => {
      cancelled = true;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onOnline);
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
      registrationRef.current?.removeEventListener("updatefound", onUpdateFound);
      if (reloadTimerRef.current !== null) {
        window.clearTimeout(reloadTimerRef.current);
        reloadTimerRef.current = null;
      }
    };
  }, [triggerReload]);

  async function applyUpdate() {
    if (applyingRef.current) return;
    applyingRef.current = true;
    setStatus("applying");
    setDismissed(false);

    // Guarantee we never get stuck even if the browser delays controllerchange.
    reloadTimerRef.current = window.setTimeout(() => {
      triggerReload();
    }, RELOAD_FALLBACK_MS);

    try {
      if ("caches" in window) {
        const keys = await window.caches.keys();
        await Promise.allSettled(keys.map((key) => window.caches.delete(key)));
      }
      navigator.serviceWorker?.controller?.postMessage({ type: "CLEAR_CACHES" });

      const registration =
        registrationRef.current ??
        (await navigator.serviceWorker?.getRegistration?.("/").catch(() => undefined));

      if (registration) {
        await registration.update().catch(() => {});

        if (registration.waiting) {
          registration.waiting.postMessage({ type: "SKIP_WAITING" });
          return;
        }

        if (registration.installing) {
          const worker = registration.installing;
          await new Promise<void>((resolve) => {
            const onState = () => {
              if (worker.state === "installed") {
                worker.removeEventListener("statechange", onState);
                worker.postMessage({ type: "SKIP_WAITING" });
                resolve();
              } else if (worker.state === "redundant" || worker.state === "activated") {
                worker.removeEventListener("statechange", onState);
                resolve();
              }
            };
            worker.addEventListener("statechange", onState);
          });
          return;
        }
      }

      triggerReload();
    } catch {
      triggerReload();
    }
  }

  if (status === "idle" || dismissed) return null;

  return (
    <div className="toast pwa-toast" role="status" aria-live="polite">
      <RefreshCw
        size={16}
        className={status === "applying" ? "pwa-toast-icon" : "pwa-toast-icon pwa-toast-icon-static"}
        aria-hidden
      />
      <div className="min-w-0 flex-1">
        <strong className="block text-[13px] font-extrabold text-white">Atualização disponível</strong>
        <span className="block text-xs text-muted">
          {status === "applying"
            ? "Baixando e aplicando a nova versão…"
            : "Nova versão pronta. Clique para atualizar."}
        </span>
      </div>
      <div className="pwa-toast-actions">
        <button
          type="button"
          className="button primary pwa-toast-action"
          disabled={status === "applying"}
          onClick={() => { void applyUpdate(); }}
        >
          {status === "applying" ? "Atualizando…" : "Atualizar agora"}
        </button>
        {status !== "applying" && (
          <button
            type="button"
            className="pwa-toast-close"
            aria-label="Fechar aviso de atualização"
            onClick={() => setDismissed(true)}
          >
            <X size={14} aria-hidden />
          </button>
        )}
      </div>
    </div>
  );
}

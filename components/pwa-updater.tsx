"use client";

import { useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";

type UpdateState = "idle" | "reloading" | "deferred";

export function PWAUpdater() {
  const [updateState, setUpdateState] = useState<UpdateState>("idle");
  const hadControllerRef = useRef(false);
  const reloadingRef = useRef(false);
  const reloadTimerRef = useRef<number | null>(null);
  const dirtyFormsRef = useRef<Set<HTMLFormElement>>(new Set());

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

    const markFormDirty = (event: Event) => {
      const target = event.target;
      if (
        (target instanceof HTMLInputElement ||
          target instanceof HTMLTextAreaElement ||
          target instanceof HTMLSelectElement) &&
        target.form
      ) {
        dirtyFormsRef.current.add(target.form);
      }
    };

    const clearFormDirty = (event: Event) => {
      if (event.target instanceof HTMLFormElement) {
        dirtyFormsRef.current.delete(event.target);
      }
    };

    const hasUnsavedWork = () => {
      if (document.querySelector("dialog[open]")) return true;
      for (const form of dirtyFormsRef.current) {
        if (!form.isConnected) {
          dirtyFormsRef.current.delete(form);
          continue;
        }
        return true;
      }
      return false;
    };

    const onControllerChange = () => {
      if (!hadControllerRef.current) {
        hadControllerRef.current = true;
        return;
      }
      if (reloadingRef.current) return;
      reloadingRef.current = true;

      if (hasUnsavedWork()) {
        setUpdateState("deferred");
        return;
      }

      setUpdateState("reloading");
      reloadTimerRef.current = window.setTimeout(() => {
        if (hasUnsavedWork()) {
          setUpdateState("deferred");
          return;
        }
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

    document.addEventListener("input", markFormDirty, true);
    document.addEventListener("change", markFormDirty, true);
    document.addEventListener("submit", clearFormDirty, true);
    document.addEventListener("reset", clearFormDirty, true);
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
      document.removeEventListener("input", markFormDirty, true);
      document.removeEventListener("change", markFormDirty, true);
      document.removeEventListener("submit", clearFormDirty, true);
      document.removeEventListener("reset", clearFormDirty, true);
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
      document.removeEventListener("visibilitychange", checkForUpdate);
      window.removeEventListener("online", onOnline);
      if (reloadTimerRef.current !== null) {
        window.clearTimeout(reloadTimerRef.current);
        reloadTimerRef.current = null;
      }
    };
  }, []);

  if (updateState === "idle") return null;

  return (
    <div className="toast pwa-toast" role="status" aria-live="polite">
      <RefreshCw
        size={16}
        className={updateState === "deferred" ? "pwa-toast-icon pwa-toast-icon-static" : "pwa-toast-icon"}
        aria-hidden
      />
      <div>
        <strong className="block text-[13px] font-extrabold text-white">Atualização disponível</strong>
        <span className="block text-xs text-muted">
          {updateState === "deferred"
            ? "Salve suas alterações antes de atualizar."
            : "Aplicando a nova versão do sistema..."}
        </span>
      </div>
      {updateState === "deferred" && (
        <button type="button" className="button primary pwa-toast-action" onClick={() => window.location.reload()}>
          Atualizar agora
        </button>
      )}
    </div>
  );
}

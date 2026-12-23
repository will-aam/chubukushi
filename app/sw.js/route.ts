import { withPwaVersion } from "../../lib/pwa";

export const dynamic = "force-static";

const STATIC_PUBLIC_FILES = new Set([
  "/logo.png",
  "/favicon.ico",
  "/apple-touch-icon.png",
  "/android-chrome-192x192.png",
  "/android-chrome-512x512.png",
  "/site.webmanifest",
]);

function buildServiceWorkerScript(buildId: string): string {
  const precacheUrls = [
    withPwaVersion("/site.webmanifest"),
    withPwaVersion("/favicon.ico"),
    withPwaVersion("/apple-touch-icon.png"),
    withPwaVersion("/android-chrome-192x192.png"),
    withPwaVersion("/android-chrome-512x512.png"),
    "/logo.png",
  ];

  return `const VERSION = ${JSON.stringify(buildId)};
const SHELL_CACHE = "chubukushi-shell-" + VERSION;
const ASSET_CACHE = "chubukushi-assets-" + VERSION;
const ACTIVE_CACHES = new Set([SHELL_CACHE, ASSET_CACHE]);
const PRECACHE_URLS = ${JSON.stringify(precacheUrls)};
const STATIC_PUBLIC_FILES = new Set(${JSON.stringify([...STATIC_PUBLIC_FILES])});

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(ASSET_CACHE);
      await Promise.allSettled(
        PRECACHE_URLS.map((url) => cache.add(new Request(url, { cache: "reload" })))
      );
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((key) => !ACTIVE_CACHES.has(key)).map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

function shouldBypass(request, url) {
  if (request.method !== "GET") return true;
  if (request.headers.has("range")) return true;
  if (url.origin !== self.location.origin) return true;
  if (url.pathname === "/sw.js") return true;
  if (url.pathname.startsWith("/api/")) return true;
  if (url.pathname.startsWith("/admin")) return true;
  if (url.pathname.startsWith("/audio/")) return true;
  if (url.pathname.startsWith("/media/")) return true;
  if (url.searchParams.has("_rsc") || request.headers.get("rsc") === "1") return true;
  return false;
}

function isStaticPublicAsset(pathname) {
  return (
    pathname.startsWith("/assets/") ||
    pathname.startsWith("/capas/") ||
    STATIC_PUBLIC_FILES.has(pathname)
  );
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (shouldBypass(request, url)) return;

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(ASSET_CACHE);
        const cached = await cache.match(request);
        if (cached) return cached;
        const response = await fetch(request);
        if (response.ok && response.type === "basic") {
          cache.put(request, response.clone());
        }
        return response;
      })()
    );
    return;
  }

  if (isStaticPublicAsset(url.pathname)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(ASSET_CACHE);
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then((response) => {
            if (response.ok && response.type === "basic") {
              cache.put(request, response.clone());
            }
            return response;
          })
          .catch(() => null);

        if (cached) {
          event.waitUntil(networkPromise);
          return cached;
        }

        const response = await networkPromise;
        return (
          response ||
          new Response("Recurso indisponível offline.", {
            status: 503,
            headers: { "Content-Type": "text/plain; charset=utf-8" },
          })
        );
      })()
    );
    return;
  }

  if (request.mode === "navigate" || url.pathname.startsWith("/documentos/")) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(SHELL_CACHE);
        try {
          const response = await fetch(request);
          if (response.ok && !response.redirected) {
            cache.put(request, response.clone());
          }
          return response;
        } catch {
          const cached = await cache.match(request);
          if (cached) return cached;
          if (request.mode === "navigate") {
            const fallback = await cache.match("/");
            if (fallback) return fallback;
          }
          return new Response("Sem conexão no momento.", {
            status: 503,
            headers: { "Content-Type": "text/plain; charset=utf-8" },
          });
        }
      })()
    );
  }
});
`;
}

export function GET() {
  const buildId = process.env.PWA_BUILD_ID || "dev";
  const script = buildServiceWorkerScript(buildId);

  return new Response(script, {
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "no-cache, no-store, must-revalidate",
      "Service-Worker-Allowed": "/",
    },
  });
}

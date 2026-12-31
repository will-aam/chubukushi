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
const ASSET_CACHE = "chubukushi-assets-v3-" + VERSION;
const ACTIVE_CACHES = new Set([ASSET_CACHE]);
const PRECACHE_URLS = ${JSON.stringify(precacheUrls)};
const STATIC_PUBLIC_FILES = new Set(${JSON.stringify([...STATIC_PUBLIC_FILES])});

function isCacheableResponse(response) {
  if (!response || !response.ok || response.type !== "basic") return false;
  const cacheControl = response.headers.get("cache-control") || "";
  return !/\\b(?:no-store|private)\\b/i.test(cacheControl);
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(ASSET_CACHE);
      await Promise.allSettled(
        PRECACHE_URLS.map(async (url) => {
          const response = await fetch(new Request(url, { cache: "reload" }));
          if (isCacheableResponse(response)) {
            await cache.put(url, response);
          }
        })
      );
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

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") {
    event.waitUntil(self.skipWaiting());
    return;
  }
  if (event.data?.type === "CLEAR_CACHES") {
    event.waitUntil(
      caches.keys().then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
    );
  }
});

function shouldBypass(request, url) {
  if (request.method !== "GET") return true;
  if (request.headers.has("range")) return true;
  if (url.origin !== self.location.origin) return true;
  if (url.pathname === "/sw.js") return true;
  if (url.pathname.startsWith("/api/")) return true;
  if (url.pathname.startsWith("/admin")) return true;
  if (url.pathname.startsWith("/arquivos/")) return true;
  if (url.pathname.startsWith("/audio/")) return true;
  if (url.pathname.startsWith("/capas/")) return true;
  if (url.pathname.startsWith("/documentos/")) return true;
  if (url.pathname.startsWith("/media/")) return true;
  if (url.searchParams.has("_rsc") || request.headers.get("rsc") === "1") return true;
  return false;
}

function isStaticPublicAsset(pathname) {
  return (
    pathname.startsWith("/assets/") ||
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
        if (isCacheableResponse(response)) {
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
            if (isCacheableResponse(response)) {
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

  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          return await fetch(request);
        } catch {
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

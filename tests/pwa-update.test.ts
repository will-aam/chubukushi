import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { GET as getVersion } from "../app/api/version/route";
import { GET as getServiceWorker } from "../app/sw.js/route";

describe("PWA update routes", () => {
  it("serves /sw.js without automatic skipWaiting and handles SKIP_WAITING + CLEAR_CACHES", async () => {
    const response = getServiceWorker();
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control") ?? "", /no-store/);
    assert.equal(response.headers.get("service-worker-allowed"), "/");

    const script = await response.text();
    const installSection = script.match(/addEventListener\("install",[\s\S]*?\}\);\s*self\.addEventListener\("activate"/)?.[0] ?? "";
    assert.ok(installSection.length > 0);
    assert.doesNotMatch(installSection, /skipWaiting/);
    assert.match(script, /type === "SKIP_WAITING"/);
    assert.match(script, /type === "CLEAR_CACHES"/);
  });

  it("serves /api/version with no-store headers and JSON version payload", async () => {
    const response = getVersion();
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control") ?? "", /no-store/);

    const payload = await response.json() as { version?: unknown };
    assert.equal(typeof payload.version, "string");
    assert.ok((payload.version as string).length > 0);
  });
});

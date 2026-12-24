import { createHash } from "node:crypto";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_IP_FAILURES = 5;
const MAX_GLOBAL_FAILURES = 20;
const MAX_TRACKED_IPS = 2000;

interface RateLimitState {
  byIp: Map<string, number[]>;
  global: number[];
}

const cache = globalThis as typeof globalThis & { faixaAdminRateLimit?: RateLimitState };

function getState(): RateLimitState {
  if (!cache.faixaAdminRateLimit) {
    cache.faixaAdminRateLimit = {
      byIp: new Map<string, number[]>(),
      global: [],
    };
  }
  return cache.faixaAdminRateLimit;
}

function hashIp(ip: string): string {
  return createHash("sha256").update("admin-login-ip:").update(ip).digest("hex");
}

function pruneTimestamps(list: number[], cutoff: number): number[] {
  let index = 0;
  while (index < list.length && list[index] <= cutoff) index++;
  return index === 0 ? list : list.slice(index);
}

export function clientIpFromHeaders(headerList: Pick<Headers, "get">): string {
  const candidates = [
    headerList.get("x-vercel-forwarded-for")?.split(",")[0],
    headerList.get("x-real-ip"),
    headerList.get("cf-connecting-ip"),
    headerList.get("x-forwarded-for")?.split(",")[0],
  ];
  for (const candidate of candidates) {
    const normalized = candidate?.trim();
    if (normalized) return normalized.toLowerCase();
  }
  return "unknown";
}

export function checkAdminRateLimit(
  ip: string,
  now = Date.now(),
): { allowed: true } | { allowed: false; retryAfterSeconds: number } {
  const state = getState();
  const cutoff = now - WINDOW_MS;
  const key = hashIp(ip);

  state.global = pruneTimestamps(state.global, cutoff);
  const ipList = pruneTimestamps(state.byIp.get(key) ?? [], cutoff);
  if (ipList.length) state.byIp.set(key, ipList);
  else state.byIp.delete(key);

  let retryAfterMs = 0;
  if (ipList.length >= MAX_IP_FAILURES) {
    retryAfterMs = Math.max(retryAfterMs, ipList[0] + WINDOW_MS - now);
  }
  if (state.global.length >= MAX_GLOBAL_FAILURES) {
    retryAfterMs = Math.max(retryAfterMs, state.global[0] + WINDOW_MS - now);
  }
  if (retryAfterMs > 0) {
    return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)) };
  }
  return { allowed: true };
}

export function recordAdminLoginFailure(ip: string, now = Date.now()): void {
  const state = getState();
  const cutoff = now - WINDOW_MS;
  const key = hashIp(ip);

  state.global = pruneTimestamps(state.global, cutoff);
  state.global.push(now);

  const existing = state.byIp.get(key);
  if (existing) {
    const pruned = pruneTimestamps(existing, cutoff);
    pruned.push(now);
    state.byIp.set(key, pruned);
    return;
  }

  if (state.byIp.size >= MAX_TRACKED_IPS) {
    for (const [entryKey, list] of state.byIp) {
      const pruned = pruneTimestamps(list, cutoff);
      if (pruned.length) state.byIp.set(entryKey, pruned);
      else state.byIp.delete(entryKey);
    }
    if (state.byIp.size >= MAX_TRACKED_IPS) {
      const oldestKey = state.byIp.keys().next().value;
      if (oldestKey !== undefined) state.byIp.delete(oldestKey);
    }
  }

  state.byIp.set(key, [now]);
}

export function clearAdminRateLimit(ip: string): void {
  getState().byIp.delete(hashIp(ip));
}

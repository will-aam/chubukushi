"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { signIn, signOut } from "../../lib/admin";
import {
  checkAdminRateLimit,
  clearAdminRateLimit,
  clientIpFromHeaders,
  recordAdminLoginFailure,
} from "../../lib/rate-limit";

export async function enter(_previous: string | null, data: FormData) {
  const clientIp = clientIpFromHeaders(await headers());
  const limit = checkAdminRateLimit(clientIp);
  if (!limit.allowed) {
    const minutes = Math.max(1, Math.ceil(limit.retryAfterSeconds / 60));
    return `Muitas tentativas inválidas. Tente novamente em ${minutes} ${minutes === 1 ? "minuto" : "minutos"}.`;
  }
  if (!(await signIn(data.get("key")))) {
    recordAdminLoginFailure(clientIp);
    await new Promise((resolve) => setTimeout(resolve, 350));
    return "Chave inválida.";
  }
  clearAdminRateLimit(clientIp);
  redirect("/");
}

export async function leave() {
  await signOut();
  redirect("/");
}

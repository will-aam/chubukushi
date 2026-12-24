import { removeAudio } from "./audio";
import type { AudioMode } from "./audio-formats";
import { removePrivateUpload } from "./private-files";
import { r2Configured } from "./r2";
import { r2ObjectKey } from "./r2-ref";

export function audioMode(): AudioMode {
  if (r2Configured()) return "r2";
  return process.env.VERCEL ? "unavailable" : "local";
}

export async function removeStoredAudio(reference: string | null) {
  if (!reference) return;
  if (r2ObjectKey(reference)) return removePrivateUpload(reference);
  return removeAudio(reference);
}

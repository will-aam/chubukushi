import { del, head } from "@vercel/blob";
import { removeAudio } from "./audio";
import { InputError } from "./study-input";
import { audioBlobPath, audioLimit, cloudAudioExtension, cloudAudioFormats } from "./audio-formats";
import type { AudioMode } from "./audio-formats";
import { privateBlobPath } from "./attachment-formats";
import { removePrivateUpload } from "./private-files";

export function audioMode(): AudioMode {
  if (process.env.BLOB_READ_WRITE_TOKEN) return "blob";
  return process.env.VERCEL ? "unavailable" : "local";
}

export async function verifyBlob(reference: string) {
  const pathname = audioBlobPath(reference);
  const extension = pathname && cloudAudioExtension(pathname);
  if (!pathname || !extension || audioMode() !== "blob") throw new InputError("Áudio enviado inválido.");
  const blob = await head(pathname).catch(() => null);
  if (!blob || blob.url !== reference || blob.contentType !== cloudAudioFormats[extension] || !blob.size || blob.size > audioLimit) {
    throw new InputError("Não foi possível confirmar o áudio no armazenamento.");
  }
  return blob.url;
}

export async function removeStoredAudio(reference: string | null) {
  if (!reference) return;
  if (privateBlobPath(reference)) return removePrivateUpload(reference);
  const pathname = audioBlobPath(reference);
  if (!pathname) return removeAudio(reference);
  if (audioMode() !== "blob") return;
  await del(pathname).catch(() => console.error("Não foi possível limpar o áudio do Blob."));
}

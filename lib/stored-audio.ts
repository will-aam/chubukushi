import { del, head } from "@vercel/blob";
import { removeAudio } from "./audio";
import { InputError } from "./study-input";
import { audioBlobPath, audioLimit, cloudAudioExtension, cloudAudioFormats } from "./audio-formats";
import type { AudioMode } from "./audio-formats";
import { privateBlobPath } from "./attachment-formats";
import { removePrivateUpload } from "./private-files";
import { r2Configured } from "./r2";
import { r2ObjectKey } from "./r2-ref";
import { matchesFileSignature, SIGNATURE_BYTES } from "./file-signatures";

export function audioMode(): AudioMode {
  if (r2Configured()) return "r2";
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
  const sample = await fetch(blob.url, {
    headers: { range: `bytes=0-${SIGNATURE_BYTES - 1}` },
    redirect: "error",
    cache: "no-store",
  }).catch(() => null);
  if (!sample || !sample.ok) {
    throw new InputError("Não foi possível confirmar o áudio no armazenamento.");
  }
  const bytes = new Uint8Array(await sample.arrayBuffer());
  if (!matchesFileSignature(bytes, cloudAudioFormats[extension])) {
    throw new InputError("O conteúdo do áudio não corresponde ao formato esperado.");
  }
  return blob.url;
}

export async function removeStoredAudio(reference: string | null) {
  if (!reference) return;
  if (r2ObjectKey(reference) || privateBlobPath(reference)) return removePrivateUpload(reference);
  const pathname = audioBlobPath(reference);
  if (!pathname) return removeAudio(reference);
  if (audioMode() !== "blob") return;
  await del(pathname).catch(() => console.error("Não foi possível limpar o áudio do Blob."));
}

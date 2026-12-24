import { isAttachmentPath } from "./attachment-formats";
import { isAudioBlobPath } from "./audio-formats";
import { isCoverBlobPath } from "./cover-options";

export const r2Prefix = "r2:";

export function toR2Reference(key: string) {
  return r2Prefix + key;
}

export function r2ObjectKey(reference?: string | null) {
  if (!reference || !reference.startsWith(r2Prefix)) return null;
  const key = reference.slice(r2Prefix.length);
  return isAudioBlobPath(key) || isCoverBlobPath(key) || isAttachmentPath(key) ? key : null;
}

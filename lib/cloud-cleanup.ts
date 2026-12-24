import { audioBlobPath } from "./audio-formats";
import { coverBlobPath } from "./cover-options";
import { isPrivateUploadReference, removePrivateUpload } from "./private-files";
import { removeStoredAudio } from "./stored-audio";
import { removeCover } from "./stored-cover";
import { isFileReferencedInStudies } from "./studies";

export function isCloudUploadReference(reference?: string | null): boolean {
  return Boolean(
    reference && (isPrivateUploadReference(reference) || audioBlobPath(reference) || coverBlobPath(reference))
  );
}

export async function removeUnreferencedCloudUpload(reference?: string | null): Promise<boolean> {
  if (!reference || !isCloudUploadReference(reference)) return false;
  const referenced = await isFileReferencedInStudies(reference).catch(() => true);
  if (referenced) return false;

  if (isPrivateUploadReference(reference)) {
    await removePrivateUpload(reference);
  } else if (audioBlobPath(reference)) {
    await removeStoredAudio(reference);
  } else {
    await removeCover(reference);
  }
  return true;
}

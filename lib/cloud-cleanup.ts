import { isPrivateUploadReference, removePrivateUpload } from "./private-files";
import { isFileReferencedInStudies } from "./studies";

export function isCloudUploadReference(reference?: string | null): boolean {
  return Boolean(reference && isPrivateUploadReference(reference));
}

export async function removeUnreferencedCloudUpload(reference?: string | null): Promise<boolean> {
  if (!reference || !isCloudUploadReference(reference)) return false;
  const referenced = await isFileReferencedInStudies(reference).catch(() => true);
  if (referenced) return false;
  await removePrivateUpload(reference);
  return true;
}

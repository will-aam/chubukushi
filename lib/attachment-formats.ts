import type { AttachmentKind } from "./types";

export const attachmentLimit = 10 * 1024 * 1024;
export const attachmentFormats = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
} as const;

export function isAttachmentPath(pathname: string) {
  return /^study-documents\/[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}\.(pdf|docx)$/.test(pathname);
}

export function attachmentKind(name: string): AttachmentKind | null {
  const extension = name.split(".").at(-1)?.toLowerCase();
  return name.includes(".") && (extension === "pdf" || extension === "docx") ? extension : null;
}

export function privateBlobPath(reference?: string | null) {
  if (!reference) return null;
  try {
    const url = new URL(reference);
    return url.protocol === "https:" && url.hostname.endsWith(".private.blob.vercel-storage.com")
      && !url.username && !url.password && !url.port && !url.search && !url.hash ? url.pathname.slice(1) : null;
  } catch {
    return null;
  }
}

export function studyAssetUrl(id: string, kind: AttachmentKind | "audio" | "cover", version?: string) {
  return "/arquivos/" + encodeURIComponent(id) + "/" + kind + (version ? "?v=" + encodeURIComponent(version) : "");
}

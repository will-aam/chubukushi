import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { del, head } from "@vercel/blob";
import { attachmentFormats, attachmentKind, attachmentLimit, isAttachmentPath, privateBlobPath } from "./attachment-formats";
import { audioLimit, cloudAudioExtension, cloudAudioFormats, isAudioBlobPath } from "./audio-formats";
import { coverExtension, coverFormats, coverLimit, isCoverBlobPath } from "./cover-options";
import { dataFolder } from "./sqlite";
import { InputError } from "./study-input";
import type { AttachmentKind } from "./types";
import { deleteR2Object, fetchR2Object, headR2Object, r2Configured } from "./r2";
import { r2ObjectKey } from "./r2-ref";
import { matchesFileSignature, SIGNATURE_BYTES } from "./file-signatures";
import { isFileReferencedInStudies } from "./studies";

export function isPrivateUploadReference(reference?: string | null) {
  return Boolean(r2ObjectKey(reference) || privateBlobPath(reference));
}

export const localAttachment = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}\.(pdf|docx)$/;
const folder = path.join(dataFolder, "documents");

export function privateUploadRules(pathname: string) {
  const audio = isAudioBlobPath(pathname) ? cloudAudioExtension(pathname) : null;
  const cover = isCoverBlobPath(pathname) ? coverExtension(pathname) : null;
  const document = isAttachmentPath(pathname) ? attachmentKind(pathname) : null;
  if (audio) return { kind: "audio", contentType: cloudAudioFormats[audio], limit: audioLimit };
  if (cover) return { kind: "cover", contentType: coverFormats[cover], limit: coverLimit };
  if (document) return { kind: document, contentType: attachmentFormats[document], limit: attachmentLimit };
  return null;
}

async function safeDeleteIfUnreferenced(reference: string, remove: () => Promise<unknown>) {
  const referenced = await isFileReferencedInStudies(reference).catch(() => true);
  if (referenced) return;
  await remove().catch(() => {});
}

export async function verifyPrivateUpload(reference: string, kind: AttachmentKind | "audio" | "cover") {
  const r2Key = r2ObjectKey(reference);
  if (r2Key) {
    const rules = privateUploadRules(r2Key);
    if (!rules || rules.kind !== kind || !r2Configured()) throw new InputError("Arquivo enviado inválido.");
    const object = await headR2Object(r2Key).catch(() => null);
    if (!object) throw new InputError("Não foi possível confirmar o arquivo no armazenamento.");
    if (object.contentType !== rules.contentType || !object.size || object.size > rules.limit) {
      await safeDeleteIfUnreferenced(reference, () => deleteR2Object(r2Key));
      throw new InputError("Não foi possível confirmar o arquivo no armazenamento.");
    }
    const sample = await fetchR2Object(r2Key, `bytes=0-${SIGNATURE_BYTES - 1}`).catch(() => null);
    if (!sample || !sample.ok) {
      throw new InputError("Não foi possível confirmar o arquivo no armazenamento.");
    }
    const bytes = new Uint8Array(await sample.arrayBuffer());
    if (!matchesFileSignature(bytes, rules.contentType)) {
      await safeDeleteIfUnreferenced(reference, () => deleteR2Object(r2Key));
      throw new InputError("O conteúdo do arquivo não corresponde ao formato esperado.");
    }
    return reference;
  }
  const pathname = privateBlobPath(reference);
  const rules = pathname && privateUploadRules(pathname);
  const token = process.env.PRIVATE_BLOB_READ_WRITE_TOKEN;
  if (!pathname || !rules || rules.kind !== kind || !token) throw new InputError("Arquivo enviado inválido.");
  const blob = await head(pathname, { token }).catch(() => null);
  if (!blob || blob.url !== reference || blob.contentType !== rules.contentType || !blob.size || blob.size > rules.limit) {
    throw new InputError("Não foi possível confirmar o arquivo no armazenamento.");
  }
  const sample = await fetchPrivateUpload(reference, `bytes=0-${SIGNATURE_BYTES - 1}`).catch(() => null);
  if (!sample || !sample.ok) {
    throw new InputError("Não foi possível confirmar o arquivo no armazenamento.");
  }
  const bytes = new Uint8Array(await sample.arrayBuffer());
  if (!matchesFileSignature(bytes, rules.contentType)) {
    await safeDeleteIfUnreferenced(reference, () => del(pathname, { token }));
    throw new InputError("O conteúdo do arquivo não corresponde ao formato esperado.");
  }
  return reference;
}

export async function removePrivateUpload(reference?: string | null) {
  const r2Key = r2ObjectKey(reference);
  if (r2Key) {
    if (privateUploadRules(r2Key) && r2Configured()) {
      await deleteR2Object(r2Key).catch(() => console.error("Não foi possível limpar um arquivo no R2."));
    }
    return;
  }
  const pathname = privateBlobPath(reference);
  const token = process.env.PRIVATE_BLOB_READ_WRITE_TOKEN;
  if (!pathname || !privateUploadRules(pathname) || !token) return;
  await del(pathname, { token }).catch(() => console.error("Não foi possível limpar um arquivo privado."));
}

export async function storeAttachment(file: File, kind: AttachmentKind) {
  if (attachmentKind(file.name) !== kind || !file.size || file.size > attachmentLimit) {
    throw new InputError("Envie um " + kind.toUpperCase() + " de até 10 MB.");
  }
  const bytes = Buffer.from(await file.arrayBuffer());
  if (!matchesFileSignature(bytes, attachmentFormats[kind])) {
    throw new InputError("O conteúdo do arquivo não corresponde ao formato esperado.");
  }
  const filename = randomUUID() + "." + kind;
  await mkdir(folder, { recursive: true });
  await writeFile(path.join(folder, filename), bytes, { flag: "wx" });
  return filename;
}

export async function removeAttachment(reference?: string | null) {
  if (!reference) return;
  if (localAttachment.test(reference)) {
    await unlink(path.join(folder, reference)).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") console.error("Não foi possível limpar o documento local.");
    });
  } else await removePrivateUpload(reference);
}

export async function readLocalAttachment(reference: string) {
  return localAttachment.test(reference) ? readFile(path.join(folder, reference)).catch(() => null) : null;
}

export async function fetchPrivateUpload(reference: string, range?: string | null) {
  const pathname = privateBlobPath(reference);
  const token = process.env.PRIVATE_BLOB_READ_WRITE_TOKEN;
  if (!pathname || !privateUploadRules(pathname) || !token) return null;
  const headers = new Headers({ authorization: "Bearer " + token });
  if (range && /^bytes=\d*-\d*$/.test(range)) headers.set("range", range);
  const response = await fetch(reference, { headers, redirect: "error", cache: "no-store" });
  return response.ok || response.status === 416 ? response : null;
}

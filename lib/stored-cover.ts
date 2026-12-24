import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { del, head } from "@vercel/blob";
import { coverBlobPath, coverExtension, coverFormats, coverLimit, isCoverFilename } from "./cover-options";
import { dataFolder } from "./sqlite";
import { audioMode } from "./stored-audio";
import { InputError } from "./study-input";
import { privateBlobPath } from "./attachment-formats";
import { removePrivateUpload } from "./private-files";
import { r2ObjectKey } from "./r2-ref";
import { matchesFileSignature, SIGNATURE_BYTES } from "./file-signatures";

const folder = path.join(dataFolder, "covers");

export async function storeCover(file: File) {
  const extension = coverExtension(file.name);
  if (!extension || !file.size || file.size > coverLimit) {
    throw new InputError("Escolha uma imagem JPG, PNG, WebP ou AVIF de até 5 MB.");
  }
  const filename = randomUUID() + "." + extension;
  const bytes = Buffer.from(await file.arrayBuffer());
  if (!matchesFileSignature(bytes, coverFormats[extension])) {
    throw new InputError("O conteúdo da imagem não corresponde ao formato esperado.");
  }
  await mkdir(folder, { recursive: true });
  await writeFile(path.join(folder, filename), bytes, { flag: "wx" });
  return filename;
}

export async function verifyCoverBlob(reference: string) {
  const pathname = coverBlobPath(reference);
  const extension = pathname && coverExtension(pathname);
  if (!pathname || !extension || audioMode() !== "blob") throw new InputError("Capa enviada inválida.");
  const blob = await head(pathname).catch(() => null);
  if (!blob || blob.url !== reference || blob.contentType !== coverFormats[extension] || !blob.size || blob.size > coverLimit) {
    throw new InputError("Não foi possível confirmar a capa no armazenamento.");
  }
  const sample = await fetch(blob.url, {
    headers: { range: `bytes=0-${SIGNATURE_BYTES - 1}` },
    redirect: "error",
    cache: "no-store",
  }).catch(() => null);
  if (!sample || !sample.ok) {
    throw new InputError("Não foi possível confirmar a capa no armazenamento.");
  }
  const bytes = new Uint8Array(await sample.arrayBuffer());
  if (!matchesFileSignature(bytes, coverFormats[extension])) {
    throw new InputError("O conteúdo da imagem não corresponde ao formato esperado.");
  }
  return blob.url;
}

export async function removeCover(reference: string | null) {
  if (!reference) return;
  if (r2ObjectKey(reference) || privateBlobPath(reference)) return removePrivateUpload(reference);
  const pathname = coverBlobPath(reference);
  if (pathname && audioMode() === "blob") {
    await del(pathname).catch(() => console.error("Não foi possível remover a capa do Blob."));
  } else if (isCoverFilename(reference)) {
    await unlink(path.join(folder, reference)).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") console.error("Não foi possível remover a capa local.");
    });
  }
}

export async function serveCover(filename: string) {
  const extension = coverExtension(filename);
  if (!extension || !isCoverFilename(filename)) return new Response(null, { status: 404 });
  const bytes = await readFile(path.join(folder, filename)).catch(() => null);
  return bytes ? new Response(new Uint8Array(bytes), { headers: {
    "Content-Type": coverFormats[extension], "X-Content-Type-Options": "nosniff",
    "Cache-Control": "public, max-age=31536000, immutable",
  } }) : new Response(null, { status: 404 });
}

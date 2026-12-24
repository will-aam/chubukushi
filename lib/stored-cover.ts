import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { coverExtension, coverFormats, coverLimit, isCoverFilename } from "./cover-options";
import { dataFolder } from "./sqlite";
import { InputError } from "./study-input";
import { removePrivateUpload } from "./private-files";
import { r2ObjectKey } from "./r2-ref";
import { matchesFileSignature } from "./file-signatures";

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

export async function removeCover(reference: string | null) {
  if (!reference) return;
  if (r2ObjectKey(reference)) return removePrivateUpload(reference);
  if (isCoverFilename(reference)) {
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

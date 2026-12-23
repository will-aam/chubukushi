import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { dataFolder } from "./sqlite";
import { InputError } from "./study-input";

const audioFolder = path.join(dataFolder, "audio");
const mimeTypes = new Map([
  [".mp3", "audio/mpeg"], [".wav", "audio/wav"], [".m4a", "audio/mp4"], [".ogg", "audio/ogg"],
  [".opus", "audio/ogg"], [".webm", "audio/webm"], [".aac", "audio/aac"], [".flac", "audio/flac"],
]);
const audioName = /^[a-f\d-]{36}\.[a-z0-9]+$/;

export async function storeAudio(file: File) {
  const extension = path.extname(file.name).toLowerCase();
  if (!mimeTypes.has(extension)) throw new InputError("Escolha um arquivo MP3, WAV, M4A, OGG, Opus, WebM, AAC ou FLAC.");
  if (file.size > 100 * 1024 * 1024) throw new InputError("O áudio deve ter até 100 MB.");
  const filename = randomUUID() + extension;
  await mkdir(audioFolder, { recursive: true });
  try {
    const stream = Readable.fromWeb(file.stream() as import("node:stream/web").ReadableStream<Uint8Array>);
    await writeFile(path.join(audioFolder, filename), stream, { flag: "wx" });
  } catch (error) {
    await removeAudio(filename);
    throw error;
  }
  return filename;
}

export async function removeAudio(filename: string | null) {
  if (!filename || !audioName.test(filename)) return;
  await unlink(path.join(audioFolder, filename)).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") console.error("Falha ao limpar áudio:", error.message);
  });
}

export async function streamAudio(request: Request, filename: string) {
  const contentType = mimeTypes.get(path.extname(filename));
  if (!audioName.test(filename) || !contentType) return new Response(null, { status: 404 });
  const file = path.join(audioFolder, filename);
  const info = await stat(file).catch(() => null);
  if (!info?.isFile()) return new Response(null, { status: 404 });

  const headers = new Headers({
    "Content-Type": contentType,
    "Accept-Ranges": "bytes",
    "Content-Length": String(info.size),
    "X-Content-Type-Options": "nosniff",
  });
  const range = request.headers.get("range");
  let start = 0;
  let end = info.size - 1;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (match) {
      const [, first, last] = match;
      if (first) {
        start = Number(first);
        if (last) end = Math.min(Number(last), end);
      } else if (last) start = Math.max(0, info.size - Number(last));
      else start = info.size;
    } else start = info.size;

    if (start >= info.size || end < start) {
      return new Response(null, { status: 416, headers: { "Content-Range": "bytes */" + info.size } });
    }
    headers.set("Content-Range", "bytes " + start + "-" + end + "/" + info.size);
    headers.set("Content-Length", String(end - start + 1));
  }

  const body = request.method === "HEAD" || !info.size ? null
    : Readable.toWeb(createReadStream(file, { start, end })) as ReadableStream<Uint8Array>;
  return new Response(body, { status: range ? 206 : 200, headers });
}

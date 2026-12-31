import mammoth from "mammoth";
import { isAdmin } from "../../../../lib/admin";
import { readLocalAttachment } from "../../../../lib/private-files";
import { fetchR2Object, headR2Object, r2Configured, signR2ReadUrl } from "../../../../lib/r2";
import { r2ObjectKey } from "../../../../lib/r2-ref";
import { getStudyFiles } from "../../../../lib/studies";

const responseHeaders = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};
const missing = () => new Response(null, { status: 404, headers: responseHeaders });

export async function GET(request: Request, context: { params: Promise<{ id: string; kind: string }> }) {
  try {
    const { id, kind } = await context.params;
    if (!["pdf", "docx", "audio", "cover"].includes(kind)) return missing();
    const files = await getStudyFiles(id, await isAdmin());
    if (!files) return missing();
    const reference = kind === "pdf" ? files.pdfFile : kind === "docx" ? files.docxFile : kind === "audio" ? files.audio : files.cover;
    if (!reference) return missing();

    const r2Key = r2ObjectKey(reference);
    if (r2Key) {
      if (!r2Configured()) return missing();
      if (kind !== "docx") {
        const isPublicCover = kind === "cover" && files.published;
        if (request.method === "HEAD") {
          const meta = await headR2Object(r2Key);
          if (!meta) return missing();
          const headers = new Headers({
            ...responseHeaders,
            "Cache-Control": isPublicCover ? "public, max-age=31536000, immutable" : "private, no-store",
            "Content-Type": meta.contentType || "application/octet-stream",
            "Content-Length": String(meta.size),
            "Accept-Ranges": "bytes",
          });
          if (kind === "pdf") headers.set("Content-Disposition", "inline");
          return new Response(null, { status: 200, headers });
        }
        if (isPublicCover) {
          const source = await fetchR2Object(r2Key);
          if (!source) return missing();
          const headers = new Headers({
            "Content-Type": source.headers.get("content-type") || "application/octet-stream",
            "Cache-Control": "public, max-age=31536000, immutable",
            "X-Content-Type-Options": "nosniff",
          });
          const length = source.headers.get("content-length");
          if (length) headers.set("Content-Length", length);
          return new Response(source.body, { status: 200, headers });
        }
        const expiresSeconds = files.published ? 3600 : 300;
        const signedUrl = await signR2ReadUrl(r2Key, {
          expiresSeconds,
          contentDisposition: kind === "pdf" ? "inline" : undefined,
          cacheControl: files.published ? "private, max-age=3600" : "private, no-store",
        });
        return new Response(null, { status: 307, headers: { ...responseHeaders, Location: signedUrl } });
      }
    }

    if (kind === "docx") {
      let bytes: Buffer | null;
      if (r2Key) {
        const source = await fetchR2Object(r2Key);
        if (!source) return missing();
        bytes = Buffer.from(await source.arrayBuffer());
      } else {
        bytes = await readLocalAttachment(reference);
      }
      if (!bytes) return missing();
      const { value } = await mammoth.convertToHtml({ buffer: bytes }, { externalFileAccess: false });
      return new Response(`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Documento Word</title><style>
        html{color-scheme:dark}body{background:#121212;color:#f0f0f0;max-width:75ch;margin:auto;padding:24px;font:16px/1.65 system-ui;overflow-wrap:anywhere}img{max-width:100%;height:auto}a{color:#f9a3a9}table{border-collapse:collapse}td,th{border:1px solid #666;padding:6px}
        </style><main>${value}</main></html>`, { headers: {
        ...responseHeaders, "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy": "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:; frame-ancestors 'self'",
      } });
    }

    if (kind !== "pdf") return missing();
    const bytes = await readLocalAttachment(reference);
    return bytes ? new Response(request.method === "HEAD" ? null : new Uint8Array(bytes), { headers: {
      ...responseHeaders, "Content-Type": "application/pdf", "Content-Disposition": "inline",
    } }) : missing();
  } catch {
    return new Response("Não foi possível abrir o arquivo.", { status: 422, headers: responseHeaders });
  }
}

export const HEAD = GET;

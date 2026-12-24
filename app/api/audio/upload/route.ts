import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { denyUnauthorizedMutation } from "../../../../lib/admin";
import { audioLimit, cloudAudioExtension, cloudAudioFormats, isAudioBlobPath } from "../../../../lib/audio-formats";
import { audioMode } from "../../../../lib/stored-audio";
import { coverExtension, coverFormats, coverLimit, isCoverBlobPath } from "../../../../lib/cover-options";
import { privateUploadRules } from "../../../../lib/private-files";
import { isCloudUploadReference, removeUnreferencedCloudUpload } from "../../../../lib/cloud-cleanup";
import { signR2UploadUrl } from "../../../../lib/r2";
import { toR2Reference } from "../../../../lib/r2-ref";

export async function POST(request: Request) {
  const mode = audioMode();
  if (mode === "r2") {
    const denied = await denyUnauthorizedMutation(request);
    if (denied) return denied;
    try {
      const body = await request.json() as { pathname?: unknown; contentType?: unknown; size?: unknown };
      const pathname = typeof body?.pathname === "string" ? body.pathname : "";
      const rules = privateUploadRules(pathname);
      const size = typeof body?.size === "number" ? body.size : 0;
      if (!rules || body?.contentType !== rules.contentType || !Number.isFinite(size) || size <= 0 || size > rules.limit) {
        return Response.json({ error: "Solicitação de envio inválida." }, { status: 400 });
      }
      const uploadUrl = await signR2UploadUrl(pathname, rules.contentType, 900);
      return Response.json({ uploadUrl, reference: toR2Reference(pathname), contentType: rules.contentType });
    } catch {
      return Response.json({ error: "Não foi possível autorizar o envio." }, { status: 400 });
    }
  }

  const isPrivate = new URL(request.url).searchParams.get("access") === "private";
  const token = isPrivate ? process.env.PRIVATE_BLOB_READ_WRITE_TOKEN : process.env.BLOB_READ_WRITE_TOKEN;
  if (mode !== "blob") return Response.json({ error: "Armazenamento de arquivos indisponível." }, { status: 503 });

  try {
    const body = await request.json() as HandleUploadBody;
    if (body?.type !== "blob.generate-client-token") return Response.json({ error: "Solicitação de envio inválida." }, { status: 400 });
    const denied = await denyUnauthorizedMutation(request);
    if (denied) return denied;
    if (!token) return Response.json({ error: "Armazenamento de arquivos indisponível." }, { status: 503 });

    return Response.json(await handleUpload({
      request,
      body,
      token,
      onBeforeGenerateToken: async (pathname) => {
        const privateRules = isPrivate ? privateUploadRules(pathname) : null;
        const audio = isAudioBlobPath(pathname) ? cloudAudioExtension(pathname) : null;
        const cover = isCoverBlobPath(pathname) ? coverExtension(pathname) : null;
        const contentType = isPrivate ? privateRules?.contentType : audio ? cloudAudioFormats[audio] : cover ? coverFormats[cover] : null;
        if (!contentType) throw new Error("Nome de arquivo inválido.");
        return {
          allowedContentTypes: [contentType],
          maximumSizeInBytes: privateRules?.limit ?? (cover ? coverLimit : audioLimit),
          validUntil: Date.now() + 15 * 60 * 1000,
          addRandomSuffix: false,
          allowOverwrite: false,
        };
      },
    }));
  } catch {
    return Response.json({ error: "Não foi possível autorizar o envio." }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  const denied = await denyUnauthorizedMutation(request);
  if (denied) return denied;
  try {
    const body = await request.json() as { references?: unknown };
    if (!Array.isArray(body?.references)) {
      return Response.json({ error: "Solicitação de limpeza inválida." }, { status: 400 });
    }
    const refs = [...new Set(
      body.references
        .filter((item): item is string => typeof item === "string" && isCloudUploadReference(item))
    )].slice(0, 10);
    await Promise.allSettled(refs.map((ref) => removeUnreferencedCloudUpload(ref)));
    return new Response(null, { status: 204 });
  } catch {
    return Response.json({ error: "Não foi possível limpar os arquivos." }, { status: 400 });
  }
}

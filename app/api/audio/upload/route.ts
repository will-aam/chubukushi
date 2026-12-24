import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { denyUnauthorizedMutation } from "../../../../lib/admin";
import { audioLimit, cloudAudioExtension, cloudAudioFormats, isAudioBlobPath } from "../../../../lib/audio-formats";
import { audioMode } from "../../../../lib/stored-audio";
import { coverExtension, coverFormats, coverLimit, isCoverBlobPath } from "../../../../lib/cover-options";
import { privateUploadRules } from "../../../../lib/private-files";

export async function POST(request: Request) {
  const isPrivate = new URL(request.url).searchParams.get("access") === "private";
  const token = isPrivate ? process.env.PRIVATE_BLOB_READ_WRITE_TOKEN : process.env.BLOB_READ_WRITE_TOKEN;
  if (audioMode() !== "blob") return Response.json({ error: "Armazenamento de arquivos indisponível." }, { status: 503 });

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

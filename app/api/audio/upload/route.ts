import { denyUnauthorizedMutation } from "../../../../lib/admin";
import { audioMode } from "../../../../lib/stored-audio";
import { privateUploadRules } from "../../../../lib/private-files";
import { isCloudUploadReference, removeUnreferencedCloudUpload } from "../../../../lib/cloud-cleanup";
import { signR2UploadUrl } from "../../../../lib/r2";
import { toR2Reference } from "../../../../lib/r2-ref";

export async function POST(request: Request) {
  if (audioMode() !== "r2") {
    return Response.json({ error: "Armazenamento de arquivos indisponível." }, { status: 503 });
  }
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

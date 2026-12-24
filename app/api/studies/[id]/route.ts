import { removeStoredAudio } from "../../../../lib/stored-audio";
import { removeCover } from "../../../../lib/stored-cover";
import { removeAttachment } from "../../../../lib/private-files";
import { deleteStudy, getStudy } from "../../../../lib/studies";
import { databaseError, saveStudy } from "../../../../lib/study-http";
import { denyUnauthorizedMutation, isAdmin } from "../../../../lib/admin";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  try {
    const study = await getStudy((await context.params).id, await isAdmin());
    if (!study) return Response.json({ message: "Estudo não encontrado." }, { status: 404 });
    return Response.json(study, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return databaseError();
  }
}

export async function PUT(request: Request, context: Context) {
  const denied = await denyUnauthorizedMutation(request);
  if (denied) return denied;
  return saveStudy(request, (await context.params).id);
}

export async function DELETE(request: Request, context: Context) {
  const denied = await denyUnauthorizedMutation(request);
  if (denied) return denied;
  try {
    const study = await deleteStudy((await context.params).id);
    if (!study) return Response.json({ message: "Estudo não encontrado." }, { status: 404 });
    await Promise.all([removeStoredAudio(study.audio), removeCover(study.cover), removeAttachment(study.pdfFile), removeAttachment(study.docxFile)]);
    return new Response(null, { status: 204 });
  } catch {
    return databaseError();
  }
}

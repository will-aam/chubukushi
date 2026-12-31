import { denyUnauthorizedMutation, isAdmin } from "../../../../../lib/admin";
import { getDocument, updateStudyDocument } from "../../../../../lib/studies";
import { databaseError } from "../../../../../lib/study-http";
import { InputError, validateStudyDocumentHtml } from "../../../../../lib/study-input";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  if (!(await isAdmin())) {
    return Response.json({ message: "Entre em /admin para gerenciar os estudos." }, { status: 401 });
  }
  try {
    const document = await getDocument((await context.params).id, true);
    if (!document) {
      return Response.json({ message: "Documento não encontrado." }, { status: 404 });
    }
    return Response.json(
      { html: document.html },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch {
    return databaseError();
  }
}

export async function PUT(request: Request, context: Context) {
  const denied = await denyUnauthorizedMutation(request);
  if (denied) return denied;
  try {
    const body = await request.json().catch(() => {
      throw new InputError("Não foi possível ler o documento enviado.");
    }) as { html?: unknown } | null;
    if (!body || typeof body.html !== "string") {
      throw new InputError("Selecione um documento HTML completo.");
    }
    const html = validateStudyDocumentHtml(body.html);
    const updated = await updateStudyDocument((await context.params).id, html);
    if (!updated) {
      return Response.json({ message: "Estudo não encontrado." }, { status: 404 });
    }
    return Response.json(
      { ok: true, size: Buffer.byteLength(html, "utf8") },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    if (error instanceof InputError) {
      return Response.json({ message: error.message }, { status: 400 });
    }
    console.error("Falha ao atualizar documento HTML.", {
      type: error instanceof Error ? error.name : typeof error,
      code: error instanceof Error && "code" in error ? error.code : undefined,
    });
    return databaseError();
  }
}

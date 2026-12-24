import { denyUnauthorizedMutation } from "../../../lib/admin";
import { deleteCollection, saveCollection } from "../../../lib/collections";
import { InputError } from "../../../lib/study-input";
import type { CollectionKind } from "../../../lib/types";

async function mutate(request: Request) {
  const denied = await denyUnauthorizedMutation(request);
  if (denied) return denied;

  try {
    const body: unknown = await request.json().catch(() => null);
    if (!body || typeof body !== "object") throw new InputError("Dados da coleção inválidos.");
    const form = body as Record<string, unknown>;
    const id = typeof form.id === "string" && /^[a-f\d-]{36}$/.test(form.id) ? form.id : undefined;
    if (request.method !== "POST" && !id) throw new InputError("Coleção inválida.");

    if (request.method === "DELETE" && id) {
      return await deleteCollection(id) ? new Response(null, { status: 204 }) : collectionNotFound();
    }

    const title = typeof form.title === "string" ? form.title.trim() : "";
    const description = typeof form.description === "string" ? form.description.trim() : "";
    if (!title || title.length > 120 || description.length > 500 || (form.kind !== "series" && form.kind !== "playlist")) {
      throw new InputError("Preencha o título, o tipo e a descrição dentro dos limites do formulário.");
    }
    const ids = form.studyIds;
    if (!Array.isArray(ids) || ids.length < 1 || ids.length > 100
      || ids.some((value) => typeof value !== "string" || !/^[a-z\d-]{1,120}$/i.test(value))
      || new Set(ids).size !== ids.length) {
      throw new InputError("Selecione entre 1 e 100 estudos diferentes.");
    }

    const result = await saveCollection({ title, description, kind: form.kind as CollectionKind, studyIds: ids },
      request.method === "PUT" ? id : undefined);
    return result ? Response.json(result, { status: request.method === "POST" ? 201 : 200 }) : collectionNotFound();
  } catch (error) {
    if (error instanceof InputError) return Response.json({ message: error.message }, { status: 400 });
    return Response.json({ message: "Não foi possível salvar a coleção. Tente novamente." }, { status: 500 });
  }
}

function collectionNotFound() {
  return Response.json({ message: "Coleção não encontrada." }, { status: 404 });
}

export const POST = mutate;
export const PUT = mutate;
export const DELETE = mutate;

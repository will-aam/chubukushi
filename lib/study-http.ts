import { removeAudio, storeAudio } from "./audio";
import { createStudy, updateStudy } from "./studies";
import { audioMode, removeStoredAudio, verifyBlob } from "./stored-audio";
import { InputError, notesRequired, readStudyDocument } from "./study-input";
import { coverPreset } from "./cover-options";
import { removeCover, storeCover, verifyCoverBlob } from "./stored-cover";

export async function saveStudy(request: Request, id?: string) {
  let localAudio: string | null = null;
  let localCover: string | null = null;
  try {
    const data = await request.formData().catch(() => {
      throw new InputError("Não foi possível ler o formulário.");
    });
    function field(name: string) {
      const value = data.get(name);
      return typeof value === "string" ? value.trim() : "";
    }
    const subcategory = field("subcategory");
    const seen = new Set<string>();
    const tags = field("tags").split(/[,\n]/).map((tag) => tag.trim()).filter((tag) => {
      const key = tag.toLocaleLowerCase("pt-BR");
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    const fields = {
      title: field("title"), category: field("category"), summary: field("summary"), notes: field("notes"),
      subcategory: data.has("subcategory") ? subcategory : undefined,
      tags: data.has("tags") ? tags.join("\n") : undefined,
    };
    if (!fields.title || !fields.category || fields.title.length > 120 || fields.category.length > 40
      || fields.summary.length > 260 || fields.notes.length > 30000) {
      throw new InputError("Preencha título, tópico e anotações dentro dos limites do formulário.");
    }
    if (subcategory.length > 60 || tags.length > 12 || tags.some((tag) => tag.length > 40)) {
      throw new InputError("Use até 60 caracteres na subcategoria e até 12 tags de no máximo 40 caracteres cada.");
    }
    const document = data.get("document");
    const html = document instanceof File && (document.name || document.size) ? await readStudyDocument(document) : undefined;
    if (!id && !fields.notes && !html) throw new InputError(notesRequired);

    const choice = field("coverChoice");
    let cover: string | null | undefined;
    if (choice === "none") cover = null;
    else if (choice === "custom") {
      const uploadedCover = field("uploadedCover");
      const file = data.get("coverFile");
      if (uploadedCover) cover = await verifyCoverBlob(uploadedCover);
      else if (file instanceof File && file.size && audioMode() === "local") {
        localCover = await storeCover(file);
        cover = localCover;
      } else throw new InputError("Selecione uma imagem para a capa.");
    } else if (choice) {
      const preset = coverPreset(choice);
      if (!preset) throw new InputError("Selecione uma capa disponível.");
      cover = preset.id;
    }

    const file = data.get("audio");
    const uploaded = field("uploadedAudio");
    if (file instanceof File && file.size) {
      if (uploaded || audioMode() !== "local") throw new InputError("Envie o áudio pelo armazenamento do painel.");
      localAudio = await storeAudio(file);
    }
    const audio = uploaded ? await verifyBlob(uploaded) : localAudio;

    if (!id) return Response.json(await createStudy(fields, audio, html, cover), { status: 201 });

    const nextAudio = audio ?? (data.get("removeAudio") === "true" ? null : undefined);
    const result = await updateStudy(id, fields, nextAudio, html, cover);
    if (!result) {
      await Promise.all([removeAudio(localAudio), removeCover(localCover)]);
      return Response.json({ message: "Estudo não encontrado." }, { status: 404 });
    }
    await Promise.all([removeStoredAudio(result.obsoleteAudio), removeCover(result.obsoleteCover)]);
    return Response.json(result.study);
  } catch (error) {
    await Promise.all([removeAudio(localAudio), removeCover(localCover)]);
    if (error instanceof InputError) return Response.json({ message: error.message }, { status: 400 });
    console.error("Falha ao salvar estudo.", {
      type: error instanceof Error ? error.name : typeof error,
      code: error instanceof Error && "code" in error ? error.code : undefined,
    });
    return databaseError();
  }
}

export function databaseError() {
  return Response.json({ message: "Não foi possível acessar os estudos. Verifique a configuração do banco e tente novamente." }, { status: 500 });
}

import { removeAudio, storeAudio } from "./audio";
import { createStudy, updateStudy } from "./studies";
import { audioMode, removeStoredAudio, verifyBlob } from "./stored-audio";
import { InputError, notesRequired, readStudyDocument } from "./study-input";

export async function saveStudy(request: Request, id?: string) {
  let localAudio: string | null = null;
  try {
    const data = await request.formData().catch(() => {
      throw new InputError("Não foi possível ler o formulário.");
    });
    function field(name: string) {
      const value = data.get(name);
      return typeof value === "string" ? value.trim() : "";
    }
    const fields = { title: field("title"), category: field("category"), summary: field("summary"), notes: field("notes") };
    if (!fields.title || !fields.category || fields.title.length > 120 || fields.category.length > 40
      || fields.summary.length > 260 || fields.notes.length > 30000) {
      throw new InputError("Preencha título, tópico e anotações dentro dos limites do formulário.");
    }
    const document = data.get("document");
    const html = document instanceof File && (document.name || document.size) ? await readStudyDocument(document) : undefined;
    if (!id && !fields.notes && !html) throw new InputError(notesRequired);

    const file = data.get("audio");
    const uploaded = field("uploadedAudio");
    if (file instanceof File && file.size) {
      if (uploaded || audioMode() !== "local") throw new InputError("Envie o áudio pelo armazenamento do painel.");
      localAudio = await storeAudio(file);
    }
    const audio = uploaded ? await verifyBlob(uploaded) : localAudio;

    if (!id) return Response.json(await createStudy(fields, audio, html), { status: 201 });

    const nextAudio = audio ?? (data.get("removeAudio") === "true" ? null : undefined);
    const result = await updateStudy(id, fields, nextAudio, html);
    if (!result) {
      await removeAudio(localAudio);
      return Response.json({ message: "Estudo não encontrado." }, { status: 404 });
    }
    await removeStoredAudio(result.obsoleteAudio);
    return Response.json(result.study);
  } catch (error) {
    await removeAudio(localAudio);
    if (error instanceof InputError) return Response.json({ message: error.message }, { status: 400 });
    return databaseError();
  }
}

export function databaseError() {
  return Response.json({ message: "Não foi possível acessar os estudos. Verifique a configuração do banco e tente novamente." }, { status: 500 });
}

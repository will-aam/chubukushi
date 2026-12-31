import { removeAudio, storeAudio } from "./audio";
import { createStudy, updateStudy, type StudyChange } from "./studies";
import { audioMode, removeStoredAudio } from "./stored-audio";
import { InputError, readStudyDocument } from "./study-input";
import { coverPreset, defaultCoverPresetId } from "./cover-options";
import { removeCover, storeCover } from "./stored-cover";
import { attachmentKind } from "./attachment-formats";
import { isPrivateUploadReference, removeAttachment, storeAttachment, verifyPrivateUpload } from "./private-files";
import { isCloudUploadReference, removeUnreferencedCloudUpload } from "./cloud-cleanup";

export async function saveStudy(request: Request, id?: string) {
  let localAudio: string | null = null;
  let localCover: string | null = null;
  const localDocuments: string[] = [];
  let saved = false;
  let candidateCloudRefs: string[] = [];
  const cleanLocal = () => Promise.all([removeAudio(localAudio), removeCover(localCover), ...localDocuments.map(removeAttachment)]);
  const cleanCloudUploads = () => Promise.allSettled(candidateCloudRefs.map((ref) => removeUnreferencedCloudUpload(ref)));
  try {
    const data = await request.formData().catch(() => {
      throw new InputError("Não foi possível ler o formulário.");
    });
    function field(name: string) {
      const value = data.get(name);
      return typeof value === "string" ? value.trim() : "";
    }
    candidateCloudRefs = [...new Set(
      [field("pdfRef"), field("docxRef"), field("uploadedCover"), field("uploadedAudio")]
        .filter((ref) => isCloudUploadReference(ref))
    )];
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
    if (!fields.title || fields.title.length > 120 || fields.category.length > 40
      || fields.summary.length > 260 || fields.notes.length > 30000) {
      throw new InputError("Preencha título, tópico e anotações dentro dos limites do formulário.");
    }
    if (subcategory.length > 60 || tags.length > 12 || tags.some((tag) => tag.length > 40)) {
      throw new InputError("Use até 60 caracteres na subcategoria e até 12 tags de no máximo 40 caracteres cada.");
    }
    const intent = field("intent");
    const published = intent === "draft" ? false : intent === "publish" ? true : undefined;
    const removeDocument = data.get("removeDocument") === "true";
    const document = data.get("document");
    const html = document instanceof File && (document.name || document.size)
      ? await readStudyDocument(document)
      : removeDocument ? null : undefined;
    const change: StudyChange = { html, published };
    if (data.has("seriesId")) {
      const seriesId = field("seriesId");
      const episodeNumber = field("episodeNumber");
      if (seriesId && !/^[a-f\d-]{36}$/.test(seriesId)) throw new InputError("Selecione uma série válida.");
      if (seriesId && episodeNumber && !/^(?:[1-9]\d?|100)$/.test(episodeNumber)) throw new InputError("Selecione um número de episódio válido.");
      change.episode = seriesId ? { seriesId, number: episodeNumber ? Number(episodeNumber) : null } : null;
    }

    for (const kind of ["pdf", "docx"] as const) {
      const ref = field(kind + "Ref");
      const input = data.get(kind);
      const inputFile = input instanceof File && input.name ? input : null;
      const removeFlag = data.get(kind === "pdf" ? "removePdf" : "removeDocx") === "true";
      if (!ref && !inputFile) {
        if (removeFlag) {
          change[kind + "File" as "pdfFile" | "docxFile"] = null;
          change[kind + "Name" as "pdfName" | "docxName"] = null;
        }
        continue;
      }
      const name = ref ? field(kind + "Name") : inputFile!.name;
      if (attachmentKind(name) !== kind || name.length > 180) throw new InputError("Nome de documento inválido.");
      if (ref) change[kind + "File" as "pdfFile" | "docxFile"] = await verifyPrivateUpload(ref, kind);
      else if (inputFile && audioMode() === "local") {
        const local = await storeAttachment(inputFile, kind);
        localDocuments.push(local);
        change[kind + "File" as "pdfFile" | "docxFile"] = local;
      } else throw new InputError("Envie o documento pelo armazenamento do painel.");
      change[kind + "Name" as "pdfName" | "docxName"] = name;
    }

    const choice = field("coverChoice");
    let cover: string | null | undefined;
    if (choice === "none") cover = defaultCoverPresetId;
    else if (choice === "custom") {
      const uploadedCover = field("uploadedCover");
      const file = data.get("coverFile");
      if (uploadedCover && isPrivateUploadReference(uploadedCover)) cover = await verifyPrivateUpload(uploadedCover, "cover");
      else if (file instanceof File && file.size && audioMode() === "local") {
        localCover = await storeCover(file);
        cover = localCover;
      } else throw new InputError("Selecione uma imagem para a capa.");
    } else if (choice) {
      const preset = coverPreset(choice);
      if (!preset) throw new InputError("Selecione uma capa disponível.");
      cover = preset.id;
    } else if (!id) {
      cover = defaultCoverPresetId;
    }

    const file = data.get("audio");
    const uploaded = field("uploadedAudio");
    if (file instanceof File && file.size) {
      if (uploaded || audioMode() !== "local") throw new InputError("Envie o áudio pelo armazenamento do painel.");
      localAudio = await storeAudio(file);
    }
    if (uploaded && !isPrivateUploadReference(uploaded)) throw new InputError("Áudio enviado inválido.");
    const audio = uploaded ? await verifyPrivateUpload(uploaded, "audio") : localAudio;

    change.cover = cover;
    change.audio = audio ?? (data.get("removeAudio") === "true" ? null : undefined);

    if (!id) {
      const created = await createStudy(fields, change);
      saved = true;
      return Response.json(created, { status: 201 });
    }
    const result = await updateStudy(id, fields, change);
    if (!result) {
      await Promise.all([cleanLocal(), cleanCloudUploads()]);
      return Response.json({ message: "Estudo não encontrado.", cleanedUploads: candidateCloudRefs.length > 0 }, { status: 404 });
    }
    saved = true;
    await Promise.all([
      removeStoredAudio(result.obsolete.audio), removeCover(result.obsolete.cover),
      removeAttachment(result.obsolete.pdfFile), removeAttachment(result.obsolete.docxFile),
    ]);
    return Response.json(result.study);
  } catch (error) {
    await cleanLocal();
    if (error instanceof InputError) {
      if (!saved) await cleanCloudUploads();
      return Response.json({ message: error.message, cleanedUploads: !saved && candidateCloudRefs.length > 0 }, { status: 400 });
    }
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

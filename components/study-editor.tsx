"use client";

import { useEffect, useRef, useState } from "react";
import { FileCode, FileText, Headphones, Image as ImageIcon, Upload, X } from "lucide-react";
import type { FormEvent, KeyboardEvent } from "react";
import type { SavedStudy, Study, StudyCollection, TaxonomyEntry } from "../lib/types";
import { audioLimit, cloudAudioExtension, cloudAudioFormats } from "../lib/audio-formats";
import type { AudioMode } from "../lib/audio-formats";
import { notesRequired, readStudyDocument } from "../lib/study-input";
import { coverExtension, coverFormats, coverLimit } from "../lib/cover-options";
import { CoverPicker } from "./cover-picker";
import { attachmentFormats, attachmentKind, attachmentLimit } from "../lib/attachment-formats";
import { matchesFileSignature, SIGNATURE_BYTES } from "../lib/file-signatures";

const editorTabs = [
  { id: "content", label: "Conteúdo", icon: FileText },
  { id: "cover", label: "Capa", icon: ImageIcon },
  { id: "audio", label: "Áudio", icon: Headphones },
  { id: "documents", label: "Documentos", icon: FileCode },
] as const;

type EditorTab = typeof editorTabs[number]["id"];

export function StudyEditor({ study, topics, taxonomy, series, uploadMode, onClose, onSave }: {
  study?: Study;
  topics: string[];
  taxonomy: TaxonomyEntry[];
  series: StudyCollection[];
  uploadMode: AudioMode;
  onClose: () => void;
  onSave: (study: SavedStudy) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLInputElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const organization = useRef<HTMLDetailsElement>(null);
  const [dirty, setDirty] = useState(false);
  const [activeTab, setActiveTab] = useState<EditorTab>("content");
  const [saving, setSaving] = useState(false);
  const [coverCompressing, setCoverCompressing] = useState(false);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState<number>();
  const [category, setCategory] = useState(study?.category ?? "");
  const [seriesId, setSeriesId] = useState(study?.draftEpisode?.seriesId ?? "");
  const [episodeNumber, setEpisodeNumber] = useState(study?.draftEpisode?.number?.toString() ?? "");
  const selectedSeries = series.find((item) => item.id === seriesId);
  const nextEpisode = (selectedSeries?.studyIds.length ?? 0) + 1;
  const uploaded = useRef(new Map<File, string>());
  const savedRef = useRef(false);
  const compressedCoverRef = useRef<File | null>(null);

  function cleanupCloudRefs(references: string[]) {
    const unique = [...new Set(references.filter(Boolean))];
    if (!unique.length) return;
    fetch("/api/audio/upload", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ references: unique }),
      keepalive: true,
    }).catch(() => {});
  }

  useEffect(() => {
    dialog.current?.showModal();
    if (window.matchMedia("(pointer: fine)").matches) title.current?.focus();
    const uploadedMap = uploaded.current;
    const onPageHide = () => {
      if (!savedRef.current && uploadedMap.size > 0) {
        cleanupCloudRefs([...uploadedMap.values()]);
        uploadedMap.clear();
      }
    };
    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      if (!savedRef.current && uploadedMap.size > 0) {
        cleanupCloudRefs([...uploadedMap.values()]);
        uploadedMap.clear();
      }
    };
  }, []);

  useEffect(() => {
    if (!dirty) return;
    function warnBeforeLeaving(event: BeforeUnloadEvent) {
      if (savedRef.current) return;
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, [dirty]);

  function dismiss() {
    if (saving) return;
    if (dirty && !window.confirm("Fechar o editor e descartar as alterações que ainda não foram salvas?")) return;
    if (!savedRef.current && uploaded.current.size > 0) {
      cleanupCloudRefs([...uploaded.current.values()]);
      uploaded.current.clear();
    }
    dialog.current?.close();
    onClose();
  }

  function chooseTab(tab: EditorTab) {
    setActiveTab(tab);
    if (body.current) body.current.scrollTop = 0;
  }

  function moveTab(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const count = editorTabs.length;
    const positions: Record<string, number | undefined> = {
      ArrowLeft: (index + count - 1) % count, ArrowRight: (index + 1) % count, Home: 0, End: count - 1,
    };
    const next = positions[event.key];
    if (typeof next !== "number") return;
    event.preventDefault();
    const tab = editorTabs[next].id;
    chooseTab(tab);
    dialog.current?.querySelector<HTMLButtonElement>("#editor-tab-" + tab)?.focus();
  }

  function showFieldError(tab: EditorTab, message: string, field: Element | null) {
    chooseTab(tab);
    setError(message);
    if (organization.current?.contains(field)) organization.current.open = true;
    if (field instanceof HTMLElement) requestAnimationFrame(() => field.focus());
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || coverCompressing) return;
    const form = event.currentTarget;
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const draft = submitter instanceof HTMLButtonElement && submitter.value === "draft";
    const data = new FormData(form);
    data.set("intent", draft ? "draft" : "publish");
    for (const [name, message] of [["title", "Informe o título do estudo."], ["category", "Informe a categoria do estudo."]]) {
      if (draft && name === "category") continue;
      const input = form.elements.namedItem(name);
      if (input instanceof HTMLInputElement && (!input.value.trim() || !input.validity.valid)) {
        showFieldError("content", message, input);
        return;
      }
    }
    const textField = (name: string) => {
      const value = data.get(name);
      return typeof value === "string" ? value.trim() : "";
    };
    if (textField("title").length > 120) {
      showFieldError("content", "O título deve ter até 120 caracteres.", form.elements.namedItem("title") as Element | null);
      return;
    }
    if (textField("category").length > 40) {
      showFieldError("content", "A categoria deve ter até 40 caracteres.", form.elements.namedItem("category") as Element | null);
      return;
    }
    if (textField("subcategory").length > 60) {
      showFieldError("content", "Use até 60 caracteres na subcategoria.", form.elements.namedItem("subcategory") as Element | null);
      return;
    }
    if (textField("summary").length > 260) {
      showFieldError("content", "O resumo deve ter até 260 caracteres.", form.elements.namedItem("summary") as Element | null);
      return;
    }
    if (textField("notes").length > 30000) {
      showFieldError("content", "As anotações devem ter até 30.000 caracteres.", form.elements.namedItem("notes") as Element | null);
      return;
    }
    const seenTags = new Set<string>();
    const parsedTags = textField("tags").split(/[,\n]/).map((tag) => tag.trim()).filter((tag) => {
      const key = tag.toLocaleLowerCase("pt-BR");
      if (!key || seenTags.has(key)) return false;
      seenTags.add(key);
      return true;
    });
    if (parsedTags.length > 12 || parsedTags.some((tag) => tag.length > 40)) {
      showFieldError("content", "Use até 12 tags de no máximo 40 caracteres cada.", form.elements.namedItem("tags") as Element | null);
      return;
    }
    if (!study?.published && seriesId) {
      if (!selectedSeries) {
        showFieldError("content", "A série escolhida não está mais disponível. Selecione outra série ou escolha ‘Sem série’.", form.elements.namedItem("seriesId") as Element | null);
        return;
      }
      if (!draft) {
        if (nextEpisode > 100) {
          showFieldError("content", "A série atingiu o limite de 100 episódios.", form.elements.namedItem("seriesId") as Element | null);
          return;
        }
        const parsedEpisode = episodeNumber ? Number(episodeNumber) : null;
        if (parsedEpisode !== null && (!Number.isInteger(parsedEpisode) || parsedEpisode < 1 || parsedEpisode > nextEpisode)) {
          showFieldError("content", `Escolha um número de episódio entre 1 e ${nextEpisode}, ou use a próxima posição.`, form.elements.namedItem("episodeNumber") as Element | null);
          return;
        }
      }
    }
    const selectionHtml = data.get("document");
    const document = selectionHtml instanceof File && selectionHtml.name ? selectionHtml : null;
    if (!document) data.delete("document");
    const selection = data.get("audio");
    const file = selection instanceof File && selection.size ? selection : null;
    const documents: { kind: "pdf" | "docx"; file: File }[] = [];
    for (const kind of ["pdf", "docx"] as const) {
      const selected = data.get(kind);
      if (selected instanceof File && selected.name) {
        if (attachmentKind(selected.name) !== kind || !selected.size || selected.size > attachmentLimit || selected.name.length > 180) {
          showFieldError("documents", "Selecione um " + kind.toUpperCase() + " de até 10 MB.", form.querySelector("#attachment-" + kind));
          return;
        }
        documents.push({ kind, file: selected });
      }
      if (!(selected instanceof File && selected.name) || uploadMode !== "local") data.delete(kind);
    }
    const hasExistingDocument = Boolean(study?.document && data.get("removeDocument") !== "true");
    const hasExistingPdf = Boolean(study?.attachments?.pdf && data.get("removePdf") !== "true");
    const hasExistingDocx = Boolean(study?.attachments?.docx && data.get("removeDocx") !== "true");
    const hasExistingAudio = Boolean(study?.audio && data.get("removeAudio") !== "true");
    if (!draft && !document && !hasExistingDocument && !documents.length && !hasExistingPdf && !hasExistingDocx
      && !file && !hasExistingAudio && !String(data.get("notes") ?? "").trim()) {
      showFieldError("content", notesRequired, form.querySelector("textarea"));
      return;
    }
    const selectedCover = compressedCoverRef.current ?? data.get("coverFile");
    const coverFile = data.get("coverChoice") === "custom" && selectedCover instanceof File && selectedCover.size ? selectedCover : null;
    const imageExtension = coverFile ? coverExtension(coverFile.name) : null;
    if (data.get("coverChoice") === "custom" && (!coverFile || !imageExtension || coverFile.size > coverLimit)) {
      showFieldError("cover", "Escolha uma imagem JPG, PNG, WebP ou AVIF de até 5 MB.", form.querySelector("#cover-file"));
      return;
    }
    if (!coverFile || uploadMode !== "local") data.delete("coverFile");
    else data.set("coverFile", coverFile);
    if (file && file.size > audioLimit) {
      showFieldError("audio", "O áudio deve ter até 100 MB.", form.querySelector("#audio-file"));
      return;
    }
    const isR2 = uploadMode === "r2";
    const extension = file ? cloudAudioExtension(file.name) : null;
    if (file && isR2 && !extension) {
      showFieldError("audio", "Selecione um arquivo MP3 ou M4A.", form.querySelector("#audio-file"));
      return;
    }
    if (!file || uploadMode !== "local") data.delete("audio");
    setSaving(true);
    setError("");
    let uploadTab: EditorTab | undefined;
    async function sendR2(source: File, pathname: string, contentType: string, trackProgress = false) {
      const cached = uploaded.current.get(source);
      if (cached) return cached;
      const authorization = await fetch("/api/audio/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pathname, contentType, size: source.size }),
      });
      const payload = await authorization.json().catch(() => null) as { uploadUrl?: string; reference?: string; error?: string } | null;
      if (!authorization.ok || !payload?.uploadUrl || !payload.reference) {
        throw new Error(payload?.error || "Não foi possível autorizar o envio.");
      }
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("PUT", payload.uploadUrl!);
        xhr.setRequestHeader("Content-Type", contentType);
        if (trackProgress) {
          xhr.upload.onprogress = (event) => {
            if (event.lengthComputable) setProgress(Math.round((event.loaded / event.total) * 100));
          };
        }
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) resolve();
          else reject(new Error("Não foi possível enviar o arquivo para o armazenamento."));
        };
        xhr.onerror = () => reject(new Error("Falha de rede ao enviar o arquivo."));
        xhr.onabort = () => reject(new Error("Envio cancelado."));
        xhr.send(source);
      });
      uploaded.current.set(source, payload.reference);
      return payload.reference;
    }
    const submittedRefs = new Set<string>();
    const hasValidSignature = async (source: File, expectedContentType: string) => {
      const header = new Uint8Array(await source.slice(0, SIGNATURE_BYTES).arrayBuffer());
      return matchesFileSignature(header, expectedContentType);
    };
    try {
      if (document) {
        uploadTab = "content";
        await readStudyDocument(document);
      }
      if (coverFile && imageExtension) {
        uploadTab = "cover";
        if (!(await hasValidSignature(coverFile, coverFormats[imageExtension]))) {
          throw new Error("O arquivo de capa não corresponde a uma imagem válida.");
        }
      }
      if (file && extension && isR2) {
        uploadTab = "audio";
        if (!(await hasValidSignature(file, cloudAudioFormats[extension]))) {
          throw new Error("O arquivo de áudio não corresponde a um MP3 ou M4A válido.");
        }
      }
      for (const { kind, file: attachment } of documents) {
        uploadTab = "documents";
        if (!(await hasValidSignature(attachment, attachmentFormats[kind]))) {
          throw new Error("O documento selecionado não corresponde a um " + kind.toUpperCase() + " válido.");
        }
      }
      if (coverFile && imageExtension && isR2) {
        uploadTab = "cover";
        const ref = await sendR2(coverFile, "study-covers/" + crypto.randomUUID() + "." + imageExtension, coverFormats[imageExtension]);
        submittedRefs.add(ref);
        data.set("uploadedCover", ref);
      }
      if (file && extension && isR2) {
        uploadTab = "audio";
        setProgress(0);
        const ref = await sendR2(file, "study-audio/" + crypto.randomUUID() + "." + extension, cloudAudioFormats[extension], true);
        submittedRefs.add(ref);
        data.set("uploadedAudio", ref);
        setProgress(undefined);
      }
      if (isR2) for (const { kind, file: attachment } of documents) {
        uploadTab = "documents";
        const ref = await sendR2(attachment, "study-documents/" + crypto.randomUUID() + "." + kind, attachmentFormats[kind]);
        submittedRefs.add(ref);
        data.set(kind + "Ref", ref);
        data.set(kind + "Name", attachment.name);
      }
      uploadTab = undefined;
      const response = await fetch(study ? "/api/studies/" + encodeURIComponent(study.id) : "/api/studies", {
        method: study ? "PUT" : "POST", body: data,
      });
      const result = await response.json().catch(() => ({})) as SavedStudy & { message?: string; cleanedUploads?: boolean };
      if (!response.ok) {
        if (result?.cleanedUploads || (response.status >= 400 && response.status < 500)) {
          for (const [source, ref] of uploaded.current.entries()) {
            if (submittedRefs.has(ref)) uploaded.current.delete(source);
          }
        }
        throw new Error(result?.message || "Não foi possível salvar.");
      }
      const abandoned = [...uploaded.current.values()].filter((ref) => !submittedRefs.has(ref));
      if (abandoned.length) cleanupCloudRefs(abandoned);
      savedRef.current = true;
      uploaded.current.clear();
      dialog.current?.close();
      onSave(result);
    } catch (reason) {
      if (uploadTab) chooseTab(uploadTab);
      setError(reason instanceof Error ? reason.message : "Não foi possível salvar.");
      setSaving(false);
      setProgress(undefined);
    }
  }

  return (
    <dialog ref={dialog} className="editor" aria-labelledby="editor-title" onCancel={(event) => {
      event.preventDefault();
      dismiss();
    }}>
      <form className="editor-form" onSubmit={submit} onChange={() => setDirty(true)} noValidate>
        <div className="editor-header">
          <div>
            <h2 id="editor-title">{study ? "Editar estudo" : "Novo estudo"}</h2>
            <p className="text-muted">{study?.published ? "Edite os detalhes, a capa e os arquivos do estudo." : "Salve um rascunho para continuar depois ou publique quando estiver pronto."}</p>
          </div>
          <button type="button" className="icon-button" onClick={dismiss} disabled={saving} aria-label="Fechar editor"><X size={20} /></button>
        </div>
        <div className="editor-navigation">
          <div className="editor-tabs" role="tablist" aria-label="Seções do estudo">
            {editorTabs.map(({ id, label, icon: Icon }, index) => (
              <button key={id} type="button" role="tab" id={"editor-tab-" + id} aria-selected={activeTab === id}
                aria-controls={"editor-panel-" + id} tabIndex={activeTab === id ? 0 : -1}
                onClick={() => chooseTab(id)} onKeyDown={(event) => moveTab(event, index)}>
                <Icon size={17} aria-hidden />
                {label}
              </button>
            ))}
          </div>
        </div>
        <div ref={body} className="editor-body">
          <div role="tabpanel" id="editor-panel-content" aria-labelledby="editor-tab-content" hidden={activeTab !== "content"}>
            <label>Título<input ref={title} name="title" defaultValue={study?.title} required maxLength={120} placeholder="O que você estudou?" /></label>
            <div className="upload-area mb-4">
              <div className="mb-2 flex items-center gap-2"><FileCode size={18} /><label htmlFor="document-file">Importar HTML <small>opcional · até 2 MB</small></label></div>
              <input type="file" id="document-file" name="document" accept=".html,.htm,text/html" disabled={saving}
                aria-describedby="document-hint" />
              <p id="document-hint" className="mt-1 text-xs text-muted">
                {study?.document ? "Selecione um arquivo para substituir o HTML atual." : "Use um arquivo completo em UTF-8. Com HTML, as anotações são opcionais."}
              </p>
              {study?.document && (
                <label className="mt-2">
                  <input type="checkbox" name="removeDocument" value="true" className="mr-2" disabled={saving} />
                  Remover o documento HTML atual
                </label>
              )}
            </div>
            <label>Anotações<textarea name="notes" defaultValue={study?.notes} maxLength={30000} rows={4} placeholder="Escreva aqui o que você aprendeu…" /></label>
            <label>Resumo <small>opcional</small><input name="summary" defaultValue={study?.summary} maxLength={260} placeholder="Uma frase sobre o estudo" /></label>
            <details ref={organization} className="editor-organization">
              <summary>Organização <small>Categoria, tags e série</small></summary>
              <div className="editor-organization-fields">
                <div className="grid gap-x-3 sm:grid-cols-2">
                  <label>Categoria<input name="category" value={category} onChange={(event) => setCategory(event.target.value)} maxLength={40} list="study-topics" placeholder="Ex. História do Brasil" /></label>
                  <datalist id="study-topics">{topics.map((topic) => <option key={topic} value={topic} />)}</datalist>
                  <label>Subcategoria <small>opcional</small><input name="subcategory" defaultValue={study?.subcategory} maxLength={60} list="study-subtopics" placeholder="Ex. República" /></label>
                  <datalist id="study-subtopics">{taxonomy.filter((item) => item.category === category && item.subcategory)
                    .map((item) => <option key={item.subcategory} value={item.subcategory} />)}</datalist>
                </div>
                <label>Tags <small>separadas por vírgula</small><input name="tags" defaultValue={study?.tags.join(", ")} maxLength={512} placeholder="Ex. Brizola, CIEPs" /></label>
                {!study?.published && (series.length > 0 || seriesId) && <div className="grid gap-x-3 sm:grid-cols-2">
                  <label>Série <small>opcional</small>
                    <select name="seriesId" value={seriesId} onChange={(event) => {
                      setSeriesId(event.target.value);
                      setEpisodeNumber("");
                    }}>
                      <option value="">Sem série</option>
                      {seriesId && !selectedSeries && <option value={seriesId}>Série indisponível</option>}
                      {series.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
                    </select>
                  </label>
                  {selectedSeries && <label>Número do episódio
                    <select name="episodeNumber" value={episodeNumber} onChange={(event) => setEpisodeNumber(event.target.value)}>
                      <option value="">Próximo episódio ({nextEpisode})</option>
                      {Number(episodeNumber) > nextEpisode && <option value={episodeNumber}>Episódio {episodeNumber} · posição indisponível</option>}
                      {Array.from({ length: Math.min(nextEpisode, 100) }, (_, index) => index + 1).map((number) => (
                        <option key={number} value={number}>Episódio {number}</option>
                      ))}
                    </select>
                  </label>}
                  {selectedSeries && <p className="mb-3 text-xs text-muted sm:col-span-2">
                    {Number(episodeNumber) > 0 && Number(episodeNumber) < nextEpisode
                      ? "Ao publicar, os episódios a partir desta posição avançam uma posição."
                      : "O estudo entra na série quando for publicado."}
                  </p>}
                </div>}
              </div>
            </details>
          </div>
          <div role="tabpanel" id="editor-panel-cover" aria-labelledby="editor-tab-cover" hidden={activeTab !== "cover"}>
            <CoverPicker
              current={study?.cover}
              disabled={saving}
              canUpload={uploadMode !== "unavailable"}
              onChange={() => setDirty(true)}
              onFileChange={(next) => { compressedCoverRef.current = next; }}
              onCompressingChange={setCoverCompressing}
            />
          </div>
          <div role="tabpanel" id="editor-panel-audio" aria-labelledby="editor-tab-audio" hidden={activeTab !== "audio"}>
            <div className="upload-area">
              <div className="mb-2 flex items-center gap-2"><Upload size={18} /><label htmlFor="audio-file">Resumo em áudio <small>{uploadMode === "r2" ? "MP3 ou M4A · até 100 MB" : "opcional · até 100 MB"}</small></label></div>
              {uploadMode === "unavailable" && <p className="text-muted">O armazenamento de áudio ainda não está conectado.</p>}
              <input type="file" id="audio-file" name="audio" disabled={saving || uploadMode === "unavailable"}
                accept={uploadMode === "r2" ? ".mp3,.m4a,audio/mpeg,audio/mp4" : "audio/*,.mp3,.wav,.m4a,.ogg,.opus,.webm,.aac,.flac"} />
              {progress !== undefined && <div className="mt-3">
                <label htmlFor="audio-progress">Enviando áudio · {progress}%</label>
                <progress id="audio-progress" className="w-full accent-red-500" max={100} value={progress} />
              </div>}
            </div>
            {study?.audio && <label className="mt-3"><input type="checkbox" name="removeAudio" value="true" className="mr-2" />Remover o áudio atual</label>}
          </div>
          <div role="tabpanel" id="editor-panel-documents" aria-labelledby="editor-tab-documents" hidden={activeTab !== "documents"}>
            <div className="grid gap-3">
              {(["pdf", "docx"] as const).map((kind) => (
                <div className="upload-area" key={kind}>
                  <label htmlFor={"attachment-" + kind}>{kind === "pdf" ? "Documento PDF" : "Documento Word (DOCX)"} <small>opcional · até 10 MB</small></label>
                  <input type="file" id={"attachment-" + kind} name={kind} accept={"." + kind}
                    disabled={saving || uploadMode === "unavailable"} />
                  {study?.attachments[kind] && (
                    <>
                      <p className="mt-1 break-words text-xs text-muted">Arquivo atual: {study.attachments[kind].name}</p>
                      <label className="mt-2">
                        <input type="checkbox" name={kind === "pdf" ? "removePdf" : "removeDocx"} value="true" className="mr-2" disabled={saving} />
                        Remover o {kind.toUpperCase()} atual
                      </label>
                    </>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="editor-footer">
          {error && <p role="alert" className="mb-3 text-red-300">{error}</p>}
          <div className="editor-actions">
            <button type="button" className="button secondary" onClick={dismiss} disabled={saving}>Cancelar</button>
            {!study?.published && <button type="submit" name="intent" value="draft" className="button secondary" disabled={saving || coverCompressing}>Salvar rascunho</button>}
            <button type="submit" name="intent" value="publish" className="button primary" disabled={saving || coverCompressing}>{coverCompressing ? "Otimizando capa…" : progress !== undefined ? "Enviando áudio · " + progress + "%" : saving ? "Salvando…" : study?.published ? "Salvar alterações" : "Publicar estudo"}</button>
          </div>
        </div>
      </form>
    </dialog>
  );
}

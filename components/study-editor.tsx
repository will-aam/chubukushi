"use client";

import { useEffect, useRef, useState } from "react";
import { FileCode, Upload, X } from "lucide-react";
import { upload } from "@vercel/blob/client";
import type { FormEvent } from "react";
import type { Study } from "../lib/types";
import { audioLimit, cloudAudioExtension, cloudAudioFormats } from "../lib/audio-formats";
import type { AudioMode } from "../lib/audio-formats";
import { notesRequired, readStudyDocument } from "../lib/study-input";
import { coverExtension, coverFormats, coverLimit } from "../lib/cover-options";
import { CoverPicker } from "./cover-picker";

export function StudyEditor({ study, topics, uploadMode, onClose, onSave }: {
  study?: Study;
  topics: string[];
  uploadMode: AudioMode;
  onClose: () => void;
  onSave: (study: Study) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLInputElement>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState<number>();
  const [documentSelected, setDocumentSelected] = useState(false);
  const uploaded = useRef<{ file: File; url: string }>(null);
  const uploadedCover = useRef<{ file: File; url: string }>(null);

  useEffect(() => {
    dialog.current?.showModal();
    if (window.matchMedia("(pointer: fine)").matches) title.current?.focus();
  }, []);

  function dismiss() {
    if (saving) return;
    dialog.current?.close();
    onClose();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const data = new FormData(event.currentTarget);
    const selectionHtml = data.get("document");
    const document = selectionHtml instanceof File && selectionHtml.name ? selectionHtml : null;
    if (!document) {
      data.delete("document");
      if (!study?.document && !String(data.get("notes") ?? "").trim()) {
        setError(notesRequired);
        return;
      }
    }
    const selection = data.get("audio");
    const file = selection instanceof File && selection.size ? selection : null;
    const selectedCover = data.get("coverFile");
    const coverFile = data.get("coverChoice") === "custom" && selectedCover instanceof File && selectedCover.size ? selectedCover : null;
    const imageExtension = coverFile ? coverExtension(coverFile.name) : null;
    if (data.get("coverChoice") === "custom" && (!coverFile || !imageExtension || coverFile.size > coverLimit)) {
      setError("Escolha uma imagem JPG, PNG, WebP ou AVIF de até 5 MB.");
      return;
    }
    if (!coverFile || uploadMode !== "local") data.delete("coverFile");
    if (file && file.size > audioLimit) {
      setError("O áudio deve ter até 100 MB.");
      return;
    }
    const extension = file ? cloudAudioExtension(file.name) : null;
    if (file && uploadMode === "blob" && !extension) {
      setError("Selecione um arquivo MP3 ou M4A.");
      return;
    }
    if (!file || uploadMode !== "local") data.delete("audio");
    setSaving(true);
    setError("");
    try {
      if (document) await readStudyDocument(document);
      if (coverFile && imageExtension && uploadMode === "blob") {
        if (uploadedCover.current?.file !== coverFile) {
          const blob = await upload("study-covers/" + crypto.randomUUID() + "." + imageExtension, coverFile, {
            access: "public",
            handleUploadUrl: "/api/audio/upload",
            contentType: coverFormats[imageExtension],
          });
          uploadedCover.current = { file: coverFile, url: blob.url };
        }
        data.set("uploadedCover", uploadedCover.current.url);
      }
      if (file && extension && uploadMode === "blob") {
        if (uploaded.current?.file !== file) {
          setProgress(0);
          const blob = await upload("study-audio/" + crypto.randomUUID() + "." + extension, file, {
            access: "public",
            handleUploadUrl: "/api/audio/upload",
            contentType: cloudAudioFormats[extension],
            multipart: file.size > 8 * 1024 * 1024,
            onUploadProgress: ({ percentage }) => setProgress(Math.round(percentage)),
          });
          uploaded.current = { file, url: blob.url };
        }
        data.set("uploadedAudio", uploaded.current.url);
        setProgress(undefined);
      }
      const response = await fetch(study ? "/api/studies/" + encodeURIComponent(study.id) : "/api/studies", {
        method: study ? "PUT" : "POST", body: data,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Não foi possível salvar.");
      dialog.current?.close();
      onSave(result);
    } catch (reason) {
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
      <form className="editor-form" onSubmit={submit}>
        <div className="editor-header">
          <div>
            <h2 id="editor-title">{study ? "Editar estudo" : "Novo estudo"}</h2>
            <p className="text-muted">Escreva anotações, importe um HTML ou anexe um resumo em áudio.</p>
          </div>
          <button type="button" className="icon-button" onClick={dismiss} disabled={saving} aria-label="Fechar editor"><X size={20} /></button>
        </div>
        <div className="editor-body">
          <div className="grid gap-x-3 sm:grid-cols-[1.4fr_1fr]">
            <label>Título<input ref={title} name="title" defaultValue={study?.title} required maxLength={120} placeholder="O que você estudou?" /></label>
            <label>Tópico<input name="category" defaultValue={study?.category} required maxLength={40} list="study-topics" placeholder="Ex. Tecnologia" /></label>
            <datalist id="study-topics">{topics.map((topic) => <option key={topic} value={topic} />)}</datalist>
          </div>
          <label>Resumo <small>opcional</small><input name="summary" defaultValue={study?.summary} maxLength={260} placeholder="Uma frase sobre o estudo" /></label>
          <CoverPicker current={study?.cover} disabled={saving} canUpload={uploadMode !== "unavailable"} />
          <label>Anotações<textarea name="notes" defaultValue={study?.notes} required={!study?.document && !documentSelected} maxLength={30000} rows={4} placeholder="Escreva aqui o que você aprendeu…" /></label>
          <div className="upload-area mb-3">
            <div className="mb-2 flex items-center gap-2"><FileCode size={18} /><label htmlFor="document-file">Importar HTML <small>opcional · até 2 MB</small></label></div>
            <input type="file" id="document-file" name="document" accept=".html,.htm,text/html" disabled={saving}
              aria-describedby="document-hint" onChange={(event) => setDocumentSelected(Boolean(event.target.files?.length))} />
            <p id="document-hint" className="mt-1 text-xs text-muted">
              {study?.document ? "Selecione um arquivo para substituir o HTML atual." : "Use um arquivo completo em UTF-8. Com HTML, as anotações são opcionais."}
            </p>
          </div>
          <div className="upload-area">
            <div className="mb-2 flex items-center gap-2"><Upload size={18} /><label htmlFor="audio-file">Resumo em áudio <small>{uploadMode === "blob" ? "MP3 ou M4A · até 100 MB" : "opcional · até 100 MB"}</small></label></div>
            {uploadMode === "unavailable" && <p className="text-muted">O armazenamento de áudio ainda não está conectado.</p>}
            <input type="file" id="audio-file" name="audio" disabled={saving || uploadMode === "unavailable"}
              accept={uploadMode === "blob" ? ".mp3,.m4a,audio/mpeg,audio/mp4" : "audio/*,.mp3,.wav,.m4a,.ogg,.opus,.webm,.aac,.flac"} />
            {progress !== undefined && <div className="mt-3">
              <label htmlFor="audio-progress">Enviando áudio · {progress}%</label>
              <progress id="audio-progress" className="w-full accent-red-500" max={100} value={progress} />
            </div>}
          </div>
          {study?.audio && <label className="mt-3"><input type="checkbox" name="removeAudio" value="true" className="mr-2" />Remover o áudio atual</label>}
        </div>
        <div className="editor-footer">
          {error && <p role="alert" className="mb-3 text-red-300">{error}</p>}
          <div className="editor-actions">
            <button type="button" className="button secondary" onClick={dismiss} disabled={saving}>Cancelar</button>
            <button type="submit" className="button primary" disabled={saving}>{progress !== undefined ? "Enviando áudio · " + progress + "%" : saving ? "Salvando…" : study ? "Salvar alterações" : "Publicar estudo"}</button>
          </div>
        </div>
      </form>
    </dialog>
  );
}

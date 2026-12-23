"use client";

import { useEffect, useRef, useState } from "react";
import { Upload, X } from "lucide-react";
import type { FormEvent } from "react";
import type { Study } from "../lib/types";

export function StudyEditor({ study, topics, onClose, onSave }: {
  study?: Study;
  topics: string[];
  onClose: () => void;
  onSave: (study: Study) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLInputElement>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    dialog.current?.showModal();
    title.current?.focus();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const data = new FormData(event.currentTarget);
    const file = data.get("audio");
    if (file instanceof File && file.size > 100 * 1024 * 1024) {
      setError("O áudio deve ter até 100 MB.");
      return;
    }
    if (file instanceof File && !file.size) data.delete("audio");
    setSaving(true);
    setError("");
    try {
      const response = await fetch(study ? "/api/studies/" + encodeURIComponent(study.id) : "/api/studies", {
        method: study ? "PUT" : "POST", body: data,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Não foi possível salvar.");
      onSave(result);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível salvar.");
      setSaving(false);
    }
  }

  return (
    <dialog ref={dialog} className="editor" aria-labelledby="editor-title" onCancel={(event) => {
      event.preventDefault();
      if (!saving) onClose();
    }}>
      <form onSubmit={submit}>
        <div className="mb-4 flex justify-between gap-3">
          <div>
            <h2 id="editor-title" className="text-2xl font-extrabold">{study ? "Editar estudo" : "Novo estudo"}</h2>
            <p className="text-muted">Escreva suas anotações e adicione um resumo em áudio.</p>
          </div>
          <button type="button" className="icon-button" onClick={onClose} disabled={saving} aria-label="Fechar editor"><X size={20} /></button>
        </div>
        <div className="grid gap-x-3 sm:grid-cols-[1.4fr_1fr]">
          <label>Título<input ref={title} name="title" defaultValue={study?.title} required maxLength={120} placeholder="O que você estudou?" /></label>
          <label>Tópico<input name="category" defaultValue={study?.category} required maxLength={40} list="study-topics" placeholder="Ex. Tecnologia" /></label>
          <datalist id="study-topics">{topics.map((topic) => <option key={topic} value={topic} />)}</datalist>
        </div>
        <label>Resumo <small>opcional</small><input name="summary" defaultValue={study?.summary} maxLength={260} placeholder="Uma frase sobre o estudo" /></label>
        <label>Anotações<textarea name="notes" defaultValue={study?.notes} required maxLength={30000} rows={6} placeholder="Escreva aqui o que você aprendeu…" /></label>
        <div className="upload-area">
          <div className="mb-2 flex items-center gap-2"><Upload size={18} /><label htmlFor="audio-file">Resumo em áudio <small>opcional · até 100 MB</small></label></div>
          <input type="file" id="audio-file" name="audio" accept="audio/*,.mp3,.wav,.m4a,.ogg,.opus,.webm,.aac,.flac" />
        </div>
        {study?.audio && <label className="mt-3"><input type="checkbox" name="removeAudio" value="true" className="mr-2" />Remover o áudio atual</label>}
        {error && <p role="alert" className="mt-3 text-red-300">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className="button secondary" onClick={onClose} disabled={saving}>Cancelar</button>
          <button type="submit" className="button primary" disabled={saving}>{saving ? "Salvando…" : study ? "Salvar alterações" : "Publicar estudo"}</button>
        </div>
      </form>
    </dialog>
  );
}

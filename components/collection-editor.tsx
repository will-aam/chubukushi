"use client";

import { ArrowDown, ArrowUp, Plus, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { Study, StudyCollection } from "../lib/types";

export function CollectionEditor({ collection, studies, onClose, onSave, onDelete }: {
  collection?: StudyCollection;
  studies: Study[];
  onClose: () => void;
  onSave: (collection: StudyCollection) => void;
  onDelete: (id: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [ids, setIds] = useState(() => (collection?.studyIds ?? []).filter((id) => studies.some((study) => study.id === id)));
  const [selected, setSelected] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const available = studies.filter((study) => !ids.includes(study.id));

  useEffect(() => { dialog.current?.showModal(); }, []);

  function close() {
    if (saving) return;
    dialog.current?.close();
    onClose();
  }

  function move(index: number, offset: number) {
    const next = [...ids];
    const to = index + offset;
    [next[index], next[to]] = [next[to], next[index]];
    setIds(next);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    if (!ids.length) {
      setError("Adicione pelo menos um estudo.");
      return;
    }
    const form = new FormData(event.currentTarget);
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/collections", {
        method: collection ? "PUT" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          id: collection?.id, title: form.get("title"), description: form.get("description"),
          kind: form.get("kind"), studyIds: ids,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Não foi possível salvar.");
      dialog.current?.close();
      onSave(result);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível salvar.");
      setSaving(false);
    }
  }

  async function removeCollection() {
    if (!collection || saving || !confirm("Excluir a coleção “" + collection.title + "”? Os estudos continuarão na biblioteca.")) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/collections", {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: collection.id }),
      });
      if (!response.ok) throw new Error("Não foi possível excluir a coleção.");
      dialog.current?.close();
      onDelete(collection.id);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível excluir a coleção.");
      setSaving(false);
    }
  }

  return (
    <dialog ref={dialog} className="editor" aria-labelledby="collection-editor-title"
      onCancel={(event) => { event.preventDefault(); close(); }}>
      <form className="editor-form collection-form" onSubmit={submit}>
        <div className="editor-header">
          <div>
            <h2 id="collection-editor-title">{collection ? "Editar coleção" : "Nova coleção"}</h2>
            <p className="text-muted">Escolha os estudos e a ordem em que vão aparecer.</p>
          </div>
          <button type="button" className="icon-button" onClick={close} disabled={saving} aria-label="Fechar editor da coleção"><X size={20} /></button>
        </div>
        <div className="editor-body">
          <div className="grid gap-x-3 sm:grid-cols-[2fr_1fr]">
            <label>Título<input name="title" required maxLength={120} defaultValue={collection?.title} placeholder="Ex. História do Brasil" /></label>
            <div>
              <label htmlFor="collection-kind">Tipo</label>
              <select id="collection-kind" name="kind" defaultValue={collection?.kind ?? "series"}>
                <option value="series">Série</option><option value="playlist">Playlist</option>
              </select>
            </div>
          </div>
          <label>Descrição <small>opcional</small><textarea name="description" rows={3} maxLength={500} defaultValue={collection?.description} /></label>
          <h3 className="section-title mb-2">Ordem dos estudos</h3>
          <div className="collection-add">
            <div className="min-w-0 flex-1">
              <label htmlFor="collection-study">Estudo da biblioteca</label>
              <select id="collection-study" value={selected} onChange={(event) => setSelected(event.target.value)}>
                <option value="">{available.length ? "Selecione um estudo" : "Nenhum estudo disponível"}</option>
                {available.map((study) => <option key={study.id} value={study.id}>{study.title}</option>)}
              </select>
            </div>
            <button type="button" className="button secondary" disabled={!selected || saving || ids.length === 100} onClick={() => {
              setIds([...ids, selected]);
              setSelected("");
              setError("");
            }}><Plus size={16} />Adicionar</button>
          </div>
          {ids.length > 0 && <ol className="collection-order">
            {ids.map((id, index) => {
              const title = studies.find((study) => study.id === id)?.title ?? "Estudo";
              return <li key={id} className="collection-order-row">
                <span className="collection-position">{index + 1}</span>
                <span className="min-w-0 flex-1 break-words">{title}</span>
                <div className="flex shrink-0">
                  <button type="button" className="icon-button" disabled={saving || index === 0} onClick={() => move(index, -1)} aria-label={"Subir " + title}><ArrowUp size={16} /></button>
                  <button type="button" className="icon-button" disabled={saving || index === ids.length - 1} onClick={() => move(index, 1)} aria-label={"Descer " + title}><ArrowDown size={16} /></button>
                  <button type="button" className="icon-button" disabled={saving} onClick={() => setIds(ids.filter((item) => item !== id))} aria-label={"Remover " + title + " da coleção"}><Trash2 size={16} /></button>
                </div>
              </li>;
            })}
          </ol>}
        </div>
        <div className="editor-footer">
          {error && <p role="alert" className="mb-3 text-red-300">{error}</p>}
          <div className="editor-actions flex-wrap">
            {collection && <button type="button" className="button secondary mr-auto" onClick={removeCollection} disabled={saving}><Trash2 size={15} />Excluir coleção</button>}
            <button type="button" className="button secondary" onClick={close} disabled={saving}>Cancelar</button>
            <button type="submit" className="button primary" disabled={saving}>{saving ? "Salvando…" : "Salvar coleção"}</button>
          </div>
        </div>
      </form>
    </dialog>
  );
}

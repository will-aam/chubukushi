"use client";

import Link from "next/link";
import { FileText, FolderOpen, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import type { FormEvent } from "react";
import type { Study, TaxonomyEntry } from "../lib/types";
import { studyLink } from "./cover";

export type TaxonomyChange = TaxonomyEntry & { action: "add" | "rename" | "delete"; nextName?: string };

export function Organization({ taxonomy, drafts, editDraft, onTaxonomyChange }: {
  taxonomy: TaxonomyEntry[];
  drafts: Study[];
  editDraft: (study: Study) => void;
  onTaxonomyChange: (taxonomy: TaxonomyEntry[], change: TaxonomyChange) => void;
}) {
  const [editing, setEditing] = useState<{ entry: TaxonomyEntry; action: "rename" | "add" }>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const categories = taxonomy.filter((entry) => !entry.subcategory);

  async function change(input: TaxonomyChange, clear?: HTMLFormElement) {
    if (saving) return;
    setSaving(true);
    setError("");
    setStatus("");
    try {
      const response = await fetch("/api/taxonomy", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message);
      onTaxonomyChange(result, input);
      setEditing(undefined);
      clear?.reset();
      setStatus("Organização atualizada.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível atualizar.");
    } finally {
      setSaving(false);
    }
  }

  function addCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    change({ action: "add", category: String(new FormData(form).get("name") ?? ""), subcategory: "" }, form);
  }

  function submitName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    const name = String(new FormData(event.currentTarget).get("name") ?? "");
    if (editing.action === "add") change({ ...editing.entry, action: "add", subcategory: name });
    else change({ ...editing.entry, action: "rename", nextName: name });
  }

  function controls(entry: TaxonomyEntry) {
    const label = entry.subcategory || entry.category;
    return <div className="flex shrink-0 gap-1">
      <button type="button" className="icon-button" aria-label={"Renomear " + label} disabled={saving}
        onClick={() => setEditing({ entry, action: "rename" })}><Pencil size={15} /></button>
      <button type="button" className="icon-button" aria-label={"Excluir " + label} disabled={saving} onClick={() => {
        if (confirm("Excluir “" + label + "”" + (entry.subcategory ? "?" : " e suas subcategorias?"))) change({ ...entry, action: "delete" });
      }}><Trash2 size={15} /></button>
    </div>;
  }

  return <>
    <header className="page-heading">
      <h1>Organizar biblioteca</h1>
      <p className="mt-2 text-muted">Gerencie a classificação dos estudos e retome os episódios em preparação.</p>
    </header>
    <div className="organization-grid">
      <section className="organization-panel" aria-labelledby="taxonomy-heading">
        <h2 id="taxonomy-heading" className="section-title mb-3"><FolderOpen size={19} aria-hidden />Categorias</h2>
        <form className="organization-form" onSubmit={addCategory}>
          <label className="min-w-0 flex-1">Nova categoria<input name="name" required maxLength={40} placeholder="Ex. História do Brasil" /></label>
          <button type="submit" className="button primary" disabled={saving}><Plus size={15} />Criar</button>
        </form>
        {editing && <form key={JSON.stringify(editing)} className="organization-form organization-inline" onSubmit={submitName}>
          <label className="min-w-0 flex-1">{editing.action === "add" ? "Nova subcategoria de " + editing.entry.category : "Novo nome"}
            <input name="name" required autoFocus maxLength={editing.action === "add" || editing.entry.subcategory ? 60 : 40}
              defaultValue={editing.action === "rename" ? editing.entry.subcategory || editing.entry.category : ""} />
          </label>
          <button type="submit" className="button primary" disabled={saving}>Salvar</button>
          <button type="button" className="button secondary" disabled={saving} onClick={() => setEditing(undefined)}>Cancelar</button>
        </form>}
        {error && <p role="alert" className="mb-3 text-sm text-red-300">{error}</p>}
        {status && <p role="status" className="mb-3 text-sm text-muted">{status}</p>}
        {categories.map((entry) => (
          <article key={entry.category} className="organization-category">
            <div className="flex items-center justify-between gap-2">
              <h3 className="min-w-0 break-words font-extrabold">{entry.category}</h3>
              {controls(entry)}
            </div>
            <ul>
              {taxonomy.filter((item) => item.category === entry.category && item.subcategory).map((item) => <li key={item.subcategory} className="flex items-center justify-between gap-2">
                <span className="min-w-0 break-words text-muted">{item.subcategory}</span>{controls(item)}
              </li>)}
            </ul>
            <button type="button" className="organization-add" disabled={saving} onClick={() => setEditing({ entry, action: "add" })}><Plus size={14} />Adicionar subcategoria</button>
          </article>
        ))}
      </section>
      <section className="organization-panel" aria-labelledby="drafts-heading">
        <h2 id="drafts-heading" className="section-title mb-3"><FileText size={19} aria-hidden />Rascunhos <span className="text-xs text-muted">{drafts.length}</span></h2>
        {drafts.length ? <ul className="grid gap-2">
          {drafts.map((study) => <li key={study.id} className="collection-order-row">
            <div className="min-w-0 flex-1">
              <Link href={studyLink(study)} className="break-words font-extrabold hover:underline">{study.title}</Link>
              <p className="text-xs text-muted">{study.category || "Sem categoria"}</p>
            </div>
            <button type="button" className="button secondary" onClick={() => editDraft(study)} aria-label={"Continuar " + study.title}><Pencil size={15} />Continuar</button>
          </li>)}
        </ul> : <p className="text-muted">Nenhum rascunho por enquanto.</p>}
      </section>
    </div>
  </>;
}

"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { FileCode, RotateCcw, Search, Type, X } from "lucide-react";
import { applyTextBlockEdits, extractEditableBlocks, replaceInEditableBlocks } from "../lib/document-editor";
import { documentLimit, InputError, validateStudyDocumentHtml } from "../lib/study-input";

type EditorTab = "text" | "html";

function estimateRows(text: string): number {
  const lines = text.split("\n").length;
  const wrapped = Math.ceil(text.length / 72);
  return Math.min(8, Math.max(1, Math.max(lines, wrapped)));
}

function formatKb(value: string): string {
  const bytes = new TextEncoder().encode(value).byteLength;
  return `${(bytes / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} KB`;
}

export function DocumentEditor({ studyId, title, onClose, onSaved }: {
  studyId: string;
  title: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const codeRef = useRef<HTMLTextAreaElement>(null);
  const [activeTab, setActiveTab] = useState<EditorTab>("text");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [baseHtml, setBaseHtml] = useState("");
  const [rawHtml, setRawHtml] = useState("");
  const [textOverrides, setTextOverrides] = useState<Record<number, string>>({});
  const [filter, setFilter] = useState("");
  const [findText, setFindText] = useState("");
  const [replaceText, setReplaceText] = useState("");
  const [replaceStatus, setReplaceStatus] = useState("");
  const [codeQuery, setCodeQuery] = useState("");
  const [htmlDirty, setHtmlDirty] = useState(false);

  const blocks = useMemo(() => (baseHtml ? extractEditableBlocks(baseHtml) : []), [baseHtml]);

  const modifiedBlockCount = useMemo(() => {
    let count = 0;
    for (const block of blocks) {
      const next = textOverrides[block.id];
      if (next !== undefined && next !== block.text) count++;
    }
    return count;
  }, [blocks, textOverrides]);

  const isDirty = modifiedBlockCount > 0 || htmlDirty;

  const filteredBlocks = useMemo(() => {
    const query = filter.trim().toLocaleLowerCase("pt-BR");
    if (!query) return blocks;
    return blocks.filter((block) =>
      block.text.toLocaleLowerCase("pt-BR").includes(query)
      || block.label.toLocaleLowerCase("pt-BR").includes(query),
    );
  }, [blocks, filter]);

  useEffect(() => {
    dialog.current?.showModal();
    const controller = new AbortController();
    fetch(`/api/studies/${encodeURIComponent(studyId)}/document`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) {
          const payload = await response.json().catch(() => null) as { message?: string } | null;
          throw new Error(payload?.message || "Não foi possível carregar o documento.");
        }
        return response.json() as Promise<{ html: string }>;
      })
      .then((payload) => {
        setBaseHtml(payload.html);
        setRawHtml(payload.html);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : "Não foi possível carregar o documento.");
        setLoading(false);
      });
    return () => controller.abort();
  }, [studyId]);

  useEffect(() => {
    if (!isDirty) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isDirty]);

  function dismiss() {
    if (saving) return;
    if (isDirty && !window.confirm("Fechar o editor e descartar as alterações que ainda não foram salvas?")) return;
    dialog.current?.close();
    onClose();
  }

  function switchTab(next: EditorTab) {
    if (next === activeTab) return;
    setError("");
    setReplaceStatus("");
    if (activeTab === "text" && next === "html") {
      const merged = modifiedBlockCount > 0 ? applyTextBlockEdits(baseHtml, textOverrides) : baseHtml;
      setRawHtml(merged);
      setBaseHtml(merged);
      setTextOverrides({});
    } else if (activeTab === "html" && next === "text") {
      setBaseHtml(rawHtml);
      setTextOverrides({});
    }
    setActiveTab(next);
    if (body.current) body.current.scrollTop = 0;
  }

  function handleBlockChange(id: number, originalText: string, value: string) {
    setReplaceStatus("");
    setTextOverrides((prev) => {
      if (value === originalText) {
        if (!(id in prev)) return prev;
        const copy = { ...prev };
        delete copy[id];
        return copy;
      }
      return { ...prev, [id]: value };
    });
  }

  function handleReplaceAll() {
    setError("");
    if (!findText) {
      setReplaceStatus("Digite o trecho que deseja localizar.");
      return;
    }
    const current = modifiedBlockCount > 0 ? applyTextBlockEdits(baseHtml, textOverrides) : baseHtml;
    const result = replaceInEditableBlocks(current, findText, replaceText);
    if (result.count === 0) {
      setReplaceStatus("Nenhuma ocorrência encontrada nos textos editáveis.");
      return;
    }
    setBaseHtml(result.html);
    setRawHtml(result.html);
    setTextOverrides({});
    setHtmlDirty(true);
    setReplaceStatus(`${result.count} ${result.count === 1 ? "ocorrência substituída" : "ocorrências substituídas"}. Clique em Salvar para confirmar.`);
  }

  function findNextInCode() {
    const textarea = codeRef.current;
    if (!textarea || !codeQuery) return;
    const haystack = rawHtml.toLocaleLowerCase("pt-BR");
    const needle = codeQuery.toLocaleLowerCase("pt-BR");
    const startAt = textarea.selectionEnd || 0;
    let index = haystack.indexOf(needle, startAt);
    if (index === -1 && startAt > 0) index = haystack.indexOf(needle, 0);
    if (index === -1) {
      setError(`Trecho "${codeQuery}" não encontrado no HTML.`);
      return;
    }
    setError("");
    textarea.focus();
    textarea.setSelectionRange(index, index + codeQuery.length);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading || saving) return;
    setError("");
    const finalHtml = activeTab === "html"
      ? rawHtml
      : (modifiedBlockCount > 0 ? applyTextBlockEdits(baseHtml, textOverrides) : baseHtml);

    try {
      validateStudyDocumentHtml(finalHtml);
    } catch (err) {
      setError(err instanceof InputError ? err.message : "Documento HTML inválido.");
      return;
    }

    setSaving(true);
    try {
      const response = await fetch(`/api/studies/${encodeURIComponent(studyId)}/document`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ html: finalHtml }),
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => null) as { message?: string } | null;
        throw new Error(payload?.message || "Não foi possível salvar o documento.");
      }
      dialog.current?.close();
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar o documento.");
    } finally {
      setSaving(false);
    }
  }

  const sizeSource = activeTab === "html" ? rawHtml : baseHtml;
  const maxKb = `${Math.round(documentLimit / 1024)} KB`;

  return (
    <dialog ref={dialog} className="editor" aria-labelledby="doc-editor-title" onCancel={(event) => {
      event.preventDefault();
      dismiss();
    }}>
      <form className="editor-form" onSubmit={submit} noValidate>
        <div className="editor-header">
          <div className="min-w-0">
            <h2 id="doc-editor-title">Editar documento</h2>
            <p className="truncate text-xs text-muted">{title}</p>
          </div>
          <button type="button" className="icon-button" aria-label="Fechar editor" onClick={dismiss}>
            <X size={20} />
          </button>
        </div>

        <div className="editor-navigation">
          <div className="editor-tabs editor-tabs-2" role="tablist" aria-label="Modo de edição do documento">
            <button type="button" role="tab" id="doc-tab-text" aria-selected={activeTab === "text"} onClick={() => switchTab("text")}>
              <Type size={16} aria-hidden /><span>Textos</span>
            </button>
            <button type="button" role="tab" id="doc-tab-html" aria-selected={activeTab === "html"} onClick={() => switchTab("html")}>
              <FileCode size={16} aria-hidden /><span>HTML</span>
            </button>
          </div>
        </div>

        <div className="editor-body" ref={body}>
          {loading ? (
            <p className="text-muted" role="status">Carregando documento…</p>
          ) : activeTab === "text" ? (
            <div role="tabpanel" aria-labelledby="doc-tab-text">
              <div className="doc-editor-toolbar">
                <label className="doc-filter-label">
                  <Search size={14} aria-hidden />
                  <input
                    type="search"
                    value={filter}
                    onChange={(event) => setFilter(event.target.value)}
                    placeholder="Filtrar parágrafo, título ou palavra…"
                    aria-label="Filtrar textos do documento"
                  />
                </label>
                <span className="text-xs text-muted">
                  {filteredBlocks.length} de {blocks.length} blocos
                  {modifiedBlockCount > 0 ? ` · ${modifiedBlockCount} ${modifiedBlockCount === 1 ? "alterado" : "alterados"}` : ""}
                </span>
              </div>

              <details className="editor-organization doc-replace-box">
                <summary>Localizar e substituir<small className="text-muted">Apenas textos visíveis e interativos</small></summary>
                <div className="editor-organization-fields">
                  <label>
                    Localizar
                    <input type="text" value={findText} onChange={(event) => setFindText(event.target.value)} placeholder="Trecho exato para localizar" />
                  </label>
                  <label>
                    Substituir por
                    <input type="text" value={replaceText} onChange={(event) => setReplaceText(event.target.value)} placeholder="Novo texto" />
                  </label>
                  <div className="mb-3 flex flex-wrap items-center gap-2">
                    <button type="button" className="button secondary" onClick={handleReplaceAll}>Substituir nos textos</button>
                    {replaceStatus && <span className="text-xs text-muted" role="status">{replaceStatus}</span>}
                  </div>
                </div>
              </details>

              {filteredBlocks.length === 0 ? (
                <p className="mt-4 text-sm text-muted">Nenhum texto corresponde ao filtro.</p>
              ) : (
                <div className="doc-block-list">
                  {filteredBlocks.map((block) => {
                    const value = textOverrides[block.id] ?? block.text;
                    const dirty = value !== block.text;
                    return (
                      <div key={block.id} className={"doc-block-card" + (dirty ? " is-dirty" : "")}>
                        <div className="doc-block-head">
                          <span className={"doc-block-badge" + (block.source === "script" ? " is-script" : "")}>
                            {block.label}
                          </span>
                          {dirty && (
                            <button
                              type="button"
                              className="chip inline-flex items-center gap-1"
                              onClick={() => handleBlockChange(block.id, block.text, block.text)}
                            >
                              <RotateCcw size={12} aria-hidden />Desfazer
                            </button>
                          )}
                        </div>
                        <textarea
                          value={value}
                          rows={estimateRows(value)}
                          aria-label={`${block.label} #${block.id + 1}`}
                          onChange={(event) => handleBlockChange(block.id, block.text, event.target.value)}
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div role="tabpanel" aria-labelledby="doc-tab-html">
              <div className="doc-code-bar">
                <input
                  type="search"
                  value={codeQuery}
                  onChange={(event) => setCodeQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      findNextInCode();
                    }
                  }}
                  placeholder="Buscar no código HTML…"
                  aria-label="Buscar no código HTML"
                />
                <button type="button" className="button secondary" onClick={findNextInCode}>Localizar próximo</button>
              </div>
              <textarea
                ref={codeRef}
                className="doc-code-editor"
                value={rawHtml}
                spellCheck={false}
                aria-label="Código HTML completo do documento"
                onChange={(event) => {
                  setRawHtml(event.target.value);
                  setHtmlDirty(true);
                }}
              />
              <p className="mt-2 text-xs text-muted">Tamanho atual: {formatKb(sizeSource)} (limite {maxKb}).</p>
            </div>
          )}
        </div>

        <div className="editor-footer">
          {error && <p className="mb-2 text-xs text-accent" role="alert">{error}</p>}
          <div className="editor-actions">
            <button type="button" className="button secondary" onClick={dismiss} disabled={saving}>Cancelar</button>
            <button type="submit" className="button primary" disabled={loading || saving || !isDirty}>
              {saving ? "Salvando…" : "Salvar documento"}
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}

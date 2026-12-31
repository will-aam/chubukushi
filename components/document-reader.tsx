"use client";

import { ArrowUpRight, FileCode, Maximize2, Pencil, Save, X } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { applyTextBlockEdits } from "../lib/document-editor";
import { DocumentEditor } from "./document-editor";
import { useLibrary } from "./library-context";

const emptySubscribe = () => () => {};

export function DocumentReader({ studyId, url, title }: { studyId: string; url: string; title: string }) {
  const { canManage, notify } = useLibrary();
  const frame = useRef<HTMLIFrameElement>(null);
  const ready = useSyncExternalStore(emptySubscribe, () => true, () => false);
  const [height, setHeight] = useState<number>();
  const [loaded, setLoaded] = useState(false);
  const [revision, setRevision] = useState(0);
  const [inlineMode, setInlineMode] = useState(false);
  const [inlineEdits, setInlineEdits] = useState<Record<number, string>>({});
  const [savingInline, setSavingInline] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const inlineEditsRef = useRef<Record<number, string>>({});
  const snapshotSeqRef = useRef(0);
  const pendingSnapshotRef = useRef<{ requestId: number; resolve: (edits: Record<number, string>) => void } | null>(null);

  const editCount = Object.keys(inlineEdits).length;
  const activeInline = canManage && inlineMode;

  useEffect(() => {
    inlineEditsRef.current = inlineEdits;
  }, [inlineEdits]);

  useEffect(() => {
    function receive(event: MessageEvent) {
      const element = frame.current;
      if (!element || event.source !== element.contentWindow) return;
      if (event.origin !== "null" && event.origin !== window.location.origin) return;
      const data = event.data;
      if (data?.type === "chubukushi:height" && typeof data.height === "number"
        && Number.isFinite(data.height) && data.height > 0 && data.height <= 100_000) {
        setHeight(Math.ceil(data.height));
      }
      if (data?.type === "chubukushi:section" && typeof data.offset === "number"
        && Number.isFinite(data.offset) && data.offset >= 0 && data.offset <= element.clientHeight) {
        const searchBottom = document.querySelector(".search")?.getBoundingClientRect().bottom ?? 0;
        window.scrollTo(0, window.scrollY + element.getBoundingClientRect().top + data.offset - searchBottom - 14);
      }
      if (activeInline && data?.type === "chubukushi:edit"
        && typeof data.id === "number" && Number.isInteger(data.id) && data.id >= 0
        && typeof data.text === "string") {
        const id = data.id;
        const text = data.text;
        const unchanged = data.unchanged === true;
        setInlineEdits((prev) => {
          const next = { ...prev };
          if (unchanged) delete next[id];
          else next[id] = text;
          inlineEditsRef.current = next;
          return next;
        });
      }
      if (data?.type === "chubukushi:edits-snapshot"
        && pendingSnapshotRef.current
        && data.requestId === pendingSnapshotRef.current.requestId) {
        const pending = pendingSnapshotRef.current;
        pendingSnapshotRef.current = null;
        const normalized: Record<number, string> = {};
        if (data.edits && typeof data.edits === "object" && !Array.isArray(data.edits)) {
          for (const [key, value] of Object.entries(data.edits)) {
            const id = Number(key);
            if (Number.isInteger(id) && id >= 0 && typeof value === "string") {
              normalized[id] = value;
            }
          }
        }
        pending.resolve(normalized);
      }
    }
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [activeInline]);

  function collectIframeEdits(): Promise<Record<number, string>> {
    const targetWindow = frame.current?.contentWindow;
    if (!targetWindow) return Promise.resolve({});
    const requestId = ++snapshotSeqRef.current;
    return new Promise((resolve) => {
      const timer = window.setTimeout(() => {
        if (pendingSnapshotRef.current?.requestId === requestId) {
          pendingSnapshotRef.current = null;
        }
        resolve({});
      }, 400);
      pendingSnapshotRef.current = {
        requestId,
        resolve: (edits) => {
          window.clearTimeout(timer);
          resolve(edits);
        },
      };
      targetWindow.postMessage({ type: "chubukushi:collect-edits", requestId }, "*");
    });
  }

  function startInlineEdit() {
    inlineEditsRef.current = {};
    setInlineEdits({});
    setLoaded(false);
    setInlineMode(true);
  }

  function cancelInlineEdit() {
    if (editCount > 0 && !window.confirm("Descartar as alterações feitas direto na página?")) return;
    inlineEditsRef.current = {};
    setInlineEdits({});
    setLoaded(false);
    setInlineMode(false);
  }

  async function saveInlineEdits() {
    if (savingInline) return;
    setSavingInline(true);
    try {
      const snapshot = await collectIframeEdits();
      const merged: Record<number, string> = { ...inlineEditsRef.current, ...snapshot };
      if (Object.keys(merged).length === 0) {
        notify("Nenhuma alteração detectada nos textos editáveis. Para blocos interativos, use Textos / HTML.");
        return;
      }

      const getResponse = await fetch(`/api/studies/${encodeURIComponent(studyId)}/document`, { cache: "no-store" });
      if (!getResponse.ok) {
        const payload = await getResponse.json().catch(() => null) as { message?: string } | null;
        throw new Error(payload?.message || "Não foi possível carregar o documento.");
      }
      const { html } = await getResponse.json() as { html: string };
      const updatedHtml = applyTextBlockEdits(html, merged);
      if (updatedHtml === html) {
        notify("Nenhuma diferença aplicada ao documento. Tente editar pela aba Textos / HTML.");
        return;
      }

      const putResponse = await fetch(`/api/studies/${encodeURIComponent(studyId)}/document`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ html: updatedHtml }),
      });
      if (!putResponse.ok) {
        const payload = await putResponse.json().catch(() => null) as { message?: string } | null;
        throw new Error(payload?.message || "Não foi possível salvar as alterações.");
      }
      inlineEditsRef.current = {};
      setInlineEdits({});
      setInlineMode(false);
      setLoaded(false);
      setRevision((prev) => prev + 1);
      notify("Documento atualizado.");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Não foi possível salvar as alterações.");
    } finally {
      setSavingInline(false);
    }
  }

  function handleDrawerSaved() {
    setEditorOpen(false);
    inlineEditsRef.current = {};
    setInlineEdits({});
    setInlineMode(false);
    setLoaded(false);
    setRevision((prev) => prev + 1);
    notify("Documento atualizado.");
  }

  const iframeSrc = `${url}?embed=1${activeInline ? "&edit=1" : ""}${revision ? `&r=${revision}` : ""}`;

  return (
    <section id="leitura-do-estudo" className="document-reader" aria-labelledby="reader-title" tabIndex={-1}>
      <div className="reader-toolbar">
        <div className="flex min-w-0 items-center gap-2"><Maximize2 size={16} aria-hidden /><h2 id="reader-title">Dossiê completo</h2></div>
        <div className="reader-toolbar-actions">
          {canManage && (activeInline ? (
            <>
              {editCount > 0 && (
                <span className="text-xs text-muted" role="status">
                  {editCount} {editCount === 1 ? "alteração" : "alterações"}
                </span>
              )}
              <button type="button" className="button secondary" onClick={cancelInlineEdit} disabled={savingInline}>
                <X size={15} aria-hidden />Cancelar
              </button>
              <button type="button" className="button primary" onClick={() => { void saveInlineEdits(); }} disabled={savingInline}>
                <Save size={15} aria-hidden />{savingInline ? "Salvando…" : "Salvar alterações"}
              </button>
            </>
          ) : (
            <>
              <button type="button" className="button secondary" onClick={startInlineEdit}>
                <Pencil size={15} aria-hidden />Editar na página
              </button>
              <button type="button" className="button secondary" onClick={() => setEditorOpen(true)}>
                <FileCode size={15} aria-hidden />Textos / HTML
              </button>
            </>
          ))}
          <a href={url} target="_blank" rel="noopener" className="button secondary">
            Abrir em nova aba<ArrowUpRight size={15} aria-hidden />
          </a>
        </div>
      </div>
      {activeInline && (
        <div className="reader-edit-banner" role="status">
          <span>Modo de edição ativo: clique em qualquer texto destacado abaixo para editar. Para blocos interativos ou código, use Textos / HTML.</span>
          <button type="button" className="chip" onClick={() => setEditorOpen(true)}>Abrir Textos / HTML</button>
        </div>
      )}
      <div className="reader-content" aria-busy={!loaded && !height}>
        {!loaded && !height && <p className="reader-loading" role="status">Carregando documento…</p>}
        {ready && <iframe key={iframeSrc} className="document-frame" ref={frame} title={title} src={iframeSrc}
          sandbox="allow-scripts" data-loading={!loaded && !height} onLoad={() => setLoaded(true)}
          style={height ? { height } : undefined} />}
      </div>
      {canManage && editorOpen && (
        <DocumentEditor
          studyId={studyId}
          title={title}
          onClose={() => setEditorOpen(false)}
          onSaved={handleDrawerSaved}
        />
      )}
    </section>
  );
}

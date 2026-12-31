"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, ArrowUpRight, FileText, ListMusic, Pencil, Trash2 } from "lucide-react";
import type { Study } from "../lib/types";
import { Cover } from "./cover";
import { DocumentReader } from "./document-reader";
import { collectionLink } from "./collection-view";
import { useLibrary } from "./library-context";

export function StudyDetail({ studyId, initialStudy }: {
  studyId: string;
  initialStudy: Study | null;
}) {
  const {
    studies,
    publicCollections,
    returnPage,
    canManage,
    readerRevision,
    deletedIds,
    navigateToSection,
    searchTag,
    playButton,
    openEditor,
    removeStudy,
    syncFullStudy,
  } = useLibrary();
  const [failedNotesId, setFailedNotesId] = useState<string | null>(null);

  useEffect(() => {
    if (initialStudy) {
      syncFullStudy(initialStudy);
    }
  }, [initialStudy, syncFullStudy]);

  const contextStudy = studies.find((item) => item.id === studyId);
  const detail: Study | null = deletedIds.has(studyId)
    ? null
    : contextStudy
      ? (!contextStudy.notesLoaded && initialStudy?.notesLoaded
        ? { ...contextStudy, notes: initialStudy.notes, notesLoaded: true, hasNotes: initialStudy.hasNotes }
        : contextStudy)
      : initialStudy;

  const detailId = detail?.id;
  const detailHasNotes = Boolean(detail?.hasNotes);
  const detailNotesLoaded = Boolean(detail?.notesLoaded);
  const needsNotes = Boolean(detailId && detailHasNotes && !detailNotesLoaded);
  const loadingNotes = needsNotes && failedNotesId !== detailId;

  useEffect(() => {
    if (!needsNotes || !detailId) return;
    const controller = new AbortController();
    fetch("/api/studies/" + encodeURIComponent(detailId), {
      cache: "no-store",
      signal: controller.signal,
    })
      .then((response) => {
        if (!response.ok) throw new Error("Falha ao carregar anotações.");
        return response.json() as Promise<Study>;
      })
      .then((fullStudy) => {
        syncFullStudy({ ...fullStudy, notesLoaded: true });
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailedNotesId(detailId);
      });
    return () => controller.abort();
  }, [detailId, needsNotes, syncFullStudy]);

  const backParts = returnPage.split("/");
  const backLabel = returnPage.startsWith("colecao/")
    ? "Voltar à coleção"
    : returnPage === "organizar"
      ? "Voltar à organização"
      : "Voltar à biblioteca";

  return (
    <article className={detail?.document ? "detail detail-reading" : "detail"}>
      <Link
        href={`/#${returnPage}`}
        className="button secondary detail-back"
        onClick={() => navigateToSection(backParts[0] || "biblioteca", backParts[1] ? decodeURIComponent(backParts[1]) : undefined)}
      >
        <ArrowLeft size={16} />{backLabel}
      </Link>
      {detail ? <>
        <header className="detail-header">
          <div className="min-w-0">
            <span className="topic">{!detail.published ? "Rascunho" : detail.category}{detail.subcategory && " · " + detail.subcategory}</span>
            <h1>{detail.title}</h1>
            {detail.summary && <p className="text-muted">{detail.summary}</p>}
            <div className="detail-actions mt-5 flex flex-wrap gap-2">
              {(detail.document || detail.hasNotes || detail.notes) && (
                <button type="button" className={"button " + (detail.audio ? "secondary" : "primary")} onClick={() => {
                  const reader = document.getElementById("leitura-do-estudo");
                  reader?.focus({ preventScroll: true });
                  reader?.scrollIntoView({ block: "start" });
                }}><FileText size={16} />Ler estudo</button>
              )}
              {playButton(detail)}
              {canManage && <>
                <button type="button" className="button secondary" onClick={() => openEditor(detail)}><Pencil size={15} />Editar</button>
                <button type="button" className="button secondary" onClick={() => { void removeStudy(detail); }}><Trash2 size={15} />Excluir</button>
              </>}
            </div>
            {detail.tags.length > 0 && <div className="mt-3 flex flex-wrap gap-2" aria-label="Tags do estudo">
              {detail.tags.map((tag) => <button type="button" className="chip" key={tag} onClick={() => searchTag(tag)}>#{tag}</button>)}
            </div>}
            {publicCollections.some((item) => item.studyIds.includes(detail.id)) && <div className="mt-3 flex flex-wrap gap-2" aria-label="Coleções deste estudo">
              {publicCollections.filter((item) => item.studyIds.includes(detail.id)).map((item) => (
                <Link key={item.id} href={collectionLink(item)} onClick={() => navigateToSection("colecao", item.id)} className="chip inline-flex items-center gap-1.5">
                  <ListMusic size={13} aria-hidden />{item.title}
                </Link>
              ))}
            </div>}
          </div>
          {!detail.document && <div className="detail-cover"><Cover study={detail} variant="detail" /></div>}
        </header>
        {detail.document && <DocumentReader key={detail.document + ":" + readerRevision} studyId={detail.id} url={detail.document} title={detail.title} />}
        {Object.keys(detail.attachments).length > 0 && <section className="mt-6" aria-label="Documentos anexados">
          <h2 className="section-title mb-3">Documentos</h2>
          <ul className="grid gap-2">
            {Object.entries(detail.attachments).map(([kind, attachment]) => (
              <li key={kind}><a className="collection-track hover:border-white/35" href={attachment.url + (kind === "pdf" ? "#toolbar=0" : "")}
                target="_blank" rel="noopener"><FileText size={18} aria-hidden /><span className="min-w-0 flex-1 break-words">{attachment.name}</span>
                <span className="topic">{kind.toUpperCase()}</span><ArrowUpRight size={16} aria-hidden /></a></li>
            ))}
          </ul>
        </section>}
        {(detail.notes || loadingNotes) && (
          <section id={detail.document ? undefined : "leitura-do-estudo"} tabIndex={detail.document ? undefined : -1} className="study-notes mt-6 max-w-3xl pb-5">
            <h2 className="section-title mb-3">Anotações</h2>
            {loadingNotes && !detail.notes ? (
              <p className="text-muted" role="status">Carregando anotações…</p>
            ) : (
              <div className="whitespace-pre-wrap break-words text-base leading-relaxed text-muted">{detail.notes}</div>
            )}
          </section>
        )}
      </> : <div className="empty">Estudo não encontrado.</div>}
    </article>
  );
}

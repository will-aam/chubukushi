"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import type AudioPlayer from "react-h5-audio-player";
import {
  Disc3, FolderCog, Headphones, LibraryBig, ListMusic, Pause, Play, Plus, Search, X,
} from "lucide-react";
import type { SavedStudy, Study, StudyCollection, TaxonomyEntry } from "../lib/types";
import type { AudioMode } from "../lib/audio-formats";
import { studyLink } from "./cover";
import { Player } from "./player";
import { StudyEditor } from "./study-editor";
import { CollectionEditor } from "./collection-editor";
import { collectionLink, collectionStudies } from "./collection-view";
import type { TaxonomyChange } from "./organization";
import { leave } from "../app/admin/actions";
import { clearAudioProgress, readLastTrackId, writeLastTrackId } from "../lib/audio-progress";

export const navigation = [
  { id: "biblioteca", label: "Biblioteca", icon: LibraryBig, heading: "Biblioteca de estudos", description: "Suas anotações e resumos em áudio, em um só lugar." },
  { id: "audios", label: "Resumos em áudio", icon: Headphones, heading: "Resumos em áudio", description: "Ouça seus estudos enquanto navega pela biblioteca." },
  { id: "colecoes", label: "Séries e playlists", icon: ListMusic, heading: "Séries e playlists", description: "" },
] as const;

type LibraryRoute = { page: string; id?: string };

function resetAudioElementTime(audio: HTMLAudioElement) {
  audio.currentTime = 0;
}

function parseHash(): LibraryRoute {
  if (typeof location === "undefined") return { page: "biblioteca" };
  const [page, id] = location.hash.slice(1).split("/");
  return {
    page: navigation.some((entry) => entry.id === page) || ["estudo", "colecao", "organizar"].includes(page)
      ? page
      : "biblioteca",
    id: id ? decodeURIComponent(id) : undefined,
  };
}

type LibraryContextValue = {
  studies: Study[];
  publishedStudies: Study[];
  collections: StudyCollection[];
  publicCollections: StudyCollection[];
  taxonomy: TaxonomyEntry[];
  route: LibraryRoute;
  returnPage: string;
  search: string;
  topic: string;
  subtopic: string;
  canManage: boolean;
  readerRevision: number;
  deletedIds: Set<string>;
  setTopic: (topic: string) => void;
  setSubtopic: (subtopic: string) => void;
  setCollectionEditing: (collection: StudyCollection | null | undefined) => void;
  navigateToSection: (page: string, id?: string) => void;
  searchTag: (tag: string) => void;
  playButton: (study: Study, compact?: boolean, collection?: StudyCollection) => ReactNode;
  playCollection: (first: Study, collection: StudyCollection) => void;
  openEditor: (study: Study | null) => void;
  removeStudy: (study: Study) => Promise<void>;
  updateTaxonomy: (next: TaxonomyEntry[], change: TaxonomyChange) => void;
  syncFullStudy: (fullStudy: Study) => void;
  notify: (message: string) => void;
};

const LibraryContext = createContext<LibraryContextValue | null>(null);

export function useLibrary() {
  const value = useContext(LibraryContext);
  if (!value) throw new Error("useLibrary must be used within LibraryShell.");
  return value;
}

export function LibraryShell({
  children,
  initialStudies,
  initialCollections = [],
  initialTaxonomy = [],
  loadError = false,
  canManage = false,
  uploadMode = "local",
}: {
  children: ReactNode;
  initialStudies: Study[];
  initialCollections?: StudyCollection[];
  initialTaxonomy?: TaxonomyEntry[];
  loadError?: boolean;
  canManage?: boolean;
  uploadMode?: AudioMode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [studies, setStudies] = useState(initialStudies);
  const [collections, setCollections] = useState(initialCollections);
  const [taxonomy, setTaxonomy] = useState(initialTaxonomy);
  const [deletedIds, setDeletedIds] = useState<Set<string>>(() => new Set());
  const [route, setRoute] = useState<LibraryRoute>({ page: "biblioteca" });
  const [returnPage, setReturnPage] = useState("biblioteca");
  const [search, setSearch] = useState("");
  const [topic, setTopic] = useState("");
  const [subtopic, setSubtopic] = useState("");
  const [trackId, setTrackId] = useState(() => (initialStudies.find((study) => study.published && study.document && study.audio)
    || initialStudies.find((study) => study.published && study.audio))?.id);
  const [playing, setPlaying] = useState(false);
  const [queueId, setQueueId] = useState<string>();
  const [editing, setEditing] = useState<Study | null | undefined>();
  const [collectionEditing, setCollectionEditing] = useState<StudyCollection | null | undefined>();
  const [notice, setNotice] = useState("");
  const [readerRevision, setReaderRevision] = useState(0);
  const player = useRef<AudioPlayer>(null);
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shouldPlay = useRef(false);
  const trackRestoredRef = useRef(false);
  const editorLoadingIdRef = useRef<string | null>(null);

  const activeStudyId = pathname.startsWith("/estudos/")
    ? decodeURIComponent(pathname.slice("/estudos/".length).split("/")[0] || "")
    : undefined;
  const activeStudy = activeStudyId ? studies.find((study) => study.id === activeStudyId) : undefined;
  const isReadingDocument = Boolean(activeStudy?.document);

  const track = studies.find((study) => study.id === trackId && study.audio);
  const queue = collections.find((item) => item.id === queueId);
  const publishedStudies = studies.filter((study) => study.published);
  const audioStudies = (queue ? collectionStudies(queue, publishedStudies) : publishedStudies).filter((study) => study.audio);
  const activePage = navigation.find((entry) => entry.id === (route.page === "colecao" ? "colecoes" : route.page)) ?? navigation[0];
  const publicCollections = collections.filter((item) => canManage || item.studyIds.some((id) => studies.some((study) => study.id === id)));

  const notify = useCallback((message: string) => {
    setNotice(message);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setNotice(""), 3500);
  }, []);

  const syncFullStudy = useCallback((fullStudy: Study) => {
    setStudies((current) => {
      if (deletedIds.has(fullStudy.id)) return current;
      const index = current.findIndex((item) => item.id === fullStudy.id);
      if (index === -1) return [fullStudy, ...current];
      const existing = current[index];
      if (existing.notesLoaded) return current;
      const next = [...current];
      next[index] = { ...existing, ...fullStudy, notesLoaded: true };
      return next;
    });
  }, [deletedIds]);

  useEffect(() => {
    function syncFromHash() {
      if (pathname !== "/") return;
      const next = parseHash();
      if (next.page === "estudo" && next.id) {
        router.replace("/estudos/" + encodeURIComponent(next.id));
        return;
      }
      setRoute(next);
      setReturnPage(next.page === "colecao" && next.id ? "colecao/" + encodeURIComponent(next.id) : next.page);
      setTopic("");
      setSubtopic("");
      window.scrollTo(0, 0);
    }
    syncFromHash();
    window.addEventListener("hashchange", syncFromHash);
    return () => window.removeEventListener("hashchange", syncFromHash);
  }, [pathname, router]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      const savedTrack = readLastTrackId();
      if (savedTrack && initialStudies.some((study) => study.id === savedTrack && study.audio)) {
        setTrackId(savedTrack);
      }
      trackRestoredRef.current = true;
    });
    return () => {
      active = false;
      if (timer.current) clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!trackRestoredRef.current) return;
    writeLastTrackId(trackId);
  }, [trackId]);

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (event.key !== "/" || event.ctrlKey || event.metaKey || editing !== undefined || collectionEditing !== undefined
        || (event.target instanceof Element && event.target.closest("input, textarea, [contenteditable]"))) return;
      event.preventDefault();
      input.current?.focus();
    }
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, [editing, collectionEditing]);

  useEffect(() => {
    if (!shouldPlay.current) return;
    shouldPlay.current = false;
    player.current?.playAudioPromise();
  }, [track?.audio, track?.id]);

  function navigateToSection(page: string, id?: string) {
    const normalizedId = id ? encodeURIComponent(id) : undefined;
    const hash = normalizedId ? `${page}/${normalizedId}` : page;
    setRoute({ page, id });
    setReturnPage(page === "colecao" && normalizedId ? `colecao/${normalizedId}` : page);
    setTopic("");
    setSubtopic("");
    if (pathname === "/") {
      if (location.hash !== `#${hash}`) location.hash = `#${hash}`;
      window.scrollTo(0, 0);
    } else {
      router.push(`/#${hash}`);
    }
  }

  function startTrack(study: Study) {
    if (!study.audio) return;
    if (trackId !== study.id) {
      shouldPlay.current = true;
      setPlaying(false);
      setTrackId(study.id);
      return;
    }
    player.current?.playAudioPromise();
  }

  function playStudy(study: Study, collection?: StudyCollection) {
    setQueueId(collection?.id);
    if (trackId === study.id && player.current?.isPlaying()) player.current.audio.current?.pause();
    else startTrack(study);
  }

  function playCollection(first: Study, collection: StudyCollection) {
    setQueueId(collection.id);
    const audio = player.current?.audio.current;
    if (audio && trackId === first.id) resetAudioElementTime(audio);
    startTrack(first);
  }

  function step(direction: number, wrap = true) {
    if (!audioStudies.length) return;
    const index = audioStudies.findIndex((study) => study.id === trackId);
    const next = index + direction;
    if (!wrap && next >= audioStudies.length) return;
    const selected = audioStudies[(next + audioStudies.length) % audioStudies.length];
    if (selected.id !== trackId) startTrack(selected);
  }

  function saveCollection(result: StudyCollection) {
    setCollections((current) => collectionEditing
      ? current.map((item) => item.id === result.id ? result : item)
      : [result, ...current]);
    setCollectionEditing(undefined);
    const hash = collectionLink(result).slice(1);
    setRoute({ page: "colecao", id: result.id });
    setReturnPage(`colecao/${encodeURIComponent(result.id)}`);
    if (pathname === "/") location.hash = hash;
    else router.push(`/${hash}`);
    notify("Coleção salva.");
  }

  function removeCollection(id: string) {
    setCollections((current) => current.filter((item) => item.id !== id));
    if (queueId === id) setQueueId(undefined);
    setCollectionEditing(undefined);
    navigateToSection("colecoes");
    notify("Coleção excluída.");
  }

  function save({ updatedSeries, ...rawStudy }: SavedStudy) {
    const study: Study = { ...rawStudy, notesLoaded: true };
    const next = editing ? studies.map((item) => item.id === study.id ? study : item) : [study, ...studies];
    setStudies(next);
    setDeletedIds((current) => {
      if (!current.has(study.id)) return current;
      const copy = new Set(current);
      copy.delete(study.id);
      return copy;
    });
    if (updatedSeries) setCollections((current) => current.some((item) => item.id === updatedSeries.id)
      ? current.map((item) => item.id === updatedSeries.id ? updatedSeries : item)
      : [updatedSeries, ...current]);
    if (study.document) setReaderRevision((revision) => revision + 1);
    if (!track || (track.id === study.id && !study.audio)) {
      setTrackId(next.find((item) => item.published && item.audio)?.id);
    }
    notify(!study.published ? "Rascunho salvo." : editing?.published ? "Estudo atualizado." : "Estudo publicado.");
    setEditing(undefined);
    router.push(studyLink(study));
  }

  async function openEditor(study: Study | null) {
    if (!study) {
      setEditing(null);
      return;
    }
    if (study.hasNotes && !study.notesLoaded) {
      if (editorLoadingIdRef.current === study.id) return;
      editorLoadingIdRef.current = study.id;
      try {
        const response = await fetch("/api/studies/" + encodeURIComponent(study.id), { cache: "no-store" });
        if (!response.ok) throw new Error("Falha ao carregar estudo.");
        const fullStudy = await response.json() as Study;
        const hydrated: Study = { ...fullStudy, notesLoaded: true };
        setStudies((current) => current.map((item) => item.id === hydrated.id ? hydrated : item));
        setEditing(hydrated);
      } catch {
        notify("Não foi possível carregar as anotações para edição.");
      } finally {
        if (editorLoadingIdRef.current === study.id) editorLoadingIdRef.current = null;
      }
      return;
    }
    setEditing(study);
  }

  async function removeStudy(study: Study) {
    if (!confirm("Excluir “" + study.title + "” e seu áudio?")) return;
    try {
      const result = await fetch("/api/studies/" + encodeURIComponent(study.id), { method: "DELETE" });
      if (!result.ok) throw new Error("Não foi possível excluir o estudo.");
      clearAudioProgress(study.id);
      const next = studies.filter((item) => item.id !== study.id);
      setStudies(next);
      setDeletedIds((current) => new Set(current).add(study.id));
      setCollections((current) => current.map((item) => ({ ...item, studyIds: item.studyIds.filter((id) => id !== study.id) })));
      if (track?.id === study.id) setTrackId(next.find((item) => item.published && item.audio)?.id);
      router.push("/#" + returnPage);
      notify("Estudo excluído.");
    } catch {
      notify("Não foi possível excluir o estudo.");
    }
  }

  async function handleLeave() {
    try {
      if (typeof window !== "undefined" && "caches" in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((key) => caches.delete(key)));
      }
      navigator.serviceWorker?.controller?.postMessage({ type: "CLEAR_CACHES" });
    } catch {
      // Continue sign-out even if Cache Storage is unavailable
    }
    await leave();
  }

  function playButton(study: Study, compact = false, collection?: StudyCollection) {
    if (!study.audio) return null;
    const isPlaying = track?.id === study.id && playing;
    const label = isPlaying ? "Pausar" : "Ouvir resumo";
    const Icon = isPlaying ? Pause : Play;
    return <button type="button" className={compact ? "card-play" : "button primary"} onClick={() => playStudy(study, collection)}
      aria-label={label + " — " + study.title} title={label}><Icon size={16} fill="currentColor" />{compact ? null : label}</button>;
  }

  function searchTag(tag: string) {
    setTopic("");
    setSubtopic("");
    setSearch(tag);
    navigateToSection("biblioteca");
  }

  function updateTaxonomy(next: TaxonomyEntry[], change: TaxonomyChange) {
    setTaxonomy(next);
    if (change.action !== "rename" || !change.nextName) return;
    const name = change.nextName.trim();
    setStudies((current) => current.map((study) => {
      if (study.category !== change.category) return study;
      if (!change.subcategory) return { ...study, category: name };
      return study.subcategory === change.subcategory ? { ...study, subcategory: name } : study;
    }));
  }

  const topics = [...new Set([...studies, ...taxonomy].map((study) => study.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const navCurrent = activeStudyId
    ? (returnPage.startsWith("colecao/") ? "colecoes" : returnPage)
    : activePage.id;

  return (
    <LibraryContext.Provider
      value={{
        studies,
        publishedStudies,
        collections,
        publicCollections,
        taxonomy,
        route,
        returnPage,
        search,
        topic,
        subtopic,
        canManage,
        readerRevision,
        deletedIds,
        setTopic,
        setSubtopic,
        setCollectionEditing,
        navigateToSection,
        searchTag,
        playButton,
        playCollection,
        openEditor: (study) => { void openEditor(study); },
        removeStudy,
        updateTaxonomy,
        syncFullStudy,
        notify,
      }}
    >
      <div className={isReadingDocument ? "shell shell-reading" : "shell"}>
        <aside className="sidebar" aria-label="Navegação principal">
          <Link className="brand" href="/#biblioteca" onClick={() => navigateToSection("biblioteca")} aria-label="Chubukushi, início">
            <span className="brand-mark"><Image src="/logo.png" alt="" width={42} height={42} sizes="42px" /></span>
            <span className="brand-name"><strong>Chubukushi</strong><small>DIÁRIO DE ESTUDOS</small></span>
          </Link>
          <nav className="navigation" aria-label="Seções da biblioteca">
            {navigation.map(({ id, label, icon: Icon }) => (
              <Link key={id} href={`/#${id}`} title={label} onClick={() => navigateToSection(id)}
                aria-current={navCurrent === id ? "page" : undefined}>
                <Icon size={18} aria-hidden /><span>{label}</span>
              </Link>
            ))}
          </nav>
          <div className="sidebar-foot">
            <span className="foot-icon"><Disc3 size={18} /></span>
            <div><strong className="block text-xs">Meu espaço</strong><small className="text-[11px] text-muted">{publishedStudies.length} {publishedStudies.length === 1 ? "estudo na coleção" : "estudos na coleção"}</small></div>
          </div>
        </aside>
        <div className="workspace">
          <div className="floating-controls">
            <div className="search" role="search" aria-label="Biblioteca">
              <Search size={17} className="search-icon" aria-hidden />
              <input ref={input} type="search" placeholder="Buscar estudos…" aria-label="Buscar estudos" aria-keyshortcuts="/" value={search} onChange={(event) => {
                setSearch(event.target.value);
                if (activeStudyId || route.page === "colecao" || route.page === "organizar") {
                  navigateToSection("biblioteca");
                }
              }} />
              {search ? (
                <button type="button" className="search-clear" aria-label="Limpar busca" onClick={() => {
                  setSearch("");
                  input.current?.focus();
                }}><X size={13} strokeWidth={2.5} aria-hidden /></button>
              ) : (
                <kbd className="search-kbd" aria-hidden>/</kbd>
              )}
            </div>
            {canManage && <div className="admin-controls flex shrink-0 items-center gap-2">
              <button className="button primary" type="button" onClick={() => { void openEditor(null); }}><Plus size={16} />Novo estudo</button>
              <Link className="button secondary admin-organize" href="/#organizar" onClick={() => navigateToSection("organizar")} aria-label="Organizar biblioteca" title="Organizar biblioteca"><FolderCog size={16} /><span>Organizar</span></Link>
              <form action={handleLeave}><button type="submit" className="button secondary">Sair</button></form>
            </div>}
          </div>
          <main className="main">
            {loadError ? (
              <div className="empty">
                <h1 className="text-lg font-bold">Não foi possível carregar os estudos</h1>
                <p>Verifique a configuração do banco de dados e atualize a página.</p>
              </div>
            ) : children}
          </main>
        </div>
      </div>
      <Player player={player} track={track} queueSize={audioStudies.length} onPlaying={setPlaying} onStep={step}
        queueTitle={queue?.title} onError={() => notify("Não foi possível reproduzir este áudio.")} />
      {canManage && editing !== undefined && <StudyEditor study={editing || undefined} topics={topics} taxonomy={taxonomy}
        series={collections.filter((item) => item.kind === "series")}
        uploadMode={uploadMode} onClose={() => setEditing(undefined)} onSave={save} />}
      {canManage && collectionEditing !== undefined && <CollectionEditor collection={collectionEditing || undefined}
        studies={publishedStudies} onClose={() => setCollectionEditing(undefined)} onSave={saveCollection} onDelete={removeCollection} />}
      {notice && <div className="toast" role="status">{notice}</div>}
    </LibraryContext.Provider>
  );
}

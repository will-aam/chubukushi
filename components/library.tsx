"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import type AudioPlayer from "react-h5-audio-player";
import {
  ArrowLeft, ArrowUpRight, AudioLines, Disc3, FileText, FolderCog, Headphones,
  LibraryBig, ListMusic, Pause, Pencil, Play, Plus, Search, Trash2,
} from "lucide-react";
import type { SavedStudy, Study, StudyCollection, TaxonomyEntry } from "../lib/types";
import type { AudioMode } from "../lib/audio-formats";
import { Cover, studyLink } from "./cover";
import { DocumentReader } from "./document-reader";
import { Player } from "./player";
import { StudyEditor } from "./study-editor";
import { CollectionEditor } from "./collection-editor";
import { CollectionGrid, CollectionView, collectionLink, collectionStudies } from "./collection-view";
import { Organization, type TaxonomyChange } from "./organization";
import { leave } from "../app/admin/actions";

const navigation = [
  { id: "biblioteca", label: "Biblioteca", icon: LibraryBig, heading: "Biblioteca de estudos", description: "Suas anotações e resumos em áudio, em um só lugar." },
  { id: "audios", label: "Resumos em áudio", icon: Headphones, heading: "Resumos em áudio", description: "Ouça seus estudos enquanto navega pela biblioteca." },
  { id: "colecoes", label: "Séries e playlists", icon: ListMusic, heading: "Séries e playlists", description: "" },
] as const;

const dateFormat = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", timeZone: "America/Sao_Paulo" });
const normalize = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("pt-BR");

function getRoute() {
  const [page, id] = location.hash.slice(1).split("/");
  return { page: navigation.some((entry) => entry.id === page) || ["estudo", "colecao", "organizar"].includes(page) ? page : "biblioteca", id };
}

export function Library({ initialStudies, initialCollections = [], initialTaxonomy = [], loadError = false, canManage = false, uploadMode = "local" }: {
  initialStudies: Study[];
  initialCollections?: StudyCollection[];
  initialTaxonomy?: TaxonomyEntry[];
  loadError?: boolean;
  canManage?: boolean;
  uploadMode?: AudioMode;
}) {
  const [studies, setStudies] = useState(initialStudies);
  const [collections, setCollections] = useState(initialCollections);
  const [taxonomy, setTaxonomy] = useState(initialTaxonomy);
  const [route, setRoute] = useState<{ page: string; id?: string }>({ page: "biblioteca" });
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
  const track = studies.find((study) => study.id === trackId && study.audio);
  const queue = collections.find((item) => item.id === queueId);
  const publishedStudies = studies.filter((study) => study.published);
  const audioStudies = (queue ? collectionStudies(queue, publishedStudies) : publishedStudies).filter((study) => study.audio);
  const activePage = navigation.find((entry) => entry.id === (route.page === "colecao" ? "colecoes" : route.page)) ?? navigation[0];
  const detail = route.page === "estudo" ? studies.find((study) => study.id === route.id) : undefined;
  const publicCollections = collections.filter((item) => canManage || item.studyIds.some((id) => studies.some((study) => study.id === id)));

  useEffect(() => {
    function updateRoute() {
      const next = getRoute();
      setRoute(next);
      if (next.page !== "estudo") setReturnPage(next.page === "colecao" && next.id ? "colecao/" + next.id : next.page);
      setTopic("");
      setSubtopic("");
      window.scrollTo(0, 0);
    }
    updateRoute();
    window.addEventListener("hashchange", updateRoute);
    return () => {
      window.removeEventListener("hashchange", updateRoute);
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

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

  function notify(message: string) {
    setNotice(message);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setNotice(""), 3500);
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
    if (audio && trackId === first.id) audio.currentTime = 0;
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
    location.hash = collectionLink(result);
    notify("Coleção salva.");
  }

  function removeCollection(id: string) {
    setCollections((current) => current.filter((item) => item.id !== id));
    if (queueId === id) setQueueId(undefined);
    setCollectionEditing(undefined);
    location.hash = "#colecoes";
    notify("Coleção excluída.");
  }

  function save({ updatedSeries, ...study }: SavedStudy) {
    const next = editing ? studies.map((item) => item.id === study.id ? study : item) : [study, ...studies];
    setStudies(next);
    if (updatedSeries) setCollections((current) => current.some((item) => item.id === updatedSeries.id)
      ? current.map((item) => item.id === updatedSeries.id ? updatedSeries : item)
      : [updatedSeries, ...current]);
    if (study.document) setReaderRevision((revision) => revision + 1);
    if (!track || track.id === study.id && !study.audio) {
      setTrackId(next.find((item) => item.published && item.audio)?.id);
    }
    notify(!study.published ? "Rascunho salvo." : editing?.published ? "Estudo atualizado." : "Estudo publicado.");
    setEditing(undefined);
    location.hash = studyLink(study);
  }

  async function remove(study: Study) {
    if (!confirm("Excluir “" + study.title + "” e seu áudio?")) return;
    try {
      const result = await fetch("/api/studies/" + encodeURIComponent(study.id), { method: "DELETE" });
      if (!result.ok) throw new Error("Não foi possível excluir o estudo.");
      const next = studies.filter((item) => item.id !== study.id);
      setStudies(next);
      setCollections((current) => current.map((item) => ({ ...item, studyIds: item.studyIds.filter((id) => id !== study.id) })));
      if (track?.id === study.id) setTrackId(next.find((item) => item.published && item.audio)?.id);
      location.hash = "#" + returnPage;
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
    location.hash = "#biblioteca";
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

  const collection = publishedStudies.filter((study) => activePage.id !== "audios" || study.audio);
  const featured = activePage.id === "biblioteca" && !search.trim() && !topic && !subtopic
    ? publishedStudies.find((study) => study.document) || publishedStudies[0] : undefined;
  const query = normalize(search.trim());
  const visible = collection.filter((study) => study.id !== featured?.id && (!topic || topic === study.category)
    && (!subtopic || subtopic === study.subcategory)
    && (!query || normalize([study.title, study.category, study.subcategory, ...study.tags, study.summary, study.notes].join(" ")).includes(query)));
  const topics = [...new Set([...studies, ...taxonomy].map((study) => study.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const filters = topics.filter((name) => collection.some((study) => study.category === name));
  const subfilters = [...new Set(collection.filter((study) => study.subcategory && (!topic || topic === study.category))
    .map((study) => study.subcategory))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const featuredOnly = Boolean(featured && collection.length === 1);

  return (
    <>
      <div className={detail?.document ? "shell shell-reading" : "shell"}>
        <aside className="sidebar" aria-label="Navegação principal">
          <a className="brand" href="#biblioteca" aria-label="Chubukushi, início">
            <span className="brand-mark"><Image src="/logo.png" alt="" width={42} height={42} /></span>
            <span className="brand-name"><strong>Chubukushi</strong><small>DIÁRIO DE ESTUDOS</small></span>
          </a>
          <nav className="navigation" aria-label="Seções da biblioteca">
            {navigation.map(({ id, label, icon: Icon }) => <a key={id} href={"#" + id} title={label}
              aria-current={(route.page === "estudo" ? (returnPage.startsWith("colecao/") ? "colecoes" : returnPage) : activePage.id) === id ? "page" : undefined}><Icon size={18} aria-hidden /><span>{label}</span></a>)}
          </nav>
          <div className="sidebar-foot">
            <span className="foot-icon"><Disc3 size={18} /></span>
            <div><strong className="block text-xs">Meu espaço</strong><small className="text-[11px] text-muted">{publishedStudies.length} {publishedStudies.length === 1 ? "estudo na coleção" : "estudos na coleção"}</small></div>
          </div>
        </aside>
        <div className="workspace">
          <div className="floating-controls">
            <div className="search" role="search" aria-label="Biblioteca">
              <Search size={18} aria-hidden />
              <input ref={input} type="search" placeholder="Buscar estudos…" aria-label="Buscar estudos" aria-keyshortcuts="/" value={search} onChange={(event) => {
                setSearch(event.target.value);
                if (route.page === "estudo" || route.page === "colecao" || route.page === "organizar") location.hash = "#biblioteca";
              }} />
            </div>
            {canManage && <div className="admin-controls flex shrink-0 items-center gap-2">
              <button className="button primary" type="button" onClick={() => setEditing(null)}><Plus size={16} />Novo estudo</button>
              <a className="button secondary admin-organize" href="#organizar" aria-label="Organizar biblioteca" title="Organizar biblioteca"><FolderCog size={16} /><span>Organizar</span></a>
              <form action={handleLeave}><button type="submit" className="button secondary">Sair</button></form>
            </div>}
          </div>
          <main className="main">
            {loadError ? <div className="empty"><h1 className="text-lg font-bold">Não foi possível carregar os estudos</h1><p>Verifique a configuração do banco de dados e atualize a página.</p></div> :
              route.page === "organizar" && canManage ? <Organization taxonomy={taxonomy} drafts={studies.filter((study) => !study.published)}
                editDraft={setEditing} onTaxonomyChange={updateTaxonomy} /> :
              route.page === "colecoes" ? <CollectionGrid
                collections={publicCollections.filter((item) => !query || normalize(item.title + " " + item.description).includes(query))}
                studies={publishedStudies} onCreate={canManage ? () => setCollectionEditing(null) : undefined} /> :
              route.page === "colecao" ? <CollectionView
                collection={publicCollections.find((item) => item.id === route.id)} studies={publishedStudies}
                onEdit={canManage ? setCollectionEditing : undefined} onPlayFirst={playCollection}
                playButton={(study, item) => playButton(study, false, item)} /> :
              route.page === "estudo" ? (
                <article className={detail?.document ? "detail detail-reading" : "detail"}>
                  <a href={"#" + returnPage} className="button secondary detail-back"><ArrowLeft size={16} />{returnPage.startsWith("colecao/") ? "Voltar à coleção" : returnPage === "organizar" ? "Voltar à organização" : "Voltar à biblioteca"}</a>
                  {detail ? <>
                    <header className="detail-header">
                      <div className="min-w-0">
                        <span className="topic">{!detail.published ? "Rascunho" : detail.category}{detail.subcategory && " · " + detail.subcategory}</span>
                        <h1>{detail.title}</h1>
                        {detail.summary && <p className="text-muted">{detail.summary}</p>}
                        <div className="detail-actions mt-5 flex flex-wrap gap-2">
                          {(detail.document || detail.notes) && <button type="button" className={"button " + (detail.audio ? "secondary" : "primary")} onClick={() => {
                            const reader = document.getElementById("leitura-do-estudo");
                            reader?.focus({ preventScroll: true });
                            reader?.scrollIntoView({ block: "start" });
                          }}><FileText size={16} />Ler estudo</button>}
                          {playButton(detail)}
                          {canManage && <>
                            <button type="button" className="button secondary" onClick={() => setEditing(detail)}><Pencil size={15} />Editar</button>
                            <button type="button" className="button secondary" onClick={() => remove(detail)}><Trash2 size={15} />Excluir</button>
                          </>}
                        </div>
                        {detail.tags.length > 0 && <div className="mt-3 flex flex-wrap gap-2" aria-label="Tags do estudo">
                          {detail.tags.map((tag) => <button type="button" className="chip" key={tag} onClick={() => searchTag(tag)}>#{tag}</button>)}
                        </div>}
                        {publicCollections.some((item) => item.studyIds.includes(detail.id)) && <div className="mt-3 flex flex-wrap gap-2" aria-label="Coleções deste estudo">
                          {publicCollections.filter((item) => item.studyIds.includes(detail.id)).map((item) => (
                            <a key={item.id} href={collectionLink(item)} className="chip inline-flex items-center gap-1.5"><ListMusic size={13} aria-hidden />{item.title}</a>
                          ))}
                        </div>}
                      </div>
                      {!detail.document && <div className="detail-cover"><Cover study={detail} /></div>}
                    </header>
                    {detail.document && <DocumentReader key={detail.document + ":" + readerRevision} url={detail.document} title={detail.title} />}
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
                    {detail.notes && <section id={detail.document ? undefined : "leitura-do-estudo"} tabIndex={detail.document ? undefined : -1} className="study-notes mt-6 max-w-3xl pb-5"><h2 className="section-title mb-3">Anotações</h2><div className="whitespace-pre-wrap break-words text-base leading-relaxed text-muted">{detail.notes}</div></section>}
                  </> : <div className="empty">Estudo não encontrado.</div>}
                </article>
              ) : <>
                <header className="page-heading">
                  <h1>{activePage.heading}</h1>
                  <p className="mt-2 text-muted">{activePage.description}</p>
                </header>
                {featured && <section className="hero" aria-labelledby="featured-title">
                  <div className="hero-cover"><Cover study={featured} backdrop /></div>
                  <div className="hero-content">
                    <div className="topic flex items-center gap-2">{featured.document ? <FileText size={15} /> : <AudioLines size={16} />}Estudo em destaque</div>
                    <h2 id="featured-title">{featured.title}</h2>
                    <p className="max-w-md text-muted">{featured.summary}</p>
                    <div className="mt-5 flex flex-wrap gap-2">
                      {playButton(featured)}
                      <a href={studyLink(featured)} className={"button " + (featured.audio ? "secondary" : "primary")}><FileText size={16} />{featured.document ? "Ler dossiê" : "Ler anotações"}</a>
                    </div>
                  </div>
                </section>}
                <section aria-labelledby="collection-heading">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h2 className="section-title" id="collection-heading">{query ? "Resultados da busca" : featuredOnly ? "Explorar biblioteca" : activePage.id === "biblioteca" ? "Estudos recentes" : "Coleção"}</h2>
                    {!featuredOnly && <span aria-live="polite" className="text-xs text-muted">{featured ? collection.length : visible.length} {(featured ? collection.length : visible.length) === 1 ? "estudo" : "estudos"}{featured ? " na biblioteca" : ""}</span>}
                  </div>
                  {filters.length > 0 && <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Filtrar por categoria">
                    {["", ...filters].map((name) => <button type="button" key={name} className="chip" aria-pressed={topic === name} onClick={() => { setTopic(name); setSubtopic(""); }}>{name || "Todas as categorias"}</button>)}
                  </div>}
                  {subfilters.length > 0 && <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filtrar por subcategoria">
                    {["", ...subfilters].map((name) => <button type="button" key={name} className="chip" aria-pressed={subtopic === name} onClick={() => setSubtopic(name)}>{name || "Todas as subcategorias"}</button>)}
                  </div>}
                  {visible.length ? <div className={"study-grid" + (visible.length === 1 ? " study-grid-single" : "")}>
                    {visible.map((study) => <article key={study.id} className="card">
                      <div className="card-media"><Cover study={study} />{playButton(study, true)}</div>
                      <div className="card-body">
                        <span className="topic">{study.category}{study.subcategory && " · " + study.subcategory}</span>
                        <h3><a href={studyLink(study)}>{study.title}</a></h3>
                        <p className="line-clamp-2 text-xs text-muted">{study.summary || study.notes}</p>
                        {study.tags.length > 0 && <div className="card-tags" aria-label="Tags do estudo">
                          {study.tags.map((tag) => <button type="button" className="chip" key={tag} onClick={() => searchTag(tag)}>#{tag}</button>)}
                        </div>}
                        <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-muted">
                          {study.audio ? <Headphones size={13} /> : <FileText size={13} />}
                          {study.audio ? "Áudio e texto" : study.document ? "Documento HTML" : "Anotações"}<span aria-hidden>·</span><time dateTime={study.date}>{dateFormat.format(new Date(study.date)).replace(".", "")}</time>
                        </div>
                      </div>
                    </article>)}
                  </div> : !featuredOnly && <div className="empty">
                    <div className="mb-2 flex justify-center text-accent"><Search size={24} /></div>
                    <h3 className="text-lg font-bold text-white">{collection.length ? "Nenhum estudo encontrado" : activePage.id === "audios" ? "Nenhum resumo em áudio" : "Nenhum estudo publicado"}</h3>
                    {collection.length > 0 && <p>Experimente outra categoria ou termo de busca.</p>}
                  </div>}
                </section>
              </>}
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
    </>
  );
}

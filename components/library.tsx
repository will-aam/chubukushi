"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import type AudioPlayer from "react-h5-audio-player";
import {
  ArrowLeft, AudioLines, Bookmark, Disc3, FileText, Headphones,
  LibraryBig, Pause, Pencil, Play, Plus, Search, Trash2,
} from "lucide-react";
import type { Study } from "../lib/types";
import type { AudioMode } from "../lib/audio-formats";
import { Cover, studyLink } from "./cover";
import { DocumentReader } from "./document-reader";
import { Player } from "./player";
import { StudyEditor } from "./study-editor";
import { leave } from "../app/admin/actions";

const navigation = [
  { id: "biblioteca", label: "Biblioteca", icon: LibraryBig, heading: "Biblioteca de estudos", description: "Suas anotações e resumos em áudio, em um só lugar." },
  { id: "audios", label: "Resumos em áudio", icon: Headphones, heading: "Resumos em áudio", description: "Ouça seus estudos enquanto navega pela biblioteca." },
  { id: "salvos", label: "Salvos", icon: Bookmark, heading: "Estudos salvos", description: "Volte às anotações e aos áudios que você marcou." },
] as const;

const dateFormat = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", timeZone: "America/Sao_Paulo" });
const savedKey = "estudo-em-faixa-salvos";
const normalize = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("pt-BR");

function getRoute() {
  const [page, id] = location.hash.slice(1).split("/");
  return { page: navigation.some((entry) => entry.id === page) || page === "estudo" ? page : "biblioteca", id };
}

export function Library({ initialStudies, loadError = false, canManage = false, uploadMode = "local" }: {
  initialStudies: Study[];
  loadError?: boolean;
  canManage?: boolean;
  uploadMode?: AudioMode;
}) {
  const [studies, setStudies] = useState(initialStudies);
  const [route, setRoute] = useState<{ page: string; id?: string }>({ page: "biblioteca" });
  const [returnPage, setReturnPage] = useState("biblioteca");
  const [search, setSearch] = useState("");
  const [topic, setTopic] = useState("");
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [trackId, setTrackId] = useState(() => (initialStudies.find((study) => study.document && study.audio)
    || initialStudies.find((study) => study.audio))?.id);
  const [playing, setPlaying] = useState(false);
  const [editing, setEditing] = useState<Study | null | undefined>();
  const [notice, setNotice] = useState("");
  const [readerRevision, setReaderRevision] = useState(0);
  const player = useRef<AudioPlayer>(null);
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shouldPlay = useRef(false);
  const track = studies.find((study) => study.id === trackId && study.audio);
  const audioStudies = studies.filter((study) => study.audio);
  const activePage = navigation.find((entry) => entry.id === route.page) ?? navigation[0];
  const detail = route.page === "estudo" ? studies.find((study) => study.id === route.id) : undefined;

  useEffect(() => {
    function updateRoute() {
      const next = getRoute();
      setRoute(next);
      if (next.page !== "estudo") setReturnPage(next.page);
      setTopic("");
      window.scrollTo(0, 0);
    }
    updateRoute();
    window.addEventListener("hashchange", updateRoute);
    try {
      const list: unknown = JSON.parse(localStorage.getItem(savedKey) || "[]");
      if (Array.isArray(list)) setSaved(new Set(list.filter((id): id is string => typeof id === "string")));
    } catch {}
    return () => {
      window.removeEventListener("hashchange", updateRoute);
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (event.key !== "/" || event.ctrlKey || event.metaKey || editing !== undefined
        || (event.target instanceof Element && event.target.closest("input, textarea, [contenteditable]"))) return;
      event.preventDefault();
      input.current?.focus();
    }
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, [editing]);

  useEffect(() => {
    if (!shouldPlay.current) return;
    shouldPlay.current = false;
    player.current?.playAudioPromise();
  }, [track?.audio]);

  function notify(message: string) {
    setNotice(message);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setNotice(""), 3500);
  }

  function playStudy(study: Study) {
    if (!study.audio) return;
    if (trackId !== study.id) {
      shouldPlay.current = true;
      setPlaying(false);
      setTrackId(study.id);
      return;
    }
    if (player.current?.isPlaying()) player.current.audio.current?.pause();
    else player.current?.playAudioPromise();
  }

  function step(direction: number, wrap = true) {
    if (!audioStudies.length) return;
    const index = audioStudies.findIndex((study) => study.id === trackId);
    const next = index + direction;
    if (!wrap && next >= audioStudies.length) return;
    const selected = audioStudies[(next + audioStudies.length) % audioStudies.length];
    if (selected.id !== trackId) playStudy(selected);
  }

  function mark(study: Study) {
    const next = new Set(saved);
    if (next.has(study.id)) next.delete(study.id);
    else next.add(study.id);
    setSaved(next);
    try {
      localStorage.setItem(savedKey, JSON.stringify([...next]));
      notify(next.has(study.id) ? "Estudo salvo." : "Estudo removido dos salvos.");
    } catch {
      notify("Sua seleção fica disponível até fechar esta página.");
    }
  }

  function save(study: Study) {
    const next = editing ? studies.map((item) => item.id === study.id ? study : item) : [study, ...studies];
    setStudies(next);
    if (study.document) setReaderRevision((revision) => revision + 1);
    if (!track || track.id === study.id && !study.audio) {
      setTrackId(next.find((item) => item.audio)?.id);
    }
    notify(editing ? "Estudo atualizado." : "Estudo publicado.");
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
      if (track?.id === study.id) setTrackId(next.find((item) => item.audio)?.id);
      location.hash = "#" + returnPage;
      notify("Estudo excluído.");
    } catch {
      notify("Não foi possível excluir o estudo.");
    }
  }

  function playButton(study: Study, compact = false) {
    if (!study.audio) return null;
    const isPlaying = track?.id === study.id && playing;
    const label = isPlaying ? "Pausar" : "Ouvir resumo";
    const Icon = isPlaying ? Pause : Play;
    return <button type="button" className={compact ? "card-play" : "button primary"} onClick={() => playStudy(study)}
      aria-label={label + " — " + study.title} title={label}><Icon size={16} fill="currentColor" />{compact ? null : label}</button>;
  }

  function saveButton(study: Study, compact = false) {
    const marked = saved.has(study.id);
    const label = marked ? "Remover dos salvos" : "Salvar estudo";
    return <button type="button" className={compact ? "icon-button card-save" : "button secondary"} onClick={() => mark(study)}
      aria-label={label} aria-pressed={marked} title={label}><Bookmark size={16} fill={marked ? "currentColor" : "none"} />{compact ? null : marked ? "Salvo" : "Salvar"}</button>;
  }

  const collection = studies.filter((study) => activePage.id === "audios" ? study.audio : activePage.id === "salvos" ? saved.has(study.id) : true);
  const featured = activePage.id === "biblioteca" && !search.trim() && !topic
    ? studies.find((study) => study.document) || studies[0] : undefined;
  const query = normalize(search.trim());
  const visible = collection.filter((study) => study.id !== featured?.id && (!topic || topic === study.category)
    && (!query || normalize([study.title, study.category, study.summary, study.notes].join(" ")).includes(query)));
  const topics = [...new Set(studies.map((study) => study.category))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const filters = topics.filter((name) => collection.some((study) => study.category === name));

  return (
    <>
      <div className={detail?.document ? "shell shell-reading" : "shell"}>
        <aside className="sidebar" aria-label="Navegação principal">
          <a className="brand" href="#biblioteca" aria-label="Chubukushi, início">
            <span className="brand-mark"><Image src="/logo.png" alt="" width={42} height={42} /></span>
            <span className="brand-name"><strong>Chubukushi</strong><small>DIÁRIO DE ESTUDOS</small></span>
          </a>
          <nav className="navigation" aria-label="Seções da biblioteca">
            {navigation.map(({ id, label, icon: Icon }) => <a key={id} href={"#" + id} title={label} aria-current={(route.page === "estudo" ? returnPage : activePage.id) === id ? "page" : undefined}><Icon size={18} aria-hidden /><span>{label}</span></a>)}
          </nav>
          <div className="sidebar-foot">
            <span className="foot-icon"><Disc3 size={18} /></span>
            <div><strong className="block text-xs">Meu espaço</strong><small className="text-[11px] text-muted">{studies.length} {studies.length === 1 ? "estudo na coleção" : "estudos na coleção"}</small></div>
          </div>
        </aside>
        <div className="workspace">
          <header className="topbar">
            <a href="#biblioteca" className="brand-mark mobile-brand" aria-label="Chubukushi, início"><Image src="/logo.png" alt="" width={35} height={35} /></a>
            <label className="search">
              <Search size={17} aria-hidden />
              <input ref={input} type="search" placeholder="Buscar estudos…" aria-label="Buscar estudos" value={search} onChange={(event) => {
                setSearch(event.target.value);
                if (route.page === "estudo") location.hash = "#biblioteca";
              }} />
              <kbd>/</kbd>
            </label>
            {canManage && <div className="flex shrink-0 items-center gap-2">
              <button className="button primary" type="button" onClick={() => setEditing(null)}><Plus size={16} />Novo estudo</button>
              <form action={leave}><button type="submit" className="button secondary">Sair</button></form>
            </div>}
          </header>
          <main className="main">
            {loadError ? <div className="empty"><h1 className="text-lg font-bold">Não foi possível carregar os estudos</h1><p>Verifique a configuração do banco de dados e atualize a página.</p></div> :
              route.page === "estudo" ? (
                <article className={detail?.document ? "detail detail-reading" : "detail"}>
                  <a href={"#" + returnPage} className="button secondary detail-back"><ArrowLeft size={16} />Voltar à coleção</a>
                  {detail ? <>
                    <header className="detail-header">
                      <div className="min-w-0">
                        <span className="topic">{detail.category}</span>
                        <h1>{detail.title}</h1>
                        {detail.summary && <p className="text-muted">{detail.summary}</p>}
                        <div className="mt-5 flex flex-wrap gap-2">
                          {playButton(detail)}{saveButton(detail)}
                          {canManage && <>
                            <button type="button" className="button secondary" onClick={() => setEditing(detail)}><Pencil size={15} />Editar</button>
                            <button type="button" className="button secondary" onClick={() => remove(detail)}><Trash2 size={15} />Excluir</button>
                          </>}
                        </div>
                      </div>
                      {!detail.document && <div className="detail-cover"><Cover study={detail} /></div>}
                    </header>
                    {detail.document && <DocumentReader key={detail.document + ":" + readerRevision} url={detail.document} title={detail.title} />}
                    {detail.notes && <section className="mt-6 max-w-3xl pb-5"><h2 className="section-title mb-3">Anotações</h2><div className="whitespace-pre-wrap break-words text-base leading-relaxed text-muted">{detail.notes}</div></section>}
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
                {!(featured && collection.length === 1) && <section aria-labelledby="collection-heading">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h2 className="section-title" id="collection-heading">{query ? "Resultados da busca" : activePage.id === "biblioteca" ? "Estudos recentes" : "Coleção"}</h2>
                    <span aria-live="polite" className="text-xs text-muted">{visible.length} {visible.length === 1 ? "estudo" : "estudos"}</span>
                  </div>
                  {filters.length > 0 && <div className="mb-4 flex flex-wrap gap-2" aria-label="Filtrar por tópico">
                    {["", ...filters].map((name) => <button type="button" key={name} className="chip" aria-pressed={topic === name} onClick={() => setTopic(name)}>{name || "Todos"}</button>)}
                  </div>}
                  {visible.length ? <div className="study-grid">
                    {visible.map((study) => <article key={study.id} className="card">
                      <div className="card-media"><Cover study={study} />{playButton(study, true)}{saveButton(study, true)}</div>
                      <div className="card-body">
                        <span className="topic">{study.category}</span>
                        <h3><a href={studyLink(study)}>{study.title}</a></h3>
                        <p className="line-clamp-2 text-xs text-muted">{study.summary || study.notes}</p>
                        <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-muted">
                          {study.audio ? <Headphones size={13} /> : <FileText size={13} />}
                          {study.audio ? "Áudio e texto" : study.document ? "Documento HTML" : "Anotações"}<span aria-hidden>·</span><time dateTime={study.date}>{dateFormat.format(new Date(study.date)).replace(".", "")}</time>
                        </div>
                      </div>
                    </article>)}
                  </div> : <div className="empty">
                    <div className="mb-2 flex justify-center text-accent">{activePage.id === "salvos" ? <Bookmark size={24} /> : <Search size={24} />}</div>
                    <h3 className="text-lg font-bold text-white">{collection.length ? "Nenhum estudo encontrado" : activePage.id === "salvos" ? "Nenhum estudo salvo" : activePage.id === "audios" ? "Nenhum resumo em áudio" : "Nenhum estudo publicado"}</h3>
                    {collection.length > 0 && <p>Experimente outro tópico ou termo de busca.</p>}
                    {!collection.length && activePage.id === "salvos" && <p>Marque um estudo na biblioteca para voltar a ele aqui.</p>}
                  </div>}
                </section>}
              </>}
          </main>
        </div>
      </div>
      <Player player={player} track={track} queueSize={audioStudies.length} onPlaying={setPlaying} onStep={step}
        onError={() => notify("Não foi possível reproduzir este áudio.")} />
      {canManage && editing !== undefined && <StudyEditor study={editing || undefined} topics={topics} uploadMode={uploadMode} onClose={() => setEditing(undefined)} onSave={save} />}
      {notice && <div className="toast" role="status">{notice}</div>}
    </>
  );
}

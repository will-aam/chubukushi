import Link from "next/link";
import { ArrowLeft, ArrowRight, Layers3, ListMusic, Pencil, Play, Plus } from "lucide-react";
import type { ReactNode } from "react";
import type { Study, StudyCollection } from "../lib/types";
import { Cover, studyLink } from "./cover";

export function collectionLink(collection: StudyCollection) {
  return "/#colecao/" + encodeURIComponent(collection.id);
}

export function collectionStudies(collection: StudyCollection, studies: Study[]) {
  const indexed = new Map(studies.map((study) => [study.id, study]));
  return collection.studyIds.flatMap((id) => indexed.get(id) ?? []);
}

function collectionLabel(collection: StudyCollection) {
  return collection.kind === "series" ? "Série" : "Playlist";
}

export function CollectionGrid({ collections, studies, onCreate }: {
  collections: StudyCollection[];
  studies: Study[];
  onCreate?: () => void;
}) {
  return (
    <>
      <header className="page-heading collection-heading">
        <div><h1>Séries e playlists</h1><p className="mt-2 text-muted">Estudos organizados em sequência para ler ou ouvir.</p></div>
        {onCreate && <button type="button" className="button primary" onClick={onCreate}><Plus size={16} />Nova coleção</button>}
      </header>
      {collections.length ? <div className="study-grid">
        {collections.map((collection) => {
          const entries = collectionStudies(collection, studies);
          return <article key={collection.id} className="card">
            <div className="card-media"><Cover study={entries[0]} /></div>
            <div className="card-body">
              <span className="topic">{collectionLabel(collection)}</span>
              <h3><a href={collectionLink(collection)}>{collection.title}</a></h3>
              {collection.description && <p className="line-clamp-2 text-xs text-muted">{collection.description}</p>}
              <a href={collectionLink(collection)} className="mt-3 inline-flex items-center gap-2 text-xs text-muted hover:text-white">
                {entries.length} {entries.length === 1 ? "estudo" : "estudos"}<ArrowRight size={14} aria-hidden />
              </a>
            </div>
          </article>;
        })}
      </div> : <div className="empty">
        <ListMusic size={25} className="mx-auto mb-2" aria-hidden />
        <h2 className="text-lg font-bold text-white">Nenhuma série ou playlist encontrada</h2>
      </div>}
    </>
  );
}

export function CollectionView({ collection, studies, onEdit, onPlayFirst, playButton }: {
  collection?: StudyCollection;
  studies: Study[];
  onEdit?: (collection: StudyCollection) => void;
  onPlayFirst: (study: Study, collection: StudyCollection) => void;
  playButton: (study: Study, collection: StudyCollection) => ReactNode;
}) {
  const entries = collection ? collectionStudies(collection, studies) : [];
  const first = entries.find((study) => study.audio);
  return (
    <article className="detail">
      <Link href="/#colecoes" className="button secondary detail-back"><ArrowLeft size={16} />Voltar às coleções</Link>
      {collection ? <>
        <header className="collection-detail">
          <span className="topic inline-flex items-center gap-2"><Layers3 size={15} aria-hidden />{collectionLabel(collection)}</span>
          <h1>{collection.title}</h1>
          {collection.description && <p className="text-muted">{collection.description}</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            {first && <button type="button" className="button primary" onClick={() => onPlayFirst(first, collection)}><Play size={16} fill="currentColor" />Ouvir do início</button>}
            {onEdit && <button type="button" className="button secondary" onClick={() => onEdit(collection)}><Pencil size={15} />Editar coleção</button>}
          </div>
        </header>
        <h2 className="section-title mb-3 mt-6">{collection.kind === "series" ? "Etapas da série" : "Estudos da playlist"}</h2>
        {entries.length ? <ol className="collection-tracks">
          {entries.map((study, index) => <li key={study.id} className="collection-track">
            <span className="collection-position">{index + 1}</span>
            <div className="collection-cover"><Cover study={study} variant="thumb" /></div>
            <div className="min-w-0 flex-1">
              <Link href={studyLink(study)} className="break-words font-extrabold hover:underline">{study.title}</Link>
              <p className="text-xs text-muted">{study.category}{study.subcategory && " · " + study.subcategory}</p>
            </div>
            {playButton(study, collection)}
          </li>)}
        </ol> : <div className="empty">Esta coleção ainda não tem estudos.</div>}
      </> : <div className="empty">Coleção não encontrada.</div>}
    </article>
  );
}

"use client";

import Link from "next/link";
import { AudioLines, FileText, Headphones, Search } from "lucide-react";
import { Cover, studyLink } from "./cover";
import { CollectionGrid, CollectionView } from "./collection-view";
import { Organization } from "./organization";
import { navigation, useLibrary } from "./library-context";

const dateFormat = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", timeZone: "America/Sao_Paulo" });
const normalize = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("pt-BR");

export function Library() {
  const {
    studies,
    publishedStudies,
    publicCollections,
    taxonomy,
    route,
    search,
    topic,
    subtopic,
    canManage,
    setTopic,
    setSubtopic,
    setCollectionEditing,
    searchTag,
    playButton,
    playCollection,
    openEditor,
    updateTaxonomy,
  } = useLibrary();

  const activePage = navigation.find((entry) => entry.id === (route.page === "colecao" ? "colecoes" : route.page)) ?? navigation[0];
  const collection = publishedStudies.filter((study) => activePage.id !== "audios" || study.audio);
  const featured = activePage.id === "biblioteca" && !search.trim() && !topic && !subtopic
    ? publishedStudies.find((study) => study.document) || publishedStudies[0] : undefined;
  const query = normalize(search.trim());
  const visible = collection.filter((study) => study.id !== featured?.id && (!topic || topic === study.category)
    && (!subtopic || subtopic === study.subcategory)
    && (!query || normalize([
      study.title,
      study.category,
      study.subcategory,
      ...study.tags,
      study.summary,
      study.notes || study.notesPreview || "",
    ].join(" ")).includes(query)));
  const topics = [...new Set([...studies, ...taxonomy].map((study) => study.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const filters = topics.filter((name) => collection.some((study) => study.category === name));
  const subfilters = [...new Set(collection.filter((study) => study.subcategory && (!topic || topic === study.category))
    .map((study) => study.subcategory))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const featuredOnly = Boolean(featured && collection.length === 1);

  if (route.page === "organizar" && canManage) {
    return (
      <Organization
        taxonomy={taxonomy}
        drafts={studies.filter((study) => !study.published)}
        editDraft={openEditor}
        onTaxonomyChange={updateTaxonomy}
      />
    );
  }

  if (route.page === "colecoes") {
    return (
      <CollectionGrid
        collections={publicCollections.filter((item) => !query || normalize(item.title + " " + item.description).includes(query))}
        studies={publishedStudies}
        onCreate={canManage ? () => setCollectionEditing(null) : undefined}
      />
    );
  }

  if (route.page === "colecao") {
    return (
      <CollectionView
        collection={publicCollections.find((item) => item.id === route.id)}
        studies={publishedStudies}
        onEdit={canManage ? setCollectionEditing : undefined}
        onPlayFirst={playCollection}
        playButton={(study, item) => playButton(study, false, item)}
      />
    );
  }

  return (
    <>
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
            <Link href={studyLink(featured)} className={"button " + (featured.audio ? "secondary" : "primary")}><FileText size={16} />{featured.document ? "Ler dossiê" : "Ler anotações"}</Link>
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
              <h3><Link href={studyLink(study)}>{study.title}</Link></h3>
              <p className="line-clamp-2 text-xs text-muted">{study.summary || study.notes || study.notesPreview}</p>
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
    </>
  );
}

import { randomUUID } from "node:crypto";
import { Prisma } from "../generated/prisma/client";
import { prisma, table } from "./prisma";
import { sqlite } from "./sqlite";
import { addLocalPublishedEpisode, addPublishedEpisode } from "./collections";
import { studyAssetUrl } from "./attachment-formats";
import { r2ObjectKey } from "./r2-ref";
import { InputError, notesRequired } from "./study-input";
import type { EpisodePlacement, Study, StudyFields, StudyRow } from "./types";

const localSelection = `
  SELECT studies.*, study_documents.study_id IS NOT NULL AS hasDocument
  FROM studies LEFT JOIN study_documents ON study_documents.study_id = studies.id
`;

const localSummarySelection = `
  SELECT studies.id, studies.title, studies.category, studies.subcategory, studies.tags, studies.summary,
    SUBSTR(studies.notes, 1, 220) AS notesPreview, (LENGTH(studies.notes) > 0) AS hasNotes,
    studies.audio, studies.cover, studies.date, studies.published,
    studies.pdfFile, studies.pdfName, studies.docxFile, studies.docxName,
    studies.draftSeriesId, studies.draftEpisodeNumber,
    study_documents.study_id IS NOT NULL AS hasDocument
  FROM studies LEFT JOIN study_documents ON study_documents.study_id = studies.id
`;

type LocalStudy = Omit<StudyRow, "published"> & { published: number; hasDocument: number };
type LocalSummaryStudy = Omit<LocalStudy, "notes"> & { notesPreview: string; hasNotes: number };
type RemoteStudy = Omit<StudyRow, "date"> & { date: Date; document: { studyId: string } | null };
type RemoteSummaryStudy = Omit<StudyRow, "date" | "notes"> & {
  date: Date;
  notesPreview: string;
  hasNotes: boolean;
  hasDocument: boolean;
};
type Files = Pick<StudyRow, "audio" | "cover" | "pdfFile" | "pdfName" | "docxFile" | "docxName">;
export type StudyChange = Partial<Files> & { html?: string | null; published?: boolean; episode?: EpisodePlacement | null };
type DraftFields = Pick<StudyRow, "draftSeriesId" | "draftEpisodeNumber">;

function draftFields(episode: EpisodePlacement | null) {
  return { draftSeriesId: episode?.seriesId ?? null, draftEpisodeNumber: episode?.number ?? null };
}

function draftPlacement(row: DraftFields): EpisodePlacement | null {
  return row.draftSeriesId ? { seriesId: row.draftSeriesId, number: row.draftEpisodeNumber } : null;
}

const documentId = { select: { studyId: true } } as const;
const fileFields = { audio: true, cover: true, pdfFile: true, pdfName: true, docxFile: true, docxName: true, published: true } as const;
const isPrivateAsset = (reference?: string | null) => Boolean(r2ObjectKey(reference));

function filesAfter(change: StudyChange, previous?: Files): Files {
  return {
    audio: change.audio === undefined ? previous?.audio ?? null : change.audio,
    cover: change.cover === undefined ? previous?.cover ?? null : change.cover,
    pdfFile: change.pdfFile === undefined ? previous?.pdfFile ?? null : change.pdfFile,
    pdfName: change.pdfName === undefined ? previous?.pdfName ?? null : change.pdfName,
    docxFile: change.docxFile === undefined ? previous?.docxFile ?? null : change.docxFile,
    docxName: change.docxName === undefined ? previous?.docxName ?? null : change.docxName,
  };
}

function obsoleteFiles(previous: Files, current: Files) {
  return {
    audio: previous.audio === current.audio ? null : previous.audio,
    cover: previous.cover === current.cover ? null : previous.cover,
    pdfFile: previous.pdfFile === current.pdfFile ? null : previous.pdfFile,
    docxFile: previous.docxFile === current.docxFile ? null : previous.docxFile,
  };
}

function checkPublication(fields: StudyFields, files: Files, published: boolean, hasDocument: boolean) {
  if (!published) return;
  if (!fields.category) throw new InputError("Informe a categoria antes de publicar.");
  if (!fields.notes && !hasDocument && !files.audio && !files.pdfFile && !files.docxFile) throw new InputError(notesRequired);
}

function publishingState(previous: boolean, target?: boolean) {
  if (previous && target === false) throw new InputError("Este estudo já está publicado.");
  return target ?? previous;
}

function present(row: LocalStudy | RemoteStudy | LocalSummaryStudy | RemoteSummaryStudy): Study {
  const { id, title, category, subcategory, tags, summary, audio, cover, date, pdfFile, pdfName, docxFile, docxName } = row;
  const published = Boolean(row.published);
  const hasDocument = "document" in row ? row.document : row.hasDocument;
  const isFull = "notes" in row;
  const notes = isFull ? row.notes : "";
  const notesPreview = isFull ? row.notes.slice(0, 220) : (row.notesPreview ?? "");
  const hasNotes = isFull ? row.notes.length > 0 : Boolean(row.hasNotes);
  const notesLoaded = isFull ? true : !hasNotes;
  const version = (reference: string) => reference.split("/").at(-1);
  const attachments: Study["attachments"] = {};
  if (pdfFile && pdfName) attachments.pdf = { name: pdfName, url: studyAssetUrl(id, "pdf", version(pdfFile)) };
  if (docxFile && docxName) attachments.docx = { name: docxName, url: studyAssetUrl(id, "docx", version(docxFile)) };
  return {
    id, title, category, subcategory, tags: tags ? tags.split("\n") : [], summary,
    notes, notesPreview, hasNotes, notesLoaded, published, attachments,
    draftEpisode: published ? undefined : draftPlacement(row) ?? undefined,
    cover: cover && isPrivateAsset(cover) ? studyAssetUrl(id, "cover", version(cover)) : cover,
    date: typeof date === "string" ? date : date.toISOString(),
    audio: audio ? (isPrivateAsset(audio) ? studyAssetUrl(id, "audio", version(audio)) : "/audio/" + encodeURIComponent(audio)) : null,
    document: hasDocument ? "/documentos/" + encodeURIComponent(id) : null,
  };
}

export async function listStudies(includeDrafts = false) {
  const rows = process.env.DATABASE_URL
    ? await prisma().$queryRaw<RemoteSummaryStudy[]>`
      SELECT s."id", s."title", s."category", s."subcategory", s."tags", s."summary",
        LEFT(s."notes", 220) AS "notesPreview", (LENGTH(s."notes") > 0) AS "hasNotes",
        s."audio", s."cover", s."published", s."pdfFile", s."pdfName", s."docxFile", s."docxName",
        s."draftSeriesId", s."draftEpisodeNumber", s."date",
        (d."studyId" IS NOT NULL) AS "hasDocument"
      FROM ${table("Study")} s
      LEFT JOIN ${table("StudyDocument")} d ON d."studyId" = s."id"
      ${includeDrafts ? Prisma.empty : Prisma.sql`WHERE s."published" = true`}
      ORDER BY s."date" DESC
    `
    : sqlite().prepare(localSummarySelection + (includeDrafts ? "" : " WHERE studies.published = 1") + " ORDER BY date DESC").all() as LocalSummaryStudy[];
  return rows.map(present);
}

export async function getStudy(id: string, includeDrafts = false): Promise<Study | null> {
  if (process.env.DATABASE_URL) {
    const row = await prisma().study.findFirst({
      where: { id, published: includeDrafts ? undefined : true },
      include: { document: documentId },
    });
    return row ? present(row) : null;
  }
  const row = sqlite().prepare(localSelection + " WHERE studies.id = ? AND (studies.published = 1 OR ?)")
    .get(id, Number(includeDrafts)) as LocalStudy | undefined;
  return row ? present(row) : null;
}

export async function getDocument(id: string, includeDrafts = false) {
  if (process.env.DATABASE_URL) {
    return prisma().studyDocument.findFirst({ where: { studyId: id, study: includeDrafts ? undefined : { published: true } } });
  }
  return sqlite().prepare(`
    SELECT html FROM study_documents INNER JOIN studies ON studies.id = study_documents.study_id
    WHERE study_id = ? AND (studies.published = 1 OR ?)
  `).get(id, Number(includeDrafts)) as { html: string } | undefined;
}

export async function updateStudyDocument(id: string, html: string): Promise<boolean> {
  if (process.env.DATABASE_URL) {
    const exists = await prisma().study.findUnique({ where: { id }, select: { id: true } });
    if (!exists) return false;
    await prisma().studyDocument.upsert({
      where: { studyId: id },
      create: { studyId: id, html },
      update: { html },
    });
    return true;
  }
  const db = sqlite();
  const exists = db.prepare("SELECT 1 FROM studies WHERE id = ?").get(id);
  if (!exists) return false;
  db.prepare(`
    INSERT INTO study_documents (study_id, html) VALUES (?, ?)
    ON CONFLICT(study_id) DO UPDATE SET html = excluded.html
  `).run(id, html);
  return true;
}

export async function getStudyFiles(id: string, includeDrafts: boolean) {
  if (process.env.DATABASE_URL) {
    return prisma().study.findFirst({ where: { id, published: includeDrafts ? undefined : true }, select: fileFields });
  }
  const row = sqlite().prepare(`
    SELECT audio, cover, pdfFile, pdfName, docxFile, docxName, published FROM studies WHERE id = ? AND (published = 1 OR ?)
  `).get(id, Number(includeDrafts)) as (Files & { published: number }) | undefined;
  return row ? { ...row, published: Boolean(row.published) } : undefined;
}

export async function canReadLocalFile(kind: "audio" | "cover", file: string) {
  if (process.env.DATABASE_URL) return Boolean(await prisma().study.findFirst({ where: { published: true, [kind]: file }, select: { id: true } }));
  const column = kind === "audio" ? "audio" : "cover";
  return Boolean(sqlite().prepare(`SELECT 1 FROM studies WHERE published = 1 AND ${column} = ?`).get(file));
}

export async function isFileReferencedInStudies(reference: string): Promise<boolean> {
  if (!reference) return false;
  if (process.env.DATABASE_URL) {
    return Boolean(await prisma().study.findFirst({
      where: {
        OR: [
          { audio: reference },
          { cover: reference },
          { pdfFile: reference },
          { docxFile: reference },
        ],
      },
      select: { id: true },
    }));
  }
  return Boolean(sqlite().prepare(`
    SELECT 1 FROM studies WHERE audio = ? OR cover = ? OR pdfFile = ? OR docxFile = ? LIMIT 1
  `).get(reference, reference, reference, reference));
}

export async function createStudy(fields: StudyFields, change: StudyChange) {
  const id = randomUUID();
  const html = change.html ?? undefined;
  const { published = true } = change;
  const episode = change.episode ?? null;
  const draft = draftFields(published ? null : episode);
  const files = filesAfter(change);
  checkPublication(fields, files, published, Boolean(html));
  if (process.env.DATABASE_URL) {
    return prisma().$transaction(async (tx) => {
      const row = await tx.study.create({
        data: { id, ...fields, ...files, ...draft, published, document: html ? { create: { html } } : undefined },
        include: { document: documentId },
      });
      const updatedSeries = published && episode ? await addPublishedEpisode(tx, id, episode) : undefined;
      return { ...present(row), updatedSeries };
    });
  }

  const row = { ...fields, ...files, ...draft, id, published: Number(published), date: new Date().toISOString(),
    subcategory: fields.subcategory ?? "", tags: fields.tags ?? "", hasDocument: Number(Boolean(html)) };
  const db = sqlite();
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare(`
      INSERT INTO studies (id, title, category, subcategory, tags, summary, notes, audio, date, cover,
        published, pdfFile, pdfName, docxFile, docxName, draftSeriesId, draftEpisodeNumber)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, row.title, row.category, row.subcategory, row.tags, row.summary, row.notes, row.audio, row.date, row.cover,
      row.published, row.pdfFile, row.pdfName, row.docxFile, row.docxName, row.draftSeriesId, row.draftEpisodeNumber);
    if (html) db.prepare("INSERT INTO study_documents (study_id, html) VALUES (?, ?)").run(id, html);
    const updatedSeries = published && episode ? addLocalPublishedEpisode(db, id, episode) : undefined;
    db.exec("COMMIT");
    return { ...present(row), updatedSeries };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export async function updateStudy(id: string, fields: StudyFields, change: StudyChange) {
  const { html } = change;
  if (process.env.DATABASE_URL) {
    return prisma().$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<Files & DraftFields & { published: boolean }>>`
        SELECT "audio", "cover", "published", "pdfFile", "pdfName", "docxFile", "docxName", "draftSeriesId", "draftEpisodeNumber"
        FROM ${table("Study")} WHERE "id" = ${id} FOR UPDATE
      `;
      const existing = rows[0];
      if (!existing) return null;
      const files = filesAfter(change, existing);
      const published = publishingState(existing.published, change.published);
      const episode = change.episode === undefined ? draftPlacement(existing) : change.episode;
      const hasDocument = html === null ? false : Boolean(html || (!fields.notes && published && await tx.studyDocument.findUnique({ where: { studyId: id }, select: { studyId: true } })));
      checkPublication(fields, files, published, hasDocument);
      if (html === null) await tx.studyDocument.deleteMany({ where: { studyId: id } });
      const updated = await tx.study.update({
        where: { id },
        data: { ...fields, ...files, ...draftFields(published ? null : episode), published, date: published && !existing.published ? new Date() : undefined,
          document: html ? { upsert: { create: { html }, update: { html } } } : undefined },
        include: { document: documentId },
      });
      const updatedSeries = published && !existing.published && episode ? await addPublishedEpisode(tx, id, episode) : undefined;
      return { study: { ...present(updated), updatedSeries }, obsolete: obsoleteFiles(existing, files) };
    });
  }

  const db = sqlite();
  db.exec("BEGIN IMMEDIATE");
  try {
    const existing = db.prepare(localSelection + " WHERE studies.id = ?").get(id) as LocalStudy | undefined;
    if (!existing) {
      db.exec("COMMIT");
      return null;
    }
    const files = filesAfter(change, existing);
    const published = publishingState(Boolean(existing.published), change.published);
    const episode = change.episode === undefined ? draftPlacement(existing) : change.episode;
    const hasDocument = html === null ? false : Boolean(html || existing.hasDocument);
    checkPublication(fields, files, published, hasDocument);
    const row = { ...existing, ...fields, ...files, ...draftFields(published ? null : episode),
      published: Number(published), hasDocument: Number(hasDocument),
      date: published && !existing.published ? new Date().toISOString() : existing.date,
      subcategory: fields.subcategory ?? existing.subcategory, tags: fields.tags ?? existing.tags };
    db.prepare(`
      UPDATE studies SET title = ?, category = ?, subcategory = ?, tags = ?, summary = ?, notes = ?, audio = ?, cover = ?,
        published = ?, date = ?, pdfFile = ?, pdfName = ?, docxFile = ?, docxName = ?, draftSeriesId = ?, draftEpisodeNumber = ? WHERE id = ?
    `).run(row.title, row.category, row.subcategory, row.tags, row.summary, row.notes, row.audio, row.cover,
      row.published, row.date, row.pdfFile, row.pdfName, row.docxFile, row.docxName, row.draftSeriesId, row.draftEpisodeNumber, id);
    if (html === null) db.prepare("DELETE FROM study_documents WHERE study_id = ?").run(id);
    else if (html) db.prepare(`
      INSERT INTO study_documents (study_id, html) VALUES (?, ?)
      ON CONFLICT(study_id) DO UPDATE SET html = excluded.html
    `).run(id, html);
    const updatedSeries = published && !existing.published && episode ? addLocalPublishedEpisode(db, id, episode) : undefined;
    db.exec("COMMIT");
    return { study: { ...present(row), updatedSeries }, obsolete: obsoleteFiles(existing, files) };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export async function deleteStudy(id: string) {
  if (process.env.DATABASE_URL) {
    const rows = await prisma().$queryRaw<Files[]>`
      DELETE FROM ${table("Study")} WHERE "id" = ${id} RETURNING "audio", "cover", "pdfFile", "pdfName", "docxFile", "docxName"
    `;
    return rows[0] ?? null;
  }
  return sqlite().prepare("DELETE FROM studies WHERE id = ? RETURNING audio, cover, pdfFile, pdfName, docxFile, docxName").get(id) as Files | undefined;
}

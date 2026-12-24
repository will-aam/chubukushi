import { randomUUID } from "node:crypto";
import { prisma, studyTable } from "./prisma";
import { sqlite } from "./sqlite";
import { audioBlobPath } from "./audio-formats";
import { InputError, notesRequired } from "./study-input";
import type { Study, StudyFields, StudyRow } from "./types";

const localSelection = `
  SELECT studies.*, study_documents.study_id IS NOT NULL AS hasDocument
  FROM studies LEFT JOIN study_documents ON study_documents.study_id = studies.id
`;

type LocalStudy = StudyRow & { hasDocument: number };
type RemoteStudy = Omit<StudyRow, "date"> & { date: Date; document: { studyId: string } | null };
const documentId = { select: { studyId: true } } as const;
const publishedAudio = new Map([
  ["81714d8a-52e9-4d59-9195-8cccdd662b01.m4a", "/media/brizola-os-cieps-e-a-crise-no-rio.m4a"],
]);

function present(row: LocalStudy | RemoteStudy): Study {
  const { id, title, category, subcategory, tags, summary, notes, audio, cover, date } = row;
  const hasDocument = "document" in row ? row.document : row.hasDocument;
  return {
    id, title, category, subcategory, tags: tags ? tags.split("\n") : [], summary, notes, cover,
    date: typeof date === "string" ? date : date.toISOString(),
    audio: audio ? publishedAudio.get(audio) ?? (audioBlobPath(audio) ? audio : "/audio/" + encodeURIComponent(audio)) : null,
    document: hasDocument ? "/documentos/" + encodeURIComponent(id) : null,
  };
}

export async function listStudies() {
  const rows = process.env.DATABASE_URL
    ? await prisma().study.findMany({ orderBy: { date: "desc" }, include: { document: documentId } })
    : sqlite().prepare(localSelection + " ORDER BY date DESC").all() as LocalStudy[];
  return rows.map(present);
}

export async function getDocument(id: string) {
  if (process.env.DATABASE_URL) return prisma().studyDocument.findUnique({ where: { studyId: id } });
  return sqlite().prepare("SELECT html FROM study_documents WHERE study_id = ?").get(id) as { html: string } | undefined;
}

export async function createStudy(fields: StudyFields, audio: string | null, html?: string, cover: string | null = null) {
  const id = randomUUID();
  if (process.env.DATABASE_URL) {
    return present(await prisma().study.create({
      data: { id, ...fields, audio, cover, document: html ? { create: { html } } : undefined },
      include: { document: documentId },
    }));
  }
  const date = new Date().toISOString();
  const subcategory = fields.subcategory ?? "";
  const tags = fields.tags ?? "";
  const db = sqlite();
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare("INSERT INTO studies (id, title, category, subcategory, tags, summary, notes, audio, date, cover) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(id, fields.title, fields.category, subcategory, tags, fields.summary, fields.notes, audio, date, cover);
    if (html) db.prepare("INSERT INTO study_documents (study_id, html) VALUES (?, ?)").run(id, html);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  return present({ id, ...fields, subcategory, tags, audio, cover, date, hasDocument: html ? 1 : 0 });
}

export async function updateStudy(id: string, fields: StudyFields, audio: string | null | undefined, html?: string, cover?: string | null) {
  if (process.env.DATABASE_URL) {
    return prisma().$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<Pick<StudyRow, "audio" | "cover">>>`SELECT "audio", "cover" FROM ${studyTable()} WHERE "id" = ${id} FOR UPDATE`;
      if (!rows.length) return null;
      const existing = rows[0];
      if (!fields.notes && !html && !await tx.studyDocument.findUnique({ where: { studyId: id }, select: { studyId: true } })) {
        throw new InputError(notesRequired);
      }
      const updated = await tx.study.update({
        where: { id },
        data: { ...fields, audio, cover, document: html ? { upsert: { create: { html }, update: { html } } } : undefined },
        include: { document: documentId },
      });
      return {
        study: present(updated), obsoleteAudio: existing.audio === updated.audio ? null : existing.audio,
        obsoleteCover: existing.cover === updated.cover ? null : existing.cover,
      };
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
    if (!fields.notes && !html && !existing.hasDocument) throw new InputError(notesRequired);
    const nextAudio = audio === undefined ? existing.audio : audio;
    const nextCover = cover === undefined ? existing.cover : cover;
    const subcategory = fields.subcategory ?? existing.subcategory;
    const tags = fields.tags ?? existing.tags;
    db.prepare("UPDATE studies SET title = ?, category = ?, subcategory = ?, tags = ?, summary = ?, notes = ?, audio = ?, cover = ? WHERE id = ?")
      .run(fields.title, fields.category, subcategory, tags, fields.summary, fields.notes, nextAudio, nextCover, id);
    if (html) db.prepare(`
      INSERT INTO study_documents (study_id, html) VALUES (?, ?)
      ON CONFLICT(study_id) DO UPDATE SET html = excluded.html
    `).run(id, html);
    db.exec("COMMIT");
    return {
      study: present({ ...existing, ...fields, subcategory, tags, audio: nextAudio, cover: nextCover, hasDocument: html ? 1 : existing.hasDocument }),
      obsoleteAudio: existing.audio === nextAudio ? null : existing.audio,
      obsoleteCover: existing.cover === nextCover ? null : existing.cover,
    };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export async function deleteStudy(id: string) {
  if (process.env.DATABASE_URL) {
    const rows = await prisma().$queryRaw<Array<Pick<StudyRow, "audio" | "cover">>>`DELETE FROM ${studyTable()} WHERE "id" = ${id} RETURNING "audio", "cover"`;
    return rows[0] ?? null;
  }
  return sqlite().prepare("DELETE FROM studies WHERE id = ? RETURNING audio, cover").get(id) as Pick<StudyRow, "audio" | "cover"> | undefined;
}

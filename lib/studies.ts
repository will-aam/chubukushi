import { randomUUID } from "node:crypto";
import { prisma, studyTable } from "./prisma";
import { sqlite } from "./sqlite";
import { audioBlobPath } from "./audio-formats";
import type { Study, StudyFields, StudyRow } from "./types";
import examples from "../examples.json";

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
  const { id, title, category, summary, notes, audio, date } = row;
  const hasDocument = "document" in row ? row.document : row.hasDocument;
  return {
    id, title, category, summary, notes,
    date: typeof date === "string" ? date : date.toISOString(),
    audio: audio ? publishedAudio.get(audio) ?? (audioBlobPath(audio) ? audio : "/audio/" + encodeURIComponent(audio)) : null,
    document: hasDocument ? "/documentos/" + encodeURIComponent(id) : null,
  };
}

export async function listStudies() {
  const rows = process.env.DATABASE_URL
    ? await prisma().study.findMany({ orderBy: { date: "desc" }, include: { document: documentId } })
    : sqlite().prepare(localSelection + " ORDER BY date DESC").all() as LocalStudy[];
  return [...rows.map(present), ...examples];
}

export async function getDocument(id: string) {
  if (process.env.DATABASE_URL) return prisma().studyDocument.findUnique({ where: { studyId: id } });
  return sqlite().prepare("SELECT html FROM study_documents WHERE study_id = ?").get(id) as { html: string } | undefined;
}

export async function createStudy(fields: StudyFields, audio: string | null) {
  const id = randomUUID();
  if (process.env.DATABASE_URL) {
    return present(await prisma().study.create({ data: { id, ...fields, audio }, include: { document: documentId } }));
  }
  const date = new Date().toISOString();
  sqlite().prepare("INSERT INTO studies (id, title, category, summary, notes, audio, date) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(id, fields.title, fields.category, fields.summary, fields.notes, audio, date);
  return present({ id, ...fields, audio, date, hasDocument: 0 });
}

export async function updateStudy(id: string, fields: StudyFields, audio: string | null | undefined) {
  if (process.env.DATABASE_URL) {
    return prisma().$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ audio: string | null }>>`SELECT "audio" FROM ${studyTable()} WHERE "id" = ${id} FOR UPDATE`;
      if (!rows.length) return null;
      const existing = rows[0];
      const updated = await tx.study.update({
        where: { id }, data: audio === undefined ? fields : { ...fields, audio }, include: { document: documentId },
      });
      return { study: present(updated), obsoleteAudio: existing.audio === updated.audio ? null : existing.audio };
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
    const nextAudio = audio === undefined ? existing.audio : audio;
    db.prepare("UPDATE studies SET title = ?, category = ?, summary = ?, notes = ?, audio = ? WHERE id = ?")
      .run(fields.title, fields.category, fields.summary, fields.notes, nextAudio, id);
    db.exec("COMMIT");
    return { study: present({ ...existing, ...fields, audio: nextAudio }), obsoleteAudio: existing.audio === nextAudio ? null : existing.audio };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export async function deleteStudy(id: string) {
  if (process.env.DATABASE_URL) {
    const rows = await prisma().$queryRaw<Array<{ audio: string | null }>>`DELETE FROM ${studyTable()} WHERE "id" = ${id} RETURNING "audio"`;
    return rows[0] ?? null;
  }
  return sqlite().prepare("DELETE FROM studies WHERE id = ? RETURNING audio").get(id) as { audio: string | null } | undefined;
}

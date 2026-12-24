import { randomUUID } from "node:crypto";
import { Prisma } from "../generated/prisma/client";
import { prisma, table } from "./prisma";
import { sqlite } from "./sqlite";
import { InputError } from "./study-input";
import type { EpisodePlacement, StudyCollection } from "./types";

type CollectionRow = Omit<StudyCollection, "studyIds">;
type CollectionFields = Omit<StudyCollection, "id">;

function placeEpisode(series: CollectionRow, studyIds: string[], studyId: string, number: number | null): StudyCollection {
  const next = studyIds.length + 1;
  if (next > 100) throw new InputError("A série atingiu o limite de 100 episódios.");
  if (number !== null && number > next) throw new InputError(`Escolha um número de episódio entre 1 e ${next}, ou use a próxima posição.`);
  studyIds.splice((number ?? next) - 1, 0, studyId);
  return { ...series, studyIds };
}

const seriesUnavailable = "A série escolhida não está mais disponível. Selecione outra série ou escolha ‘Sem série’.";

export async function addPublishedEpisode(tx: Prisma.TransactionClient, studyId: string, placement: EpisodePlacement) {
  const [series] = await tx.$queryRaw<CollectionRow[]>`
    SELECT "id", "title", "description", "kind" FROM ${table("CuratedCollection")}
    WHERE "id" = ${placement.seriesId} AND "kind" = 'series' FOR UPDATE
  `;
  if (!series) throw new InputError(seriesUnavailable);
  const entries = await tx.collectionEntry.findMany({ where: { collectionId: series.id }, orderBy: { position: "asc" }, select: { studyId: true } });
  const updated = placeEpisode(series, entries.map((entry) => entry.studyId), studyId, placement.number);
  await tx.collectionEntry.deleteMany({ where: { collectionId: series.id } });
  await tx.collectionEntry.createMany({ data: updated.studyIds.map((id, position) => ({ collectionId: series.id, studyId: id, position })) });
  return updated;
}

export function addLocalPublishedEpisode(db: ReturnType<typeof sqlite>, studyId: string, placement: EpisodePlacement) {
  const series = db.prepare("SELECT id, title, description, kind FROM curated_collections WHERE id = ? AND kind = 'series'")
    .get(placement.seriesId) as CollectionRow | undefined;
  if (!series) throw new InputError(seriesUnavailable);
  const entries = db.prepare("SELECT study_id FROM collection_entries WHERE collection_id = ? ORDER BY position")
    .all(series.id) as { study_id: string }[];
  const updated = placeEpisode(series, entries.map((entry) => entry.study_id), studyId, placement.number);
  db.prepare("DELETE FROM collection_entries WHERE collection_id = ?").run(series.id);
  const insert = db.prepare("INSERT INTO collection_entries (collection_id, study_id, position) VALUES (?, ?, ?)");
  updated.studyIds.forEach((id, position) => insert.run(series.id, id, position));
  return updated;
}

export async function listCollections(): Promise<StudyCollection[]> {
  if (process.env.DATABASE_URL) {
    const rows = await prisma().curatedCollection.findMany({
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      include: { entries: { orderBy: { position: "asc" }, select: { studyId: true } } },
    });
    return rows.map(({ id, title, description, kind, entries }) => ({
      id, title, description, kind, studyIds: entries.map((entry) => entry.studyId),
    }));
  }

  const db = sqlite();
  const rows = db.prepare("SELECT id, title, description, kind FROM curated_collections ORDER BY created_at DESC, id").all() as CollectionRow[];
  const entries = db.prepare("SELECT collection_id, study_id FROM collection_entries ORDER BY collection_id, position").all() as
    { collection_id: string; study_id: string }[];
  const studyIds = new Map<string, string[]>();
  for (const { collection_id, study_id } of entries) {
    const list = studyIds.get(collection_id);
    if (list) list.push(study_id);
    else studyIds.set(collection_id, [study_id]);
  }
  return rows.map((row) => ({ ...row, studyIds: studyIds.get(row.id) ?? [] }));
}

export async function saveCollection(fields: CollectionFields, existingId?: string) {
  const id = existingId ?? randomUUID();
  const { studyIds, ...metadata } = fields;
  const entries = studyIds.map((studyId, position) => ({ studyId, position, collectionId: id }));

  if (process.env.DATABASE_URL) {
    try {
      await prisma().$transaction(async (tx) => {
        const available = await tx.study.count({ where: { published: true, id: { in: studyIds } } });
        if (available !== studyIds.length) throw new InputError("Inclua apenas estudos publicados.");
        if (existingId) {
          await tx.curatedCollection.update({ where: { id }, data: metadata });
          await tx.collectionEntry.deleteMany({ where: { collectionId: id } });
        } else {
          await tx.curatedCollection.create({ data: { id, ...metadata } });
        }
        if (entries.length) await tx.collectionEntry.createMany({ data: entries });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") return null;
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
        throw new InputError("Um dos estudos selecionados já não está disponível.");
      }
      throw error;
    }
  } else {
    const db = sqlite();
    db.exec("BEGIN IMMEDIATE");
    try {
      if (existingId) {
        const update = db.prepare("UPDATE curated_collections SET title = ?, description = ?, kind = ? WHERE id = ?")
          .run(metadata.title, metadata.description, metadata.kind, id);
        if (!update.changes) {
          db.exec("ROLLBACK");
          return null;
        }
        db.prepare("DELETE FROM collection_entries WHERE collection_id = ?").run(id);
      } else {
        db.prepare("INSERT INTO curated_collections (id, title, description, kind, created_at) VALUES (?, ?, ?, ?, ?)")
          .run(id, metadata.title, metadata.description, metadata.kind, new Date().toISOString());
      }
      const hasStudy = db.prepare("SELECT 1 FROM studies WHERE id = ? AND published = 1");
      const insert = db.prepare("INSERT INTO collection_entries (collection_id, study_id, position) VALUES (?, ?, ?)");
      for (const { studyId, position } of entries) {
        if (!hasStudy.get(studyId)) throw new InputError("Um dos estudos selecionados já não está disponível.");
        insert.run(id, studyId, position);
      }
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }

  return { id, ...fields };
}

export async function deleteCollection(id: string) {
  if (process.env.DATABASE_URL) {
    const result = await prisma().curatedCollection.deleteMany({ where: { id } });
    return result.count > 0;
  }
  return sqlite().prepare("DELETE FROM curated_collections WHERE id = ?").run(id).changes > 0;
}

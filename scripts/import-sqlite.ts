import { config } from "dotenv";
import { DatabaseSync } from "node:sqlite";
import { prisma } from "../lib/prisma";
import { sqliteFile } from "../lib/sqlite";
import type { StudyCollection, StudyRow, TaxonomyEntry } from "../lib/types";

config({ path: [".env.local", ".env"], quiet: true });

async function migrate() {
  if (!process.env.DATABASE_URL) {
    throw new Error("Configure DATABASE_URL no .env antes de importar para o Neon.");
  }
  const local = new DatabaseSync(sqliteFile, { readOnly: true });
  const remote = prisma();
  try {
    type OptionalStudyFields = "cover" | "subcategory" | "tags" | "pdfFile" | "pdfName" | "docxFile" | "docxName"
      | "draftSeriesId" | "draftEpisodeNumber";
    const studies = local.prepare("SELECT * FROM studies").all() as
      (Omit<StudyRow, OptionalStudyFields | "published"> & Partial<Pick<StudyRow, OptionalStudyFields>> & { published?: number })[];
    const tableExists = local.prepare("SELECT name FROM sqlite_master WHERE name = ?");
    const hasDocuments = tableExists.get("study_documents");
    const documents = hasDocuments
      ? local.prepare("SELECT study_id AS studyId, html FROM study_documents").all() as { studyId: string; html: string }[]
      : [];
    const collections = tableExists.get("curated_collections")
      ? local.prepare("SELECT id, title, description, kind, created_at AS createdAt FROM curated_collections").all() as
        (Omit<StudyCollection, "studyIds"> & { createdAt: string })[]
      : [];
    const entries = tableExists.get("collection_entries")
      ? local.prepare("SELECT collection_id AS collectionId, study_id AS studyId, position FROM collection_entries").all() as
        { collectionId: string; studyId: string; position: number }[]
      : [];
    const taxonomy = tableExists.get("taxonomy_entries")
      ? local.prepare("SELECT category, subcategory FROM taxonomy_entries").all() as TaxonomyEntry[]
      : [];
    await remote.$transaction(async (tx) => {
      if (studies.length) {
        await tx.study.createMany({
          data: studies.map((study) => ({
            ...study, cover: study.cover === undefined && study.id === "leonel-brizola" ? "audio" : study.cover,
            published: study.published === undefined || Boolean(study.published),
            date: new Date(study.date),
          })),
          skipDuplicates: true,
        });
      }
      if (documents.length) await tx.studyDocument.createMany({ data: documents, skipDuplicates: true });
      if (taxonomy.length) await tx.taxonomyEntry.createMany({ data: taxonomy, skipDuplicates: true });
      if (collections.length) {
        const created = await tx.curatedCollection.createManyAndReturn({
          data: collections.map((collection) => ({ ...collection, createdAt: new Date(collection.createdAt) })),
          skipDuplicates: true,
          select: { id: true },
        });
        const createdIds = new Set(created.map(({ id }) => id));
        const newEntries = entries.filter((entry) => createdIds.has(entry.collectionId));
        if (newEntries.length) await tx.collectionEntry.createMany({ data: newEntries });
      }
    });
    console.log('Importação concluída. Estudos:', studies.length, '| documentos:', documents.length, '| coleções:', collections.length);
  } finally {
    local.close();
    await remote.$disconnect();
  }
}

migrate().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});

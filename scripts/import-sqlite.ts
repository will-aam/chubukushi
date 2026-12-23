import { config } from "dotenv";
import { DatabaseSync } from "node:sqlite";
import { prisma } from "../lib/prisma";
import { sqliteFile } from "../lib/sqlite";
import type { StudyRow } from "../lib/types";

config({ path: [".env.local", ".env"], quiet: true });

async function migrate() {
  if (!process.env.DATABASE_URL) {
    throw new Error("Configure DATABASE_URL no .env antes de importar para o Neon.");
  }
  const local = new DatabaseSync(sqliteFile, { readOnly: true });
  const remote = prisma();
  try {
    const studies = local.prepare("SELECT * FROM studies").all() as (Omit<StudyRow, "cover"> & { cover?: string | null })[];
    const hasDocuments = local.prepare("SELECT name FROM sqlite_master WHERE name = 'study_documents'").get();
    const documents = hasDocuments
      ? local.prepare("SELECT study_id AS studyId, html FROM study_documents").all() as { studyId: string; html: string }[]
      : [];
    await remote.$transaction(async (tx) => {
      if (studies.length) {
        await tx.study.createMany({
          data: studies.map((study) => ({
            ...study, cover: study.cover === undefined && study.id === "leonel-brizola" ? "audio" : study.cover,
            date: new Date(study.date),
          })),
          skipDuplicates: true,
        });
      }
      if (documents.length) await tx.studyDocument.createMany({ data: documents, skipDuplicates: true });
    });
    console.log('Importação concluída. Registros locais lidos:', studies.length, '| documentos:', documents.length);
  } finally {
    local.close();
    await remote.$disconnect();
  }
}

migrate().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});

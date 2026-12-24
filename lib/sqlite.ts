import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

export const dataFolder = process.env.STUDY_DATA_DIR || path.join(process.cwd(), "data");
export const sqliteFile = path.join(dataFolder, "studies.sqlite");

const cache = globalThis as typeof globalThis & { faixaSqlite?: DatabaseSync };

export function sqlite() {
  if (cache.faixaSqlite) return cache.faixaSqlite;
  mkdirSync(dataFolder, { recursive: true });
  const db = new DatabaseSync(sqliteFile, { enableForeignKeyConstraints: true });
  db.exec(`
    CREATE TABLE IF NOT EXISTS studies (
      id TEXT PRIMARY KEY, title TEXT NOT NULL, category TEXT NOT NULL,
      summary TEXT NOT NULL, notes TEXT NOT NULL, audio TEXT, date TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS study_documents (
      study_id TEXT PRIMARY KEY REFERENCES studies(id) ON DELETE CASCADE,
      html TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS curated_collections (
      id TEXT PRIMARY KEY, title TEXT NOT NULL, description TEXT NOT NULL,
      kind TEXT NOT NULL CHECK(kind IN ('series', 'playlist')), created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS collection_entries (
      collection_id TEXT NOT NULL REFERENCES curated_collections(id) ON DELETE CASCADE,
      study_id TEXT NOT NULL REFERENCES studies(id) ON DELETE CASCADE, position INTEGER NOT NULL,
      PRIMARY KEY (collection_id, study_id), UNIQUE (collection_id, position)
    );
    CREATE INDEX IF NOT EXISTS collection_entries_study_id ON collection_entries(study_id);
    CREATE TABLE IF NOT EXISTS taxonomy_entries (
      category TEXT NOT NULL, subcategory TEXT NOT NULL DEFAULT '', PRIMARY KEY(category, subcategory)
    );
  `);
  db.exec("BEGIN IMMEDIATE");
  try {
    if (!db.prepare("SELECT name FROM pragma_table_info('studies') WHERE name = 'cover'").get()) {
      db.exec("ALTER TABLE studies ADD COLUMN cover TEXT");
      db.prepare("UPDATE studies SET cover = ? WHERE id = ?").run("audio", "leonel-brizola");
    }
    const columns = new Set(db.prepare("PRAGMA table_info(studies)").all().map((column) => column.name));
    if (!columns.has("subcategory")) db.exec("ALTER TABLE studies ADD COLUMN subcategory TEXT NOT NULL DEFAULT ''");
    if (!columns.has("tags")) db.exec("ALTER TABLE studies ADD COLUMN tags TEXT NOT NULL DEFAULT ''");
    if (!columns.has("published")) db.exec("ALTER TABLE studies ADD COLUMN published INTEGER NOT NULL DEFAULT 1");
    for (const column of ["pdfFile", "pdfName", "docxFile", "docxName", "draftSeriesId"]) {
      if (!columns.has(column)) db.exec('ALTER TABLE studies ADD COLUMN "' + column + '" TEXT');
    }
    if (!columns.has("draftEpisodeNumber")) db.exec('ALTER TABLE studies ADD COLUMN "draftEpisodeNumber" INTEGER');
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    db.close();
    throw error;
  }
  cache.faixaSqlite = db;
  return db;
}

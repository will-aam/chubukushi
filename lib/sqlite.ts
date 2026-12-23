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
  `);
  db.exec("BEGIN IMMEDIATE");
  try {
    if (!db.prepare("SELECT name FROM pragma_table_info('studies') WHERE name = 'cover'").get()) {
      db.exec("ALTER TABLE studies ADD COLUMN cover TEXT");
      db.prepare("UPDATE studies SET cover = ? WHERE id = ?").run("audio", "leonel-brizola");
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    db.close();
    throw error;
  }
  cache.faixaSqlite = db;
  return db;
}

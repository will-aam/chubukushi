import { prisma } from "./prisma";
import { sqlite } from "./sqlite";
import { InputError } from "./study-input";
import type { TaxonomyEntry } from "./types";

type Action = { action: "add" | "rename" | "delete"; entry: TaxonomyEntry; nextName?: string };

function entriesFrom(stored: TaxonomyEntry[], studies: TaxonomyEntry[]) {
  const entries = new Map<string, TaxonomyEntry>();
  for (const entry of [...stored, ...studies]) {
    if (!entry.category) continue;
    entries.set(JSON.stringify([entry.category, ""]), { category: entry.category, subcategory: "" });
    if (entry.subcategory) entries.set(JSON.stringify([entry.category, entry.subcategory]), entry);
  }
  return [...entries.values()].sort((a, b) => a.category.localeCompare(b.category, "pt-BR") || a.subcategory.localeCompare(b.subcategory, "pt-BR"));
}

const selection = { category: true, subcategory: true } as const;

export async function listTaxonomy() {
  if (process.env.DATABASE_URL) {
    const db = prisma();
    const [stored, studies] = await Promise.all([
      db.taxonomyEntry.findMany({ select: selection }),
      db.study.findMany({ select: selection, distinct: ["category", "subcategory"] }),
    ]);
    return entriesFrom(stored, studies);
  }
  const db = sqlite();
  return entriesFrom(db.prepare("SELECT * FROM taxonomy_entries").all() as TaxonomyEntry[],
    db.prepare("SELECT DISTINCT category, subcategory FROM studies").all() as TaxonomyEntry[]);
}

function mutationPlan({ action, entry, nextName }: Action, stored: TaxonomyEntry[], references: TaxonomyEntry[]) {
  const all = entriesFrom(stored, references);
  const { category, subcategory } = entry;
  const matches = (item: TaxonomyEntry) => item.category === category && (!subcategory || item.subcategory === subcategory);
  const exact = all.find((item) => item.category === category && item.subcategory === subcategory);
  const folded = (value: string) => value.toLocaleLowerCase("pt-BR");
  const next = action === "rename" ? (subcategory ? { category, subcategory: nextName! } : { category: nextName!, subcategory: "" }) : entry;
  const parentExists = all.some((item) => item.category === category);
  if (action !== "add" && !exact) throw new InputError("Categoria ou subcategoria não encontrada.");
  if (action === "add" && subcategory && !parentExists) throw new InputError("Crie a categoria antes de adicionar subcategorias.");
  if (action === "delete" && references.some(matches)) throw new InputError("Mova os estudos para outra categoria ou subcategoria antes de excluir.");
  if (action !== "delete" && all.some((item) => item !== exact &&
    folded(item.category) === folded(next.category) && folded(item.subcategory) === folded(next.subcategory))) {
    throw new InputError("Já existe uma categoria ou subcategoria com esse nome.");
  }
  if (action === "add" && exact) throw new InputError("Já existe uma categoria ou subcategoria com esse nome.");
  return { next, affected: subcategory ? { category, subcategory } : { category }, matches };
}

export async function changeTaxonomy(input: Action) {
  if (process.env.DATABASE_URL) {
    await prisma().$transaction(async (tx) => {
      const [stored, references] = await Promise.all([
        tx.taxonomyEntry.findMany({ select: selection }),
        tx.study.findMany({ select: selection, distinct: ["category", "subcategory"] }),
      ]);
      const { next, affected } = mutationPlan(input, stored, references);
      if (input.action === "add") await tx.taxonomyEntry.create({ data: next });
      if (input.action === "delete") await tx.taxonomyEntry.deleteMany({ where: affected });
      if (input.action === "rename") {
        const changes = input.entry.subcategory ? { subcategory: next.subcategory } : { category: next.category };
        await tx.taxonomyEntry.updateMany({ where: affected, data: changes });
        await tx.study.updateMany({ where: affected, data: changes });
      }
    });
  } else {
    const db = sqlite();
    db.exec("BEGIN IMMEDIATE");
    try {
      const stored = db.prepare("SELECT * FROM taxonomy_entries").all() as TaxonomyEntry[];
      const references = db.prepare("SELECT DISTINCT category, subcategory FROM studies").all() as TaxonomyEntry[];
      const { next } = mutationPlan(input, stored, references);
      const { category, subcategory } = input.entry;
      if (input.action === "add") db.prepare("INSERT INTO taxonomy_entries (category, subcategory) VALUES (?, ?)").run(next.category, next.subcategory);
      if (input.action === "delete") db.prepare("DELETE FROM taxonomy_entries WHERE category = ? AND (? = '' OR subcategory = ?)").run(category, subcategory, subcategory);
      if (input.action === "rename") {
        for (const table of ["taxonomy_entries", "studies"]) {
          if (subcategory) db.prepare(`UPDATE ${table} SET subcategory = ? WHERE category = ? AND subcategory = ?`).run(next.subcategory, category, subcategory);
          else db.prepare(`UPDATE ${table} SET category = ? WHERE category = ?`).run(next.category, category);
        }
      }
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
  return listTaxonomy();
}

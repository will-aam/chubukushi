import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { InputError } from "../lib/study-input";

let tmpDir = "";
let sqliteMod: typeof import("../lib/sqlite");
let studiesMod: typeof import("../lib/studies");
let taxonomyMod: typeof import("../lib/taxonomy");

before(async () => {
  tmpDir = await mkdtemp(path.join(os.tmpdir(), "chubukushi-taxonomy-"));
  process.env.DATABASE_URL = "";
  process.env.STUDY_DATA_DIR = tmpDir;

  sqliteMod = await import("../lib/sqlite");
  studiesMod = await import("../lib/studies");
  taxonomyMod = await import("../lib/taxonomy");
});

after(async () => {
  sqliteMod?.sqlite().close();
  if (tmpDir) await rm(tmpDir, { recursive: true, force: true });
});

const plain = (rows: { category: string; subcategory: string }[]) =>
  rows.map(({ category, subcategory }) => ({ category, subcategory }));

describe("taxonomy management", () => {
  it("adds, validates duplicates/parents, renames across studies, and blocks deleting used categories", async () => {
    await assert.rejects(
      () => taxonomyMod.changeTaxonomy({ action: "add", entry: { category: "História", subcategory: "República" } }),
      InputError,
    );

    const afterAdd = await taxonomyMod.changeTaxonomy({
      action: "add",
      entry: { category: "História", subcategory: "" },
    });
    assert.deepEqual(plain(afterAdd), [{ category: "História", subcategory: "" }]);

    await assert.rejects(
      () => taxonomyMod.changeTaxonomy({ action: "add", entry: { category: "história", subcategory: "" } }),
      InputError,
    );

    await taxonomyMod.changeTaxonomy({
      action: "add",
      entry: { category: "História", subcategory: "República" },
    });

    const study = await studiesMod.createStudy(
      { title: "Brizola", category: "História", subcategory: "República", summary: "", notes: "Resumo" },
      { published: true },
    );

    await assert.rejects(
      () => taxonomyMod.changeTaxonomy({ action: "delete", entry: { category: "História", subcategory: "" } }),
      InputError,
    );

    const afterRename = await taxonomyMod.changeTaxonomy({
      action: "rename",
      entry: { category: "História", subcategory: "" },
      nextName: "História do Brasil",
    });
    assert.deepEqual(plain(afterRename), [
      { category: "História do Brasil", subcategory: "" },
      { category: "História do Brasil", subcategory: "República" },
    ]);

    const updatedStudies = await studiesMod.listStudies(true);
    assert.equal(updatedStudies.find((s) => s.id === study.id)?.category, "História do Brasil");

    // Moving the study away allows deleting the empty taxonomy entry.
    await studiesMod.updateStudy(
      study.id,
      { title: "Brizola", category: "Outros", subcategory: "", summary: "", notes: "Resumo" },
      {},
    );
    await taxonomyMod.changeTaxonomy({
      action: "delete",
      entry: { category: "História do Brasil", subcategory: "" },
    });
    const finalList = await taxonomyMod.listTaxonomy();
    assert.deepEqual(plain(finalList), [{ category: "Outros", subcategory: "" }]);
  });
});

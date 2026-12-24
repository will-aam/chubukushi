import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { InputError } from "../lib/study-input";

let tmpDir = "";
let sqliteMod: typeof import("../lib/sqlite");
let studiesMod: typeof import("../lib/studies");
let collectionsMod: typeof import("../lib/collections");

before(async () => {
  tmpDir = await mkdtemp(path.join(os.tmpdir(), "chubukushi-collections-"));
  process.env.DATABASE_URL = "";
  process.env.STUDY_DATA_DIR = tmpDir;

  sqliteMod = await import("../lib/sqlite");
  studiesMod = await import("../lib/studies");
  collectionsMod = await import("../lib/collections");
});

after(async () => {
  sqliteMod?.sqlite().close();
  if (tmpDir) await rm(tmpDir, { recursive: true, force: true });
});

describe("series and collections ordering", () => {
  it("preserves episode order, rejects drafts, schedules draft positions, and keeps studies on delete", async () => {
    const ep1 = await studiesMod.createStudy(
      { title: "Ep 1", category: "História", summary: "", notes: "Um" },
      { published: true },
    );
    const ep3 = await studiesMod.createStudy(
      { title: "Ep 3", category: "História", summary: "", notes: "Três" },
      { published: true },
    );
    const draft = await studiesMod.createStudy(
      { title: "Ep 2 (rascunho)", category: "História", summary: "", notes: "Dois" },
      { published: false },
    );

    await assert.rejects(
      () =>
        collectionsMod.saveCollection({
          title: "Inválida",
          description: "",
          kind: "series",
          studyIds: [ep1.id, draft.id],
        }),
      InputError,
    );

    const series = await collectionsMod.saveCollection({
      title: "Série Brasil",
      description: "Ordem cronológica",
      kind: "series",
      studyIds: [ep1.id, ep3.id],
    });
    assert.ok(series);
    assert.deepEqual(series.studyIds, [ep1.id, ep3.id]);

    // Schedule draft for episode 2 without publishing yet.
    const scheduled = await studiesMod.updateStudy(
      draft.id,
      { title: "Ep 2", category: "História", summary: "", notes: "Dois" },
      { published: false, episode: { seriesId: series.id, number: 2 } },
    );
    assert.ok(scheduled);
    assert.deepEqual(scheduled.study.draftEpisode, { seriesId: series.id, number: 2 });
    assert.deepEqual(
      (await collectionsMod.listCollections()).find((c) => c.id === series.id)?.studyIds,
      [ep1.id, ep3.id],
    );

    // Publish draft into episode 2 -> shifts ep3 to position 3 and clears draftEpisode.
    const publishedEp2 = await studiesMod.updateStudy(
      draft.id,
      { title: "Ep 2", category: "História", summary: "", notes: "Dois" },
      { published: true },
    );
    assert.ok(publishedEp2);
    assert.equal(publishedEp2.study.draftEpisode, undefined);
    assert.deepEqual(publishedEp2.study.updatedSeries?.studyIds, [ep1.id, draft.id, ep3.id]);

    // Publishing with number: null appends at the end.
    const ep4 = await studiesMod.createStudy(
      { title: "Ep 4", category: "História", summary: "", notes: "Quatro" },
      { published: true, episode: { seriesId: series.id, number: null } },
    );
    assert.deepEqual(ep4.updatedSeries?.studyIds, [ep1.id, draft.id, ep3.id, ep4.id]);

    // Rejects out-of-range position and nonexistent series.
    await assert.rejects(
      () =>
        studiesMod.createStudy(
          { title: "Ep 99", category: "História", summary: "", notes: "Inválido" },
          { published: true, episode: { seriesId: series.id, number: 99 } },
        ),
      InputError,
    );
    await assert.rejects(
      () =>
        studiesMod.createStudy(
          { title: "Sem Série", category: "História", summary: "", notes: "Inválido" },
          { published: true, episode: { seriesId: "00000000-0000-4000-8000-000000000999", number: 1 } },
        ),
      InputError,
    );

    // Deleting a collection leaves studies intact.
    assert.equal(await collectionsMod.deleteCollection(series.id), true);
    assert.equal(await collectionsMod.deleteCollection(series.id), false);
    assert.equal((await studiesMod.listStudies(true)).length, 4);
  });
});

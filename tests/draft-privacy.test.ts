import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { InputError } from "../lib/study-input";

const DRAFT_AUDIO = "11111111-1111-4111-8111-111111111101.m4a";
const DRAFT_COVER = "11111111-1111-4111-8111-111111111102.png";
const DRAFT_PDF = "11111111-1111-4111-8111-111111111103.pdf";
const DRAFT_DOCX = "11111111-1111-4111-8111-111111111104.docx";

const PUB_AUDIO = "22222222-2222-4222-8222-222222222201.m4a";
const PUB_COVER = "22222222-2222-4222-8222-222222222202.png";
const PUB_PDF = "22222222-2222-4222-8222-222222222203.pdf";
const PUB_DOCX = "22222222-2222-4222-8222-222222222204.docx";

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PDF_BYTES = new Uint8Array(Buffer.from("%PDF-1.7\n"));
const AUDIO_BYTES = new Uint8Array(32);

let tmpDir = "";
let draftId = "";
let pubId = "";

let sqliteMod: typeof import("../lib/sqlite");
let studiesMod: typeof import("../lib/studies");
let docRoute: typeof import("../app/documentos/[id]/route");
let assetRoute: typeof import("../app/arquivos/[id]/[kind]/route");
let audioRoute: typeof import("../app/audio/[file]/route");
let coverRoute: typeof import("../app/capas/[file]/route");

before(async () => {
  tmpDir = await mkdtemp(path.join(os.tmpdir(), "chubukushi-privacy-"));
  process.env.DATABASE_URL = "";
  process.env.STUDY_ADMIN_KEY = "";
  process.env.STUDY_DATA_DIR = tmpDir;

  await Promise.all([
    mkdir(path.join(tmpDir, "audio"), { recursive: true }),
    mkdir(path.join(tmpDir, "covers"), { recursive: true }),
    mkdir(path.join(tmpDir, "documents"), { recursive: true }),
  ]);

  await Promise.all([
    writeFile(path.join(tmpDir, "audio", DRAFT_AUDIO), AUDIO_BYTES),
    writeFile(path.join(tmpDir, "covers", DRAFT_COVER), PNG_BYTES),
    writeFile(path.join(tmpDir, "documents", DRAFT_PDF), PDF_BYTES),
    writeFile(path.join(tmpDir, "audio", PUB_AUDIO), AUDIO_BYTES),
    writeFile(path.join(tmpDir, "covers", PUB_COVER), PNG_BYTES),
    writeFile(path.join(tmpDir, "documents", PUB_PDF), PDF_BYTES),
  ]);

  sqliteMod = await import("../lib/sqlite");
  studiesMod = await import("../lib/studies");
  docRoute = await import("../app/documentos/[id]/route");
  assetRoute = await import("../app/arquivos/[id]/[kind]/route");
  audioRoute = await import("../app/audio/[file]/route");
  coverRoute = await import("../app/capas/[file]/route");

  const draft = await studiesMod.createStudy(
    { title: "Rascunho Secreto", category: "História", summary: "", notes: "Notas privadas" },
    {
      published: false,
      html: "<!doctype html><html><body>Rascunho</body></html>",
      audio: DRAFT_AUDIO,
      cover: DRAFT_COVER,
      pdfFile: DRAFT_PDF,
      pdfName: "rascunho.pdf",
      docxFile: DRAFT_DOCX,
      docxName: "rascunho.docx",
    },
  );
  draftId = draft.id;

  const pub = await studiesMod.createStudy(
    { title: "Estudo Público", category: "História", summary: "", notes: "Notas públicas" },
    {
      published: true,
      html: '<!doctype html><html><head><script src="https://cdn.example.com/scrollama.min.js"></script></head><body>Público<script>window.__inlineOk = true;</script></body></html>',
      audio: PUB_AUDIO,
      cover: PUB_COVER,
      pdfFile: PUB_PDF,
      pdfName: "publico.pdf",
      docxFile: PUB_DOCX,
      docxName: "publico.docx",
    },
  );
  pubId = pub.id;
});

after(async () => {
  sqliteMod?.sqlite().close();
  if (tmpDir) await rm(tmpDir, { recursive: true, force: true });
});

describe("draft privacy (data layer)", () => {
  it("hides drafts from unauthenticated reads and exposes them to admins", async () => {
    const publicList = await studiesMod.listStudies(false);
    const adminList = await studiesMod.listStudies(true);
    assert.deepEqual(publicList.map((s) => s.id), [pubId]);
    assert.equal(adminList.length, 2);

    assert.equal(await studiesMod.getDocument(draftId, false), undefined);
    assert.match((await studiesMod.getDocument(draftId, true))?.html ?? "", /Rascunho/);

    assert.equal(await studiesMod.getStudyFiles(draftId, false), undefined);
    const adminDraftFiles = await studiesMod.getStudyFiles(draftId, true);
    assert.equal(adminDraftFiles?.published, false);
    assert.equal(adminDraftFiles?.pdfFile, DRAFT_PDF);

    assert.equal(await studiesMod.canReadLocalFile("audio", DRAFT_AUDIO), false);
    assert.equal(await studiesMod.canReadLocalFile("cover", DRAFT_COVER), false);
    assert.equal(await studiesMod.canReadLocalFile("audio", PUB_AUDIO), true);
    assert.equal(await studiesMod.canReadLocalFile("cover", PUB_COVER), true);
  });
});

describe("draft privacy (route handlers)", () => {
  it("blocks /documentos/[id] for drafts and sets sandbox + no-store for published", async () => {
    const draftResp = await docRoute.GET(
      new Request(`http://localhost/documentos/${draftId}`),
      { params: Promise.resolve({ id: draftId }) },
    );
    assert.equal(draftResp.status, 404);

    const pubResp = await docRoute.GET(
      new Request(`http://localhost/documentos/${pubId}`),
      { params: Promise.resolve({ id: pubId }) },
    );
    assert.equal(pubResp.status, 200);
    assert.equal(pubResp.headers.get("Cache-Control"), "private, no-store");
    assert.match(pubResp.headers.get("Content-Security-Policy") ?? "", /^sandbox allow-scripts;/);
    const pubHtml = await pubResp.text();
    assert.match(pubHtml, /--surface-elevated:/);
    assert.match(pubHtml, /--tertiary-container:/);
    assert.doesNotMatch(pubHtml, /cdn\.example\.com\/scrollama/);
    assert.match(pubHtml, /window\.__inlineOk = true;/);
  });

  it("blocks /arquivos/[id]/[kind] for drafts and serves published PDF inline", async () => {
    for (const kind of ["pdf", "docx", "audio", "cover"]) {
      const resp = await assetRoute.GET(
        new Request(`http://localhost/arquivos/${draftId}/${kind}`),
        { params: Promise.resolve({ id: draftId, kind }) },
      );
      assert.equal(resp.status, 404);
      assert.equal(resp.headers.get("Cache-Control"), "private, no-store");
    }

    const invalidKind = await assetRoute.GET(
      new Request(`http://localhost/arquivos/${pubId}/zip`),
      { params: Promise.resolve({ id: pubId, kind: "zip" }) },
    );
    assert.equal(invalidKind.status, 404);

    const pubPdf = await assetRoute.GET(
      new Request(`http://localhost/arquivos/${pubId}/pdf`),
      { params: Promise.resolve({ id: pubId, kind: "pdf" }) },
    );
    assert.equal(pubPdf.status, 200);
    assert.equal(pubPdf.headers.get("Content-Type"), "application/pdf");
    assert.equal(pubPdf.headers.get("Content-Disposition"), "inline");
    assert.equal(pubPdf.headers.get("Cache-Control"), "private, no-store");
  });

  it("blocks /audio/[file] and /capas/[file] for drafts and serves published files", async () => {
    const draftAudioResp = await audioRoute.GET(
      new Request(`http://localhost/audio/${DRAFT_AUDIO}`),
      { params: Promise.resolve({ file: DRAFT_AUDIO }) },
    );
    assert.equal(draftAudioResp.status, 404);

    const pubAudioResp = await audioRoute.GET(
      new Request(`http://localhost/audio/${PUB_AUDIO}`),
      { params: Promise.resolve({ file: PUB_AUDIO }) },
    );
    assert.equal(pubAudioResp.status, 200);
    assert.equal(pubAudioResp.headers.get("Cache-Control"), "private, no-store");

    const draftCoverResp = await coverRoute.GET(
      new Request(`http://localhost/capas/${DRAFT_COVER}`),
      { params: Promise.resolve({ file: DRAFT_COVER }) },
    );
    assert.equal(draftCoverResp.status, 404);

    const pubCoverResp = await coverRoute.GET(
      new Request(`http://localhost/capas/${PUB_COVER}`),
      { params: Promise.resolve({ file: PUB_COVER }) },
    );
    assert.equal(pubCoverResp.status, 200);
    assert.equal(pubCoverResp.headers.get("Cache-Control"), "public, max-age=31536000, immutable");
  });
});

describe("attachment removal", () => {
  it("prevents removing all content from a published study and returns obsolete files on valid removal", async () => {
    const target = await studiesMod.createStudy(
      { title: "Com Anexos", category: "Testes", summary: "", notes: "Mantido" },
      {
        published: true,
        html: "<!doctype html><html><body>Doc</body></html>",
        pdfFile: "33333333-3333-4333-8333-333333333301.pdf",
        pdfName: "a.pdf",
        docxFile: "33333333-3333-4333-8333-333333333302.docx",
        docxName: "b.docx",
      },
    );

    await assert.rejects(
      () =>
        studiesMod.updateStudy(
          target.id,
          { title: "Com Anexos", category: "Testes", summary: "", notes: "" },
          { html: null, pdfFile: null, pdfName: null, docxFile: null, docxName: null },
        ),
      InputError,
    );

    const updated = await studiesMod.updateStudy(
      target.id,
      { title: "Com Anexos", category: "Testes", summary: "", notes: "Mantido" },
      { html: null, pdfFile: null, pdfName: null, docxFile: null, docxName: null },
    );
    assert.ok(updated);
    assert.equal(updated.study.document, null);
    assert.deepEqual(updated.study.attachments, {});
    assert.equal(await studiesMod.getDocument(target.id, true), undefined);
    assert.equal(updated.obsolete.pdfFile, "33333333-3333-4333-8333-333333333301.pdf");
    assert.equal(updated.obsolete.docxFile, "33333333-3333-4333-8333-333333333302.docx");
  });
});

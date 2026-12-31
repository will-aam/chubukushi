import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import {
  applyTextBlockEdits,
  extractEditableBlocks,
  instrumentInlineEditing,
  replaceInEditableBlocks,
} from "../lib/document-editor";
import { InputError, validateStudyDocumentHtml } from "../lib/study-input";

const SAMPLE_HTML = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <title>Estudo Teste</title>
  <style>
    .hero { color: #ff585d; }
    p::before { content: "Reino"; }
  </style>
</head>
<body>
  <header>
    <h1>Céu &amp; Terra: O Reino</h1>
    <p class="lede">Texto inicial do parágrafo principal.</p>
    <blockquote>Uma citação marcante para o leitor.</blockquote>
    <a href="/#biblioteca">Voltar ao início</a>
    <button type="button">Abrir painel</button>
  </header>
  <table>
    <tr><td>Primeira célula da tabela</td></tr>
  </table>
  <svg viewBox="0 0 100 100"><text>IGNORAR SVG</text></svg>
  <script>
    const STEPS = [
      {
        nav: \`01 · Éden\`,
        title: \`Jardim do Éden: Céu e Terra\`,
        body: "Deus habitava com a humanidade no início.",
      }
    ];
    document.getElementById('hero').setAttribute('aria-label', 'Não editar seletor');
  </script>
</body>
</html>`;

describe("document-editor helpers", () => {
  it("extracts readable HTML and script blocks while skipping style, svg, and DOM selectors", () => {
    const blocks = extractEditableBlocks(SAMPLE_HTML);
    const texts = blocks.map((b) => b.text);

    assert.ok(texts.includes("Céu & Terra: O Reino"));
    assert.ok(texts.includes("Texto inicial do parágrafo principal."));
    assert.ok(texts.includes("Uma citação marcante para o leitor."));
    assert.ok(texts.includes("Primeira célula da tabela"));
    assert.ok(texts.includes("Jardim do Éden: Céu e Terra"));
    assert.ok(texts.includes("Deus habitava com a humanidade no início."));

    assert.ok(!texts.some((t) => t.includes("IGNORAR SVG")));
    assert.ok(!texts.some((t) => t.includes("#ff585d")));
    assert.ok(!texts.some((t) => t.includes("Não editar seletor")));
    assert.ok(!texts.some((t) => t === "hero"));

    const buttonBlock = blocks.find((b) => b.text === "Abrir painel");
    assert.equal(buttonBlock?.inlineEditable, false);
  });

  it("applies edits safely to both HTML and JS string literals", () => {
    const blocks = extractEditableBlocks(SAMPLE_HTML);
    const paragraph = blocks.find((b) => b.text === "Texto inicial do parágrafo principal.");
    const scriptTitle = blocks.find((b) => b.text === "Jardim do Éden: Céu e Terra");
    assert.ok(paragraph && scriptTitle);

    const updated = applyTextBlockEdits(SAMPLE_HTML, {
      [paragraph.id]: "Novo <texto> & revisão",
      [scriptTitle.id]: "Novo `título` com ${segurança}",
    });

    assert.match(updated, /Novo &lt;texto&gt; &amp; revisão/);
    assert.match(updated, /title: `Novo \\`título\\` com \\\$\{segurança\}`/);

    const scriptMatch = updated.match(/<script>([\s\S]*?)<\/script>/);
    assert.ok(scriptMatch);
    assert.doesNotThrow(() => new Function(scriptMatch[1]));
  });

  it("replaces text only inside editable blocks without touching CSS or HTML tags", () => {
    const { html, count } = replaceInEditableBlocks(SAMPLE_HTML, "Reino", "Governo");
    assert.equal(count, 1);
    assert.match(html, /<h1>Céu &amp; Terra: O Governo<\/h1>/);
    // CSS content property stays untouched
    assert.match(html, /content: "Reino";/);
  });

  it("instruments only inline-editable HTML blocks with matching IDs", () => {
    const blocks = extractEditableBlocks(SAMPLE_HTML);
    const instrumented = instrumentInlineEditing(SAMPLE_HTML);
    const h1 = blocks.find((b) => b.tag === "h1");
    const button = blocks.find((b) => b.text === "Abrir painel");
    assert.ok(h1 && button);

    assert.match(instrumented, new RegExp(`data-chub-edit="${h1.id}" contenteditable="true"`));
    assert.doesNotMatch(instrumented, new RegExp(`data-chub-edit="${button.id}"`));
    assert.doesNotMatch(instrumented, /IGNORAR SVG<\/text><\/span>/);
  });

  it("applies multiple simultaneous inline edits without breaking HTML structure", () => {
    const blocks = extractEditableBlocks(SAMPLE_HTML);
    const h1 = blocks.find((b) => b.tag === "h1");
    const paragraph = blocks.find((b) => b.text === "Texto inicial do parágrafo principal.");
    const td = blocks.find((b) => b.tag === "td");
    assert.ok(h1 && paragraph && td);

    const updated = applyTextBlockEdits(SAMPLE_HTML, {
      [h1.id]: "Título Revisado",
      [paragraph.id]: "Parágrafo revisado com sucesso.",
      [td.id]: "Célula revisada",
    });

    assert.match(updated, /<h1>Título Revisado<\/h1>/);
    assert.match(updated, /<p class="lede">Parágrafo revisado com sucesso\.<\/p>/);
    assert.match(updated, /<td>Célula revisada<\/td>/);
    assert.match(updated, /<\/body>/);
  });

  it("validates study document HTML strictly", () => {
    assert.equal(validateStudyDocumentHtml(SAMPLE_HTML), SAMPLE_HTML);
    assert.throws(() => validateStudyDocumentHtml(""), InputError);
    assert.throws(() => validateStudyDocumentHtml("texto sem html"), InputError);
    assert.throws(() => validateStudyDocumentHtml("<html>\0<body>x</body></html>"), InputError);
  });
});

describe("document editor routes (auth and persistence)", () => {
  let tmpDir = "";
  let studyId = "";
  let sqliteMod: typeof import("../lib/sqlite");
  let studiesMod: typeof import("../lib/studies");
  let docApiRoute: typeof import("../app/api/studies/[id]/document/route");
  let docViewRoute: typeof import("../app/documentos/[id]/route");

  before(async () => {
    tmpDir = await mkdtemp(path.join(os.tmpdir(), "chubukushi-docedit-"));
    process.env.DATABASE_URL = "";
    process.env.STUDY_ADMIN_KEY = "";
    process.env.STUDY_DATA_DIR = tmpDir;

    sqliteMod = await import("../lib/sqlite");
    studiesMod = await import("../lib/studies");
    docApiRoute = await import("../app/api/studies/[id]/document/route");
    docViewRoute = await import("../app/documentos/[id]/route");

    const created = await studiesMod.createStudy(
      { title: "Doc Editável", category: "Estudos", summary: "", notes: "" },
      { published: true, html: SAMPLE_HTML },
    );
    studyId = created.id;
  });

  after(async () => {
    sqliteMod?.sqlite().close();
    if (tmpDir) await rm(tmpDir, { recursive: true, force: true });
  });

  it("blocks unauthenticated GET/PUT and cross-site PUT on /api/studies/[id]/document", async () => {
    const getRes = await docApiRoute.GET(
      new Request(`http://localhost/api/studies/${studyId}/document`),
      { params: Promise.resolve({ id: studyId }) },
    );
    assert.equal(getRes.status, 401);

    const putUnauth = await docApiRoute.PUT(
      new Request(`http://localhost/api/studies/${studyId}/document`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ html: SAMPLE_HTML }),
      }),
      { params: Promise.resolve({ id: studyId }) },
    );
    assert.equal(putUnauth.status, 401);

    const putCrossSite = await docApiRoute.PUT(
      new Request(`http://localhost/api/studies/${studyId}/document`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", "sec-fetch-site": "cross-site" },
        body: JSON.stringify({ html: SAMPLE_HTML }),
      }),
      { params: Promise.resolve({ id: studyId }) },
    );
    assert.equal(putCrossSite.status, 403);
  });

  it("never injects inline edit instrumentation for non-admin readers", async () => {
    const res = await docViewRoute.GET(
      new Request(`http://localhost/documentos/${studyId}?embed=1&edit=1`),
      { params: Promise.resolve({ id: studyId }) },
    );
    assert.equal(res.status, 200);
    const body = await res.text();
    assert.doesNotMatch(body, /data-chub-edit/);
    assert.doesNotMatch(body, /chubukushi:edit/);
    assert.doesNotMatch(body, /chubukushi:collect-edits/);
  });

  it("persists document updates in SQLite and returns false for unknown study IDs", async () => {
    const updatedHtml = SAMPLE_HTML.replace("Texto inicial do parágrafo principal.", "Texto atualizado no banco.");
    assert.equal(await studiesMod.updateStudyDocument("missing-id", updatedHtml), false);
    assert.equal(await studiesMod.updateStudyDocument(studyId, updatedHtml), true);

    const stored = await studiesMod.getDocument(studyId, true);
    assert.match(stored?.html ?? "", /Texto atualizado no banco\./);
  });
});

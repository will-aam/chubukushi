import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { attachmentLimit } from "../lib/attachment-formats";
import { audioLimit } from "../lib/audio-formats";
import { coverLimit, defaultCoverImage, defaultCoverPresetId, resolveStudyCover } from "../lib/cover-options";
import { matchesFileSignature } from "../lib/file-signatures";
import { privateUploadRules } from "../lib/private-files";
import { r2ObjectKey, toR2Reference } from "../lib/r2-ref";
import { documentLimit, InputError, readStudyDocument } from "../lib/study-input";

const uuid = "12345678-1234-4234-8234-123456789abc";

function ascii(value: string): Uint8Array {
  return Uint8Array.from(value, (char) => char.charCodeAt(0));
}

function ftyp(majorBrand: string, compatibleBrand: string): Uint8Array {
  const bytes = new Uint8Array(24);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, bytes.length, false);
  bytes.set(ascii("ftyp"), 4);
  bytes.set(ascii(majorBrand), 8);
  bytes.set(ascii(compatibleBrand), 16);
  return bytes;
}

describe("r2-ref", () => {
  it("accepts valid audio, cover, and document references", () => {
    const keys = [
      `study-audio/${uuid}.mp3`,
      `study-audio/${uuid}.m4a`,
      `study-covers/${uuid}.jpg`,
      `study-covers/${uuid}.jpeg`,
      `study-covers/${uuid}.png`,
      `study-covers/${uuid}.webp`,
      `study-covers/${uuid}.avif`,
      `study-documents/${uuid}.pdf`,
      `study-documents/${uuid}.docx`,
    ];
    for (const key of keys) {
      assert.equal(r2ObjectKey(toR2Reference(key)), key);
    }
  });

  it("rejects traversal, wrong prefixes, non-UUIDs, wrong extensions, and non-r2 refs", () => {
    const invalid = [
      undefined,
      null,
      "",
      `study-audio/${uuid}.mp3`,
      `https://example.com/study-audio/${uuid}.mp3`,
      `r2:../study-audio/${uuid}.mp3`,
      `r2:study-audio/../${uuid}.mp3`,
      `r2:other/${uuid}.mp3`,
      `r2:study-audio/not-a-uuid.mp3`,
      `r2:study-audio/${uuid}.wav`,
      `r2:study-covers/${uuid}.svg`,
      `r2:study-documents/${uuid}.html`,
    ];
    for (const ref of invalid) {
      assert.equal(r2ObjectKey(ref), null);
    }
  });
});

describe("privateUploadRules", () => {
  it("returns exact kind, contentType, and size limits", () => {
    assert.deepEqual(privateUploadRules(`study-audio/${uuid}.mp3`), {
      kind: "audio",
      contentType: "audio/mpeg",
      limit: audioLimit,
    });
    assert.deepEqual(privateUploadRules(`study-audio/${uuid}.m4a`), {
      kind: "audio",
      contentType: "audio/mp4",
      limit: audioLimit,
    });
    assert.deepEqual(privateUploadRules(`study-covers/${uuid}.webp`), {
      kind: "cover",
      contentType: "image/webp",
      limit: coverLimit,
    });
    assert.deepEqual(privateUploadRules(`study-documents/${uuid}.pdf`), {
      kind: "pdf",
      contentType: "application/pdf",
      limit: attachmentLimit,
    });
    assert.deepEqual(privateUploadRules(`study-documents/${uuid}.docx`), {
      kind: "docx",
      contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      limit: attachmentLimit,
    });
  });

  it("returns null for invalid paths", () => {
    assert.equal(privateUploadRules("study-audio/bad.mp3"), null);
    assert.equal(privateUploadRules(`study-documents/${uuid}.exe`), null);
    assert.equal(privateUploadRules(`unknown/${uuid}.png`), null);
  });
});

describe("matchesFileSignature", () => {
  it("accepts valid magic bytes for supported formats", () => {
    assert.equal(matchesFileSignature(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), "image/jpeg"), true);
    assert.equal(
      matchesFileSignature(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), "image/png"),
      true,
    );
    assert.equal(matchesFileSignature(ascii("RIFF\x00\x00\x00\x00WEBP"), "image/webp"), true);
    assert.equal(matchesFileSignature(ftyp("avif", "mif1"), "image/avif"), true);
    assert.equal(matchesFileSignature(ascii("%PDF-1.7"), "application/pdf"), true);
    assert.equal(
      matchesFileSignature(new Uint8Array([0xef, 0xbb, 0xbf, 0x25, 0x50, 0x44, 0x46, 0x2d]), "application/pdf"),
      true,
    );
    assert.equal(
      matchesFileSignature(
        new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]),
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      ),
      true,
    );
    assert.equal(matchesFileSignature(new Uint8Array([0x49, 0x44, 0x33, 0x03, 0x00]), "audio/mpeg"), true);
    assert.equal(matchesFileSignature(new Uint8Array([0xff, 0xfb, 0x90, 0x00]), "audio/mpeg"), true);
    assert.equal(matchesFileSignature(ftyp("M4A ", "isom"), "audio/mp4"), true);
    assert.equal(matchesFileSignature(ftyp("isom", "mp42"), "audio/mp4"), true);
  });

  it("rejects spoofed, mismatched, or truncated signatures", () => {
    assert.equal(matchesFileSignature(ftyp("avif", "isom"), "audio/mp4"), false);
    assert.equal(matchesFileSignature(ftyp("heic", "mif1"), "audio/mp4"), false);
    assert.equal(
      matchesFileSignature(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), "application/pdf"),
      false,
    );
    assert.equal(matchesFileSignature(new Uint8Array([0xff, 0xd8]), "image/jpeg"), false);
    assert.equal(matchesFileSignature(new Uint8Array([0x49, 0x44, 0x33, 0xff, 0xff]), "audio/mpeg"), false);
    assert.equal(matchesFileSignature(ascii("not-a-file"), "unknown/type"), false);
  });
});

describe("readStudyDocument", () => {
  it("accepts a valid UTF-8 HTML document", async () => {
    const html = "<!doctype html><html lang='pt-BR'><body><h1>Estudo</h1></body></html>";
    const result = await readStudyDocument(new File([html], "estudo.html", { type: "text/html" }));
    assert.equal(result, html);
  });

  it("rejects wrong extension, invalid UTF-8, NUL bytes, non-HTML text, and oversized files", async () => {
    await assert.rejects(
      () => readStudyDocument(new File(["<html></html>"], "estudo.txt")),
      InputError,
    );
    await assert.rejects(
      () => readStudyDocument(new File([new Uint8Array([0xff, 0xfe, 0x00])], "bad.html")),
      InputError,
    );
    await assert.rejects(
      () => readStudyDocument(new File(["<html>\0<body>x</body></html>"], "nul.html")),
      InputError,
    );
    await assert.rejects(
      () => readStudyDocument(new File(["apenas texto simples"], "texto.htm")),
      InputError,
    );
    await assert.rejects(
      () => readStudyDocument(new File([new Uint8Array(documentLimit + 1)], "grande.html")),
      InputError,
    );
  });
});

describe("cover-options", () => {
  it("uses the vinyl audio cover as the default fallback", () => {
    assert.equal(defaultCoverPresetId, "audio");
    assert.equal(defaultCoverImage, "/assets/vinil.webp");
    assert.deepEqual(resolveStudyCover(null), { image: "/assets/vinil.webp", isPreset: true });
    assert.deepEqual(resolveStudyCover(undefined), { image: "/assets/vinil.webp", isPreset: true });
    assert.deepEqual(resolveStudyCover(""), { image: "/assets/vinil.webp", isPreset: true });
  });

  it("preserves explicit presets and private cover URLs", () => {
    assert.deepEqual(resolveStudyCover("ideias"), { image: "/assets/sistemas.webp", isPreset: true });
    assert.deepEqual(resolveStudyCover(`/arquivos/${uuid}/cover?v=1`), {
      image: `/arquivos/${uuid}/cover?v=1`,
      isPreset: false,
    });
  });
});

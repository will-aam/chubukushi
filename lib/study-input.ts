export const documentLimit = 2 * 1024 * 1024;
export const notesRequired = "Adicione anotações, um documento ou um resumo em áudio antes de publicar.";

export class InputError extends Error {}

export function validateStudyDocumentHtml(html: string): string {
  if (typeof html !== "string" || !html) {
    throw new InputError("Selecione um documento HTML completo.");
  }
  if (new TextEncoder().encode(html).byteLength > documentLimit) {
    throw new InputError("O documento HTML deve ter até 2 MB.");
  }
  if (html.includes("\0") || !/<(?:!doctype\s+html\b|html[\s>]|head[\s>]|body[\s>])/i.test(html)) {
    throw new InputError("Selecione um documento HTML completo.");
  }
  return html;
}

export async function readStudyDocument(file: File) {
  if (!/\.html?$/i.test(file.name) || !file.size || file.size > documentLimit) {
    throw new InputError("Selecione um arquivo .html ou .htm de até 2 MB.");
  }

  let html: string;
  try {
    html = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
  } catch {
    throw new InputError("Salve o HTML com codificação UTF-8 e tente novamente.");
  }

  return validateStudyDocumentHtml(html);
}

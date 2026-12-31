export type EditableQuote = "`" | '"' | "'";

export type EditableBlock = {
  id: number;
  source: "html" | "script";
  tag: string;
  label: string;
  start: number;
  end: number;
  text: string;
  inlineEditable: boolean;
  quoteChar?: EditableQuote;
};

const VOID_TAGS = new Set([
  "area", "base", "br", "col", "embed", "hr", "img", "input",
  "link", "meta", "param", "source", "track", "wbr",
]);

const SKIP_CONTENT_TAGS = new Set([
  "style", "svg", "noscript", "textarea", "title", "template",
]);

const NO_INLINE_ANCESTORS = new Set([
  "button", "select", "option", "summary", "textarea", "title", "script", "style", "svg",
]);

const HTML_TAG_LABELS: Record<string, string> = {
  h1: "Título principal",
  h2: "Título de seção",
  h3: "Subtítulo",
  h4: "Subtítulo",
  h5: "Subtítulo",
  h6: "Subtítulo",
  p: "Parágrafo",
  blockquote: "Citação",
  td: "Tabela",
  th: "Cabeçalho de tabela",
  li: "Item de lista",
  strong: "Destaque",
  em: "Destaque",
  b: "Destaque",
  i: "Destaque",
  a: "Link",
  button: "Botão",
  figcaption: "Legenda",
  caption: "Legenda",
  summary: "Resumo",
  label: "Rótulo",
};

const SCRIPT_KEY_LABELS: Record<string, string> = {
  nav: "Navegação",
  era: "Período",
  source: "Fonte",
  title: "Título",
  body: "Texto",
  quote: "Citação",
  overlap: "Rótulo",
  access: "Rótulo",
  ref: "Referência",
  tag: "Etiqueta",
  badge: "Selo",
  note: "Nota",
  narrative: "Narrativa",
  detail: "Detalhe",
  principle: "Princípio",
  sign: "Sinal",
  question: "Pergunta",
  feedback: "Resposta",
  label: "Rótulo",
  text: "Texto",
  summary: "Resumo",
  description: "Descrição",
  caption: "Legenda",
};

const SCRIPT_PROSE_KEYS = new Set(Object.keys(SCRIPT_KEY_LABELS));

const SCRIPT_IGNORED_METHODS = new Set([
  "getElementById", "querySelector", "querySelectorAll", "createElement", "createElementNS",
  "getAttribute", "setAttribute", "removeAttribute", "hasAttribute", "addEventListener",
  "removeEventListener", "getPropertyValue", "setProperty", "postMessage", "warn", "error", "log",
]);

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\u00a0",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  ldquo: "“",
  rdquo: "”",
  lsquo: "‘",
  rsquo: "’",
  middot: "·",
  bull: "•",
  copy: "©",
};

export function decodeHtmlText(raw: string): string {
  return raw.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    const lower = entity.toLowerCase();
    if (lower.startsWith("#x")) {
      const code = Number.parseInt(lower.slice(2), 16);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
    }
    if (lower.startsWith("#")) {
      const code = Number.parseInt(lower.slice(1), 10);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
    }
    return NAMED_ENTITIES[lower] ?? match;
  });
}

export function encodeHtmlText(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

export function decodeJsString(raw: string, quote: EditableQuote): string {
  let out = "";
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch !== "\\" || i + 1 >= raw.length) {
      out += ch;
      continue;
    }
    const next = raw[++i];
    if (next === "n") out += "\n";
    else if (next === "r") out += "\r";
    else if (next === "t") out += "\t";
    else if (next === "\\" || next === '"' || next === "'" || next === "`") out += next;
    else if (next === "$" && quote === "`") out += "$";
    else if (next === "u" && raw[i + 1] === "{") {
      const end = raw.indexOf("}", i + 2);
      if (end > i + 2) {
        const code = Number.parseInt(raw.slice(i + 2, end), 16);
        if (Number.isFinite(code) && code <= 0x10ffff) {
          out += String.fromCodePoint(code);
          i = end;
          continue;
        }
      }
      out += "\\u";
    } else if (next === "u" && /^[0-9a-f]{4}$/i.test(raw.slice(i + 1, i + 5))) {
      out += String.fromCharCode(Number.parseInt(raw.slice(i + 1, i + 5), 16));
      i += 4;
    } else {
      out += "\\" + next;
    }
  }
  return out;
}

export function encodeJsString(text: string, quote: EditableQuote): string {
  let out = text.replaceAll("\\", "\\\\");
  if (quote === "`") {
    out = out.replaceAll("`", "\\`").replaceAll("${", "\\${");
  } else {
    out = out.replaceAll(quote, "\\" + quote).replaceAll("\r\n", "\\n").replaceAll("\n", "\\n").replaceAll("\r", "\\r");
  }
  return out;
}

function findTagEnd(html: string, start: number): number {
  let quote: string | null = null;
  for (let i = start + 1; i < html.length; i++) {
    const ch = html[i];
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === ">") {
      return i;
    }
  }
  return -1;
}

function trimRange(source: string, start: number, end: number): [number, number] {
  let s = start;
  let e = end;
  while (s < e && /\s/.test(source[s])) s++;
  while (e > s && /\s/.test(source[e - 1])) e--;
  return [s, e];
}

function htmlLabelForStack(stack: string[]): string {
  for (let i = stack.length - 1; i >= 0; i--) {
    const label = HTML_TAG_LABELS[stack[i]];
    if (label) return label;
  }
  return "Texto";
}

function hasTextContent(value: string): boolean {
  return /[\p{L}\p{N}]/u.test(value);
}

function looksLikeHumanProse(decoded: string, key: string | null): boolean {
  const trimmed = decoded.trim();
  if (trimmed.length < 3) return false;
  if (!/\p{L}/u.test(trimmed)) return false;
  // Ignore HTML snippets, URLs, paths, CSS values, and DOM selectors.
  if (/<\/?[a-z][\w-]*[\s>/]/i.test(trimmed)) return false;
  if (/^(?:https?:\/\/|\/|\.\/|\.\.\/|#[\w-]+$|\.[a-z_-]+$)/i.test(trimmed)) return false;
  if (/^(?:translate|rotate|scale|rgba?|hsl|var\(|calc\()/i.test(trimmed)) return false;
  if (/^[a-z0-9_.:-]+$/i.test(trimmed) && !key) return false;
  if (/^(?:true|false|null|undefined|button|submit|hidden|aria-[\w-]+|data-[\w-]+|is-[\w-]+)$/i.test(trimmed)) return false;
  if (/^M\d+[\s\d.,LHVCSQTAZ-]+$/i.test(trimmed)) return false;

  if (key && SCRIPT_PROSE_KEYS.has(key)) return true;
  // Outside known keys, require at least one space and a couple of words so identifiers are skipped.
  return trimmed.length >= 10 && /\s/.test(trimmed) && !/[{};]/.test(trimmed);
}

function precedingObjectKey(script: string, quoteIndex: number): string | null {
  let i = quoteIndex - 1;
  while (i >= 0 && /\s/.test(script[i])) i--;
  if (i < 0 || script[i] !== ":") return null;
  i--;
  while (i >= 0 && /\s/.test(script[i])) i--;
  const end = i + 1;
  while (i >= 0 && /[a-zA-Z0-9_$]/.test(script[i])) i--;
  const key = script.slice(i + 1, end);
  return key || null;
}

function isIgnoredMethodCallArg(script: string, quoteIndex: number): boolean {
  let i = quoteIndex - 1;
  while (i >= 0 && /\s/.test(script[i])) i--;
  if (i < 0 || (script[i] !== "(" && script[i] !== ",")) return false;
  let depth = 0;
  let pos = i;
  while (pos >= 0) {
    const ch = script[pos];
    if (ch === ")") depth++;
    else if (ch === "(") {
      if (depth === 0) break;
      depth--;
    }
    pos--;
  }
  if (pos <= 0) return false;
  pos--;
  while (pos >= 0 && /\s/.test(script[pos])) pos--;
  const end = pos + 1;
  while (pos >= 0 && /[a-zA-Z0-9_$]/.test(script[pos])) pos--;
  const ident = script.slice(pos + 1, end);
  return SCRIPT_IGNORED_METHODS.has(ident);
}

function extractScriptBlocks(html: string, scriptStart: number, scriptEnd: number, nextId: () => number): EditableBlock[] {
  const blocks: EditableBlock[] = [];
  const script = html.slice(scriptStart, scriptEnd);
  let i = 0;

  while (i < script.length) {
    const ch = script[i];
    const next = script[i + 1];

    // Skip single-line comments
    if (ch === "/" && next === "/") {
      const nl = script.indexOf("\n", i + 2);
      i = nl === -1 ? script.length : nl + 1;
      continue;
    }
    // Skip multi-line comments
    if (ch === "/" && next === "*") {
      const endComment = script.indexOf("*/", i + 2);
      i = endComment === -1 ? script.length : endComment + 2;
      continue;
    }
    // Parse string literals
    if (ch === '"' || ch === "'" || ch === "`") {
      const quote = ch;
      const litStart = i + 1;
      let j = litStart;
      let hasInterpolation = false;
      while (j < script.length) {
        const c = script[j];
        if (c === "\\") {
          j += 2;
          continue;
        }
        if (quote === "`" && c === "$" && script[j + 1] === "{") {
          hasInterpolation = true;
        }
        if (c === quote) break;
        if (quote !== "`" && c === "\n") break;
        j++;
      }
      if (j < script.length && script[j] === quote && !hasInterpolation) {
        const raw = script.slice(litStart, j);
        const key = precedingObjectKey(script, i);
        if (!isIgnoredMethodCallArg(script, i)) {
          const decoded = decodeJsString(raw, quote);
          if (looksLikeHumanProse(decoded, key)) {
            const keyLabel = key ? SCRIPT_KEY_LABELS[key] : undefined;
            blocks.push({
              id: nextId(),
              source: "script",
              tag: key ?? "script",
              label: keyLabel ? `Interativo · ${keyLabel}` : "Interativo · Texto",
              start: scriptStart + litStart,
              end: scriptStart + j,
              text: decoded,
              inlineEditable: false,
              quoteChar: quote,
            });
          }
        }
      }
      i = j + 1;
      continue;
    }
    i++;
  }

  return blocks;
}

export function extractEditableBlocks(html: string): EditableBlock[] {
  const blocks: EditableBlock[] = [];
  let seq = 0;
  const nextId = () => seq++;

  const bodyMatch = /<body(?:\s[^>]*)?>/i.exec(html);
  let pos = bodyMatch ? bodyMatch.index + bodyMatch[0].length : 0;
  const stack: string[] = [];

  const pushHtmlText = (rawStart: number, rawEnd: number) => {
    if (stack.some((tag) => SKIP_CONTENT_TAGS.has(tag))) return;
    const [start, end] = trimRange(html, rawStart, rawEnd);
    if (start >= end) return;
    const decoded = decodeHtmlText(html.slice(start, end));
    if (!hasTextContent(decoded)) return;
    const inlineEditable = !stack.some((tag) => NO_INLINE_ANCESTORS.has(tag));
    const tag = stack.at(-1) ?? "body";
    blocks.push({
      id: nextId(),
      source: "html",
      tag,
      label: htmlLabelForStack(stack),
      start,
      end,
      text: decoded,
      inlineEditable,
    });
  };

  while (pos < html.length) {
    const lt = html.indexOf("<", pos);
    if (lt === -1) {
      pushHtmlText(pos, html.length);
      break;
    }
    if (lt > pos) {
      pushHtmlText(pos, lt);
    }

    // HTML comment
    if (html.startsWith("<!--", lt)) {
      const commentEnd = html.indexOf("-->", lt + 4);
      pos = commentEnd === -1 ? html.length : commentEnd + 3;
      continue;
    }

    const gt = findTagEnd(html, lt);
    if (gt === -1) break;

    const rawTag = html.slice(lt + 1, gt).trim();
    if (!rawTag || rawTag.startsWith("!") || rawTag.startsWith("?")) {
      pos = gt + 1;
      continue;
    }

    const isClosing = rawTag.startsWith("/");
    const nameMatch = /^\/?\s*([a-zA-Z][\w:-]*)/.exec(rawTag);
    const tagName = nameMatch ? nameMatch[1].toLowerCase() : "";

    if (isClosing) {
      const idx = stack.lastIndexOf(tagName);
      if (idx !== -1) stack.splice(idx);
      pos = gt + 1;
      continue;
    }

    const isSelfClosing = rawTag.endsWith("/") || VOID_TAGS.has(tagName);
    if (tagName === "script" && !isSelfClosing) {
      const hasSrc = /\bsrc\s*=/i.test(rawTag);
      const closeMatch = /<\/script\s*>/i.exec(html.slice(gt + 1));
      const contentStart = gt + 1;
      const contentEnd = closeMatch ? contentStart + closeMatch.index : html.length;
      if (!hasSrc) {
        blocks.push(...extractScriptBlocks(html, contentStart, contentEnd, nextId));
      }
      pos = closeMatch ? contentEnd + closeMatch[0].length : html.length;
      continue;
    }

    if (!isSelfClosing && tagName) {
      stack.push(tagName);
    }
    pos = gt + 1;
  }

  return blocks;
}

function readEdit(edits: Record<number, string> | ReadonlyMap<number, string>, id: number): string | undefined {
  return edits instanceof Map ? edits.get(id) : (edits as Record<number, string>)[id];
}

export function applyTextBlockEdits(
  html: string,
  edits: Record<number, string> | ReadonlyMap<number, string>,
): string {
  const blocks = extractEditableBlocks(html);
  const pending: Array<{ start: number; end: number; replacement: string }> = [];

  for (const block of blocks) {
    const nextText = readEdit(edits, block.id);
    if (nextText === undefined || nextText === block.text) continue;
    const replacement = block.source === "script" && block.quoteChar
      ? encodeJsString(nextText, block.quoteChar)
      : encodeHtmlText(nextText);
    pending.push({ start: block.start, end: block.end, replacement });
  }

  if (!pending.length) return html;
  pending.sort((a, b) => b.start - a.start);
  let output = html;
  for (const item of pending) {
    output = output.slice(0, item.start) + item.replacement + output.slice(item.end);
  }
  return output;
}

export function replaceInEditableBlocks(
  html: string,
  find: string,
  replaceWith: string,
): { html: string; count: number } {
  if (!find) return { html, count: 0 };
  const blocks = extractEditableBlocks(html);
  const edits = new Map<number, string>();
  let count = 0;

  for (const block of blocks) {
    if (!block.text.includes(find)) continue;
    const parts = block.text.split(find);
    count += parts.length - 1;
    edits.set(block.id, parts.join(replaceWith));
  }

  if (count === 0) return { html, count: 0 };
  return { html: applyTextBlockEdits(html, edits), count };
}

export function instrumentInlineEditing(html: string): string {
  const blocks = extractEditableBlocks(html).filter((block) => block.source === "html" && block.inlineEditable);
  if (!blocks.length) return html;
  blocks.sort((a, b) => b.start - a.start);
  let output = html;
  for (const block of blocks) {
    const slice = output.slice(block.start, block.end);
    output = output.slice(0, block.start)
      + `<span data-chub-edit="${block.id}" contenteditable="true" spellcheck="true">${slice}</span>`
      + output.slice(block.end);
  }
  return output;
}

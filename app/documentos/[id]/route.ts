import { getDocument } from "../../../lib/studies";
import { databaseError } from "../../../lib/study-http";
import { isAdmin } from "../../../lib/admin";
import { instrumentInlineEditing } from "../../../lib/document-editor";

const darkPalette = `<style>
:root {
  color-scheme: dark;
  scrollbar-width: none;
  --background: #0d0d0d; --surface-container-low: #171717; --surface-container: #212121; --surface-container-high: #2a2a2a;
  --surface-elevated: #1c1c1c;
  --on-surface: #fff; --on-surface-variant: #c8c8c8; --outline: #a0a0a0; --outline-variant: #444;
  --primary: #ff585d; --primary-hover: #ff8387; --on-primary: #080808;
  --primary-container: #370d0e; --on-primary-container: #ffb8ba; --primary-border: #7a2c31;
  --secondary: #d3d3d3; --secondary-border: #3d3d3d; --brass-light: #3a332b; --brass-mid: #c79a52;
  --tertiary: #5ce0c0; --tertiary-container: #122e28; --on-tertiary-container: #a8f5e0; --tertiary-border: #25594d;
  --error: #ff686c; --on-error: #080808; --error-container: #3a1618;
  --data-1: #f33; --data-2: #fff; --data-3: #aaa; --data-4: #ff999c; --data-context: #666;
  --positive: #5ce0c0; --warning: #e2b86d; --focus: #ff585d;
  --soft-shadow: 0 4px 18px rgb(0 0 0 / 0.35); --soft-shadow-raised: 0 8px 28px rgb(0 0 0 / 0.5);
}
html::-webkit-scrollbar { display: none; }
</style>`;

const embeddedLayout = `<style>
body { margin: 0; }
.page-grid { width: 100%; max-width: 1440px; padding-inline: clamp(16px, 4.4vw, 66px); }
.prose-flow { line-height: 1.72; }
.scrolly-graphic { position: static !important; height: auto !important; min-height: 0 !important; }
.steps { padding-block: 1rem !important; }
.step { min-height: 0 !important; }
.step .step-card { opacity: 1 !important; transform: none !important; }
</style>`;

const reportLayout = `<script>
(() => {
  if (window.parent === window) return;
  const content = document.querySelector('.page-grid') || document.body;
  let lastHeight = 0;
  const report = () => {
    const next = Math.ceil(Math.max(content.getBoundingClientRect().bottom + scrollY, document.body.scrollHeight));
    if (Math.abs(next - lastHeight) <= 1) return;
    lastHeight = next;
    parent.postMessage({ type: 'chubukushi:height', height: next }, '*');
  };
  new ResizeObserver(report).observe(content);
  report();
  window.addEventListener('hashchange', () => {
    const target = document.getElementById(location.hash.slice(1));
    if (target) parent.postMessage({ type: 'chubukushi:section',
      offset: target.getBoundingClientRect().top + scrollY }, '*');
  });
})();
</script>`;

const inlineEditAssets = `<style>
[data-chub-edit] {
  border-radius: 3px;
  cursor: text;
  outline: 1px dotted rgba(255, 88, 93, 0.32);
  outline-offset: 2px;
  transition: outline-color 120ms ease, background-color 120ms ease;
}
[data-chub-edit]:hover {
  outline: 1px dashed rgba(255, 88, 93, 0.72);
  outline-offset: 2px;
  background-color: rgba(255, 88, 93, 0.08);
}
[data-chub-edit]:focus {
  outline: 2px solid #ff585d;
  outline-offset: 2px;
  background-color: rgba(255, 88, 93, 0.14);
}
</style><script>
(() => {
  if (window.parent === window) return;
  const originals = new Map();
  const findEditable = (node) => {
    const el = node instanceof Element ? node : node && node.parentElement;
    return el ? el.closest('[data-chub-edit]') : null;
  };
  const normalizeText = (id, raw) => {
    const orig = originals.get(id) ?? '';
    const value = typeof raw === 'string' ? raw : '';
    return orig.includes('\\u00a0') ? value : value.replaceAll('\\u00a0', ' ');
  };
  const snapshotOriginals = () => {
    document.querySelectorAll('[data-chub-edit]').forEach((el) => {
      const id = Number(el.getAttribute('data-chub-edit'));
      if (Number.isInteger(id) && !originals.has(id)) {
        originals.set(id, el.textContent || '');
      }
    });
  };
  const emitEdit = (target) => {
    if (!target) return;
    const id = Number(target.getAttribute('data-chub-edit'));
    if (!Number.isInteger(id)) return;
    const text = normalizeText(id, target.textContent || '');
    const original = originals.get(id);
    if (original !== undefined && text === original) {
      parent.postMessage({ type: 'chubukushi:edit', id, text, unchanged: true }, '*');
      return;
    }
    parent.postMessage({ type: 'chubukushi:edit', id, text }, '*');
  };

  snapshotOriginals();

  document.addEventListener('click', (event) => {
    const target = findEditable(event.target);
    if (!target) return;
    if (target.closest('a')) event.preventDefault();
  }, true);

  document.addEventListener('input', (event) => {
    emitEdit(findEditable(event.target));
  }, true);
  document.addEventListener('keyup', (event) => {
    emitEdit(findEditable(event.target));
  }, true);
  document.addEventListener('focusout', (event) => {
    emitEdit(findEditable(event.target));
  }, true);
  document.addEventListener('compositionend', (event) => {
    emitEdit(findEditable(event.target));
  }, true);

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    const target = findEditable(event.target);
    if (!target) return;
    event.preventDefault();
    if (target instanceof HTMLElement) target.blur();
  }, true);

  document.addEventListener('paste', (event) => {
    const target = findEditable(event.target);
    if (!target || !event.clipboardData) return;
    event.preventDefault();
    const plain = event.clipboardData.getData('text/plain');
    let inserted = false;
    if (typeof document.execCommand === 'function') {
      inserted = document.execCommand('insertText', false, plain);
    }
    if (!inserted) {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0) {
        const range = sel.getRangeAt(0);
        range.deleteContents();
        const textNode = document.createTextNode(plain);
        range.insertNode(textNode);
        range.setStartAfter(textNode);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
      }
    }
    emitEdit(target);
  }, true);

  if (typeof MutationObserver === 'function' && document.body) {
    new MutationObserver((mutations) => {
      const seen = new Set();
      for (const mutation of mutations) {
        const target = findEditable(mutation.target);
        if (!target || seen.has(target)) continue;
        seen.add(target);
        emitEdit(target);
      }
    }).observe(document.body, { characterData: true, childList: true, subtree: true });
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window.parent) return;
    const data = event.data;
    if (!data || data.type !== 'chubukushi:collect-edits' || typeof data.requestId !== 'number') return;
    const edits = {};
    document.querySelectorAll('[data-chub-edit]').forEach((el) => {
      const id = Number(el.getAttribute('data-chub-edit'));
      if (!Number.isInteger(id)) return;
      const text = normalizeText(id, el.textContent || '');
      const original = originals.get(id);
      if (original === undefined || text !== original) {
        edits[id] = text;
      }
    });
    parent.postMessage({ type: 'chubukushi:edits-snapshot', requestId: data.requestId, edits }, '*');
  });
})();
</script>`;

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const admin = await isAdmin();
    const document = await getDocument((await context.params).id, admin);
    if (!document) return new Response("Documento não encontrado.", { status: 404 });
    const embedded = new URL(request.url).searchParams.get("embed") === "1";
    const editMode = embedded && admin && new URL(request.url).searchParams.get("edit") === "1";
    const styles = darkPalette + (embedded ? embeddedLayout : "");
    let html = editMode ? instrumentInlineEditing(document.html) : document.html;
    html = html
      .replace(/<link\b[^>]+fonts\.(?:googleapis|gstatic)\.com[^>]*>/gi, "")
      .replace(/<script\b[^>]*\bsrc\s*=\s*(?:"https?:\/\/[^"]*"|'https?:\/\/[^']*'|https?:\/\/[^\s>]+)[^>]*>\s*<\/script>/gi, "");
    if (/<\/head>/i.test(html)) html = html.replace(/<\/head>/i, (closingTag) => styles + closingTag);
    else if (/<head(?:\s[^>]*|)>/i.test(html)) html = html.replace(/<head(?:\s[^>]*|)>/i, (openingTag) => openingTag + styles);
    else html = html.replace(/^(\s*(?:<!doctype[^>]*>\s*)?(?:<html[^>]*>\s*)?)/i, (opening) => opening + "<head>" + styles + "</head>");

    if (embedded) {
      const footerScripts = reportLayout + (editMode ? inlineEditAssets : "");
      if (/<\/body>/i.test(html)) html = html.replace(/<\/body>/i, (closingTag) => footerScripts + closingTag);
      else html += footerScripts;
    }
    return new Response(html, { headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; frame-ancestors 'self'",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    } });
  } catch {
    return databaseError();
  }
}

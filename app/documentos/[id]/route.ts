import { getDocument } from "../../../lib/studies";
import { databaseError } from "../../../lib/study-http";
import { isAdmin } from "../../../lib/admin";

const darkPalette = `<style>
:root {
  color-scheme: dark;
  scrollbar-width: none;
  --background: #0d0d0d; --surface-container-low: #171717; --surface-container: #212121; --surface-container-high: #2a2a2a;
  --on-surface: #fff; --on-surface-variant: #c8c8c8; --outline: #a0a0a0; --outline-variant: #444;
  --primary: #ff585d; --primary-hover: #ff8387; --on-primary: #080808;
  --primary-container: #370d0e; --on-primary-container: #ffb8ba;
  --secondary: #d3d3d3; --tertiary: #f1f1f1; --error: #ff686c; --on-error: #080808;
  --data-1: #f33; --data-2: #fff; --data-3: #aaa; --data-4: #ff999c; --data-context: #666;
  --positive: #e8e8e8; --warning: #ff999c; --focus: #ff585d;
}
html::-webkit-scrollbar { display: none; }
</style>`;

const embeddedLayout = `<style>
body { margin: 0; }
.page-grid { width: 100%; max-width: 1440px; padding-inline: clamp(16px, 4.4vw, 66px); }
.prose-flow { line-height: 1.72; }
</style>`;

const reportLayout = `<script>
(() => {
  if (window.parent === window) return;
  const content = document.querySelector('.page-grid') || document.body;
  const report = () => parent.postMessage({ type: 'chubukushi:height',
    height: content.getBoundingClientRect().bottom + scrollY }, '*');
  new ResizeObserver(report).observe(content);
  report();
  window.addEventListener('hashchange', () => {
    const target = document.getElementById(location.hash.slice(1));
    if (target) parent.postMessage({ type: 'chubukushi:section',
      offset: target.getBoundingClientRect().top + scrollY }, '*');
  });
})();
</script>`;

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const document = await getDocument((await context.params).id, await isAdmin());
    if (!document) return new Response("Documento não encontrado.", { status: 404 });
    const embedded = new URL(request.url).searchParams.get("embed") === "1";
    const styles = darkPalette + (embedded ? embeddedLayout : "");
    let html = document.html.replace(/<link\b[^>]+fonts\.(?:googleapis|gstatic)\.com[^>]*>/gi, "");
    if (/<\/head>/i.test(html)) html = html.replace(/<\/head>/i, (closingTag) => styles + closingTag);
    else if (/<head(?:\s[^>]*|)>/i.test(html)) html = html.replace(/<head(?:\s[^>]*|)>/i, (openingTag) => openingTag + styles);
    else html = html.replace(/^(\s*(?:<!doctype[^>]*>\s*)?(?:<html[^>]*>\s*)?)/i, (opening) => opening + "<head>" + styles + "</head>");

    if (embedded) {
      if (/<\/body>/i.test(html)) html = html.replace(/<\/body>/i, (closingTag) => reportLayout + closingTag);
      else html += reportLayout;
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

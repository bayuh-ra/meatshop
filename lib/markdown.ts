// Minimal, safe Markdown → HTML for the shop's static pages. Everything is HTML-escaped first, so
// no author-entered HTML (or script) can execute. Then a small subset is rendered: #/##/### headings,
// **bold**, *italic*, "- " unordered lists, and [text](href) links where href is an internal path
// (starts with "/" but not "//") or an http(s) URL — any other scheme (javascript:, protocol-relative)
// renders as plain text. No raw HTML passthrough, no images, by design.

const escapeHtml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

// Internal path (not protocol-relative "//") or an absolute http(s) URL.
const SAFE_HREF = /^(\/(?!\/)|https?:\/\/)/i;

function inline(text: string): string {
  let out = text;
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, label: string, href: string) =>
    SAFE_HREF.test(href) ? `<a href="${href}">${label}</a>` : label,
  );
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  return out;
}

export function renderMarkdown(src: string): string {
  const lines = escapeHtml(src ?? '').split(/\r?\n/);
  const html: string[] = [];
  let inList = false;
  const closeList = () => {
    if (inList) {
      html.push('</ul>');
      inList = false;
    }
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (line === '') {
      closeList();
      continue;
    }
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    if (heading) {
      closeList();
      const level = heading[1].length;
      html.push(`<h${level}>${inline(heading[2])}</h${level}>`);
      continue;
    }
    const item = /^[-*]\s+(.*)$/.exec(line);
    if (item) {
      if (!inList) {
        html.push('<ul>');
        inList = true;
      }
      html.push(`<li>${inline(item[1])}</li>`);
      continue;
    }
    closeList();
    html.push(`<p>${inline(line)}</p>`);
  }
  closeList();
  return html.join('\n');
}

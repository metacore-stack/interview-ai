// Tiny, dependency-free Markdown → HTML renderer. Handles code fences, inline
// code, bold, italic, paragraphs, simple bullet lists, headings — enough for
// answer rendering in the POC. Real extension uses react-markdown.

const ESC_MAP: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (ch) => ESC_MAP[ch] ?? ch);
}

function renderInline(text: string): string {
  let out = escapeHtml(text);
  out = out.replace(/`([^`]+)`/g, (_m, code: string) => `<code>${code}</code>`);
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/(^|[\s(])\*([^*\s][^*]*[^*\s]|[^*\s])\*(?=[\s).,!?]|$)/g,
    "$1<em>$2</em>");
  return out;
}

export function renderMarkdown(src: string): string {
  const lines = src.split("\n");
  const parts: string[] = [];
  let i = 0;
  let inList = false;

  const flushListIfOpen = (): void => {
    if (inList) {
      parts.push("</ul>");
      inList = false;
    }
  };

  while (i < lines.length) {
    const rawLine = lines[i] ?? "";

    if (rawLine.startsWith("```")) {
      flushListIfOpen();
      i++;
      const codeBuf: string[] = [];
      while (i < lines.length && !(lines[i] ?? "").startsWith("```")) {
        codeBuf.push(lines[i] ?? "");
        i++;
      }
      if (i < lines.length) i++;
      parts.push(`<pre><code>${escapeHtml(codeBuf.join("\n"))}</code></pre>`);
      continue;
    }

    const headingMatch = /^(#{1,6})\s+(.*)$/.exec(rawLine);
    if (headingMatch) {
      flushListIfOpen();
      const level = headingMatch[1]?.length ?? 1;
      const text = headingMatch[2] ?? "";
      parts.push(`<h${level}>${renderInline(text)}</h${level}>`);
      i++;
      continue;
    }

    const bulletMatch = /^\s*[-*]\s+(.*)$/.exec(rawLine);
    if (bulletMatch) {
      if (!inList) {
        parts.push("<ul>");
        inList = true;
      }
      parts.push(`<li>${renderInline(bulletMatch[1] ?? "")}</li>`);
      i++;
      continue;
    }

    if (rawLine.trim() === "") {
      flushListIfOpen();
      i++;
      continue;
    }

    flushListIfOpen();
    parts.push(`<p>${renderInline(rawLine)}</p>`);
    i++;
  }

  flushListIfOpen();
  return parts.join("");
}

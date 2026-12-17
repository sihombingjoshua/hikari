export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Renderer markdown mini tanpa dependensi. */
export function renderMarkdown(source: string): string {
  const codeBlocks: string[] = [];
  let src = source.replace(/```(\w*)\n([\s\S]*?)```/g, (_m, _lang, body: string) => {
    codeBlocks.push(`<pre class="md-code"><code>${escapeHtml(body)}</code></pre>`);
    return `\u0000CODE${codeBlocks.length - 1}\u0000`;
  });

  src = escapeHtml(src);

  const inline = (text: string): string =>
    text
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\*([^*]+)\*/g, "<em>$1</em>")
      .replace(
        /\[\[([^\]]+)\]\]/g,
        '<a href="#" class="wikilink" data-wikilink="$1">$1</a>',
      )
      .replace(
        /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,
        '<a href="$2" target="_blank" rel="noopener">$1</a>',
      )
      .replace(
        /(^|\s)#([\p{L}\p{N}_-]+)/gu,
        '$1<span class="tag">#$2</span>',
      );

  const out: string[] = [];
  let inList = false;

  for (const line of src.split("\n")) {
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    const listItem = /^[-*]\s+(.*)$/.exec(line);

    if (heading) {
      if (inList) {
        out.push("</ul>");
        inList = false;
      }
      const level = heading[1].length;
      out.push(`<h${level}>${inline(heading[2])}</h${level}>`);
      continue;
    }

    if (listItem) {
      if (!inList) {
        out.push("<ul>");
        inList = true;
      }
      out.push(`<li>${inline(listItem[1])}</li>`);
      continue;
    }

    if (inList) {
      out.push("</ul>");
      inList = false;
    }

    if (line.trim() === "") {
      out.push('<div class="md-gap"></div>');
    } else {
      out.push(`<p>${inline(line)}</p>`);
    }
  }

  if (inList) out.push("</ul>");

  return out
    .join("\n")
    .replace(/\u0000CODE(\d+)\u0000/g, (_m, i: string) => codeBlocks[Number(i)] ?? "");
}

export function extractWikiLinks(content: string): string[] {
  const links = new Set<string>();
  for (const match of content.matchAll(/\[\[([^\]]+)\]\]/g)) {
    const title = match[1].trim();
    if (title) links.add(title);
  }
  return [...links];
}

export function extractTags(content: string, explicit: string[] = []): string[] {
  const tags = new Set<string>();
  for (const raw of explicit) {
    const tag = raw.replace(/^#/, "").trim();
    if (tag) tags.add(tag);
  }
  for (const match of content.matchAll(/(^|\s)#([\p{L}\p{N}_-]+)/gu)) {
    tags.add(match[2]);
  }
  return [...tags];
}

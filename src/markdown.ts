import MarkdownIt from "markdown-it";
import taskLists from "markdown-it-task-lists";
import DOMPurify from "dompurify";

const md = new MarkdownIt({
  html: false,
  linkify: true,
  breaks: false,
});

md.use(taskLists, { enabled: true, label: false, labelAfter: false });

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const SKIP_TAGS = new Set(["PRE", "CODE", "A", "SCRIPT", "STYLE", "TEXTAREA"]);

function enhanceTextNode(text: Text): void {
  const value = text.nodeValue ?? "";
  const regex = /\[\[([^\]]+)\]\]|(^|[\s(])#([\p{L}\p{N}_-]+)/gu;
  const matches = [...value.matchAll(regex)];
  if (matches.length === 0) return;

  const frag = document.createDocumentFragment();
  let last = 0;

  for (const match of matches) {
    const index = match.index ?? 0;
    if (index > last) frag.append(document.createTextNode(value.slice(last, index)));

    if (match[1] !== undefined) {
      const title = match[1].trim();
      const anchor = document.createElement("a");
      anchor.href = "#";
      anchor.className = "wikilink";
      anchor.dataset.wikilink = title;
      anchor.textContent = title;
      frag.append(anchor);
    } else {
      if (match[2]) frag.append(document.createTextNode(match[2]));
      const span = document.createElement("span");
      span.className = "tag";
      span.textContent = `#${match[3]}`;
      frag.append(span);
    }

    last = index + match[0].length;
  }

  if (last < value.length) frag.append(document.createTextNode(value.slice(last)));
  text.replaceWith(frag);
}

/** Ubah [[wikilink]] dan #tag menjadi elemen, tanpa menyentuh code/link. */
function enhance(root: ParentNode): void {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const targets: Text[] = [];
  let node: Node | null;

  while ((node = walker.nextNode())) {
    const text = node as Text;
    const parent = text.parentElement;
    if (!parent || SKIP_TAGS.has(parent.tagName) || parent.closest("pre, code, a")) continue;
    if (/\[\[[^\]]+\]\]|(^|[\s(])#[\p{L}\p{N}_-]+/u.test(text.nodeValue ?? "")) {
      targets.push(text);
    }
  }

  for (const text of targets) enhanceTextNode(text);
}

export function renderMarkdown(source: string): string {
  const clean = DOMPurify.sanitize(md.render(source), { USE_PROFILES: { html: true } });
  const template = document.createElement("template");
  template.innerHTML = clean;
  enhance(template.content);
  return template.innerHTML;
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

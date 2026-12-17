export interface ImportedNote {
  title: string;
  content: string;
  source: string;
}

/**
 * Memecah file Markdown menjadi beberapa catatan.
 * Format yang didukung: blok dipisah `---`, judul dari heading `# ...`,
 * dan baris `Sumber: https://...` diangkat menjadi field source.
 */
export function parseMarkdown(text: string, fallbackTitle: string): ImportedNote[] {
  const normalized = text.replace(/\r\n/g, "\n");
  const chunks = normalized
    .split(/^\s*---\s*$/m)
    .map((chunk) => chunk.trim())
    .filter(Boolean);

  const out: ImportedNote[] = [];
  for (const chunk of chunks) {
    const lines = chunk.split("\n");
    let title = "";
    let source = "";
    const content: string[] = [];

    for (const line of lines) {
      const heading = /^#\s+(.+)$/.exec(line);
      if (!title && heading) {
        title = heading[1].trim();
        continue;
      }
      const src = /^Sumber:\s*(https?:\/\/\S+)\s*$/i.exec(line);
      if (!source && src) {
        source = src[1];
        continue;
      }
      content.push(line);
    }

    const body = content.join("\n").trim();
    if (!title && !body) continue;
    out.push({ title: title || fallbackTitle, content: body, source });
  }

  if (out.length === 0) {
    out.push({ title: fallbackTitle, content: normalized.trim(), source: "" });
  }
  return out;
}

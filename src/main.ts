import "@fontsource-variable/manrope";
import "./styles.css";
import { registerSW } from "virtual:pwa-register";
import {
  getMeta,
  loadCards,
  loadNotes,
  removeCard,
  removeCardsForNote,
  removeNote,
  saveCard,
  saveNote,
  setMeta,
} from "./db";
import { escapeHtml, extractTags, extractWikiLinks, renderMarkdown } from "./markdown";
import { createGraph } from "./graph";
import { dueLabel, isDue, nextInterval, schedule, type Rating } from "./cards";
import { parseMarkdown } from "./import";
import { uid } from "./util";
import type { Card, Note, NoteType } from "./types";

const $ = <T extends HTMLElement>(selector: string): T => {
  const el = document.querySelector<T>(selector);
  if (!el) throw new Error(`Elemen tidak ditemukan: ${selector}`);
  return el;
};

const X_ICON = `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>`;

const els = {
  search: $<HTMLInputElement>("#search"),
  review: $<HTMLButtonElement>("#review"),
  dueBadge: $<HTMLSpanElement>("#due-badge"),
  install: $<HTMLButtonElement>("#install"),
  newNote: $<HTMLButtonElement>("#new-note"),
  toggleGraph: $<HTMLButtonElement>("#toggle-graph"),
  exportBtn: $<HTMLButtonElement>("#export"),
  exportMenu: $<HTMLDivElement>("#export-menu"),
  importFile: $<HTMLInputElement>("#import-file"),
  importMdFile: $<HTMLInputElement>("#import-md-file"),
  theme: $<HTMLButtonElement>("#theme"),
  capture: $<HTMLTextAreaElement>("#capture"),
  captureBtn: $<HTMLButtonElement>("#capture-btn"),
  tagList: $<HTMLDivElement>("#tag-list"),
  stats: $<HTMLElement>("#stats"),
  listTitle: $<HTMLElement>("#list-title"),
  noteList: $<HTMLDivElement>("#note-list"),
  editor: $<HTMLDivElement>("#editor"),
  empty: $<HTMLDivElement>("#empty"),
  emptyNew: $<HTMLButtonElement>("#empty-new"),
  title: $<HTMLInputElement>("#note-title"),
  type: $<HTMLSelectElement>("#note-type"),
  tags: $<HTMLInputElement>("#note-tags"),
  source: $<HTMLInputElement>("#note-source"),
  content: $<HTMLTextAreaElement>("#note-content"),
  preview: $<HTMLDivElement>("#preview"),
  backlinks: $<HTMLDivElement>("#backlinks"),
  deleteBtn: $<HTMLButtonElement>("#delete-note"),
  tabBacklinks: $<HTMLButtonElement>("#tab-backlinks"),
  tabCards: $<HTMLButtonElement>("#tab-cards"),
  cardsCountFoot: $<HTMLSpanElement>("#cards-count-foot"),
  footBacklinks: $<HTMLDivElement>("#foot-backlinks"),
  footCards: $<HTMLDivElement>("#foot-cards"),
  cardList: $<HTMLDivElement>("#card-list"),
  cardQ: $<HTMLInputElement>("#card-q"),
  cardA: $<HTMLInputElement>("#card-a"),
  cardAdd: $<HTMLButtonElement>("#card-add"),
  cardExtract: $<HTMLButtonElement>("#card-extract"),
  graphView: $<HTMLElement>("#graph-view"),
  graphCanvas: $<HTMLCanvasElement>("#graph-canvas"),
  closeGraph: $<HTMLButtonElement>("#close-graph"),
  reviewView: $<HTMLElement>("#review-view"),
  reviewProgress: $<HTMLSpanElement>("#review-progress"),
  reviewBody: $<HTMLDivElement>("#review-body"),
  reviewNote: $<HTMLDivElement>("#review-note"),
  reviewQuestion: $<HTMLDivElement>("#review-question"),
  reviewAnswer: $<HTMLDivElement>("#review-answer"),
  reviewShow: $<HTMLButtonElement>("#review-show"),
  reviewRates: $<HTMLDivElement>("#review-rates"),
  reviewDone: $<HTMLDivElement>("#review-done"),
  reviewSummary: $<HTMLParagraphElement>("#review-summary"),
  closeReview: $<HTMLButtonElement>("#close-review"),
  reviewCloseDone: $<HTMLButtonElement>("#review-close-done"),
  workspace: $<HTMLElement>("#workspace"),
  sidebar: $<HTMLElement>("#sidebar"),
  sidebarToggle: $<HTMLButtonElement>("#sidebar-toggle"),
  resizerSidebar: $<HTMLElement>("#resizer-sidebar"),
  resizerList: $<HTMLElement>("#resizer-list"),
  editorBody: $<HTMLDivElement>("#editor-body"),
  editorResizer: $<HTMLElement>("#editor-resizer"),
  editorTabs: $<HTMLDivElement>("#editor-tabs"),
  paneWrite: $<HTMLButtonElement>("#pane-write"),
  panePreview: $<HTMLButtonElement>("#pane-preview"),
  modeSplit: $<HTMLButtonElement>("#mode-split"),
  modeTabs: $<HTMLButtonElement>("#mode-tabs"),
  updateBar: $<HTMLDivElement>("#update-bar"),
  updateReload: $<HTMLButtonElement>("#update-reload"),
  toast: $<HTMLDivElement>("#toast"),
};

let notes: Note[] = [];
let cards: Card[] = [];
let currentId: string | null = null;
let query = "";
let activeTag: string | null = null;
let saveTimer: number | undefined;
let toastTimer: number | undefined;
let graphCleanup: (() => void) | null = null;

let reviewQueue: string[] = [];
let reviewCurrent: Card | null = null;
let reviewsToday = 0;
let sessionReviewed = 0;
let installPrompt: BeforeInstallPromptEvent | null = null;
let updateSW: ((reloadPage?: boolean) => Promise<void>) | null = null;

const SIDEBAR_RAIL = 52;
let sidebarWidth = 240;
let listWidth = 330;
let writePct = 50;
let sidebarCollapsed = false;
let editorMode: "split" | "tabs" = "split";
let editorPane: "write" | "preview" = "write";

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const dateKey = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const current = (): Note | null => notes.find((n) => n.id === currentId) ?? null;

const sorted = (): Note[] => [...notes].sort((a, b) => b.updatedAt - a.updatedAt);

const fmtDate = (ts: number): string =>
  new Intl.DateTimeFormat("id-ID", { day: "2-digit", month: "short" }).format(ts);

const allTags = (): [string, number][] => {
  const counts = new Map<string, number>();
  for (const note of notes) {
    for (const tag of note.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
};

const filtered = (): Note[] => {
  const q = query.trim().toLowerCase();
  return sorted().filter((n) => {
    if (activeTag && !n.tags.includes(activeTag)) return false;
    if (!q) return true;
    return (
      n.title.toLowerCase().includes(q) ||
      n.content.toLowerCase().includes(q) ||
      n.tags.some((t) => t.toLowerCase().includes(q))
    );
  });
};

function toast(message: string): void {
  els.toast.textContent = message;
  els.toast.classList.add("show");
  if (toastTimer !== undefined) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => els.toast.classList.remove("show"), 2800);
}

// ---------- layout: sidebar, resizer, mode editor ----------

function applySidebarCollapsed(collapsed: boolean, persist = true): void {
  sidebarCollapsed = collapsed;
  els.sidebar.classList.toggle("collapsed", collapsed);
  els.sidebarToggle.title = collapsed ? "Buka braindump" : "Minimize braindump";
  els.sidebarToggle.setAttribute("aria-label", els.sidebarToggle.title);
  els.resizerSidebar.classList.toggle("disabled", collapsed);
  document.documentElement.style.setProperty(
    "--sidebar-w",
    `${collapsed ? SIDEBAR_RAIL : sidebarWidth}px`,
  );
  if (persist) void setMeta("ui:sidebar-collapsed", collapsed ? "1" : "0");
}

function applyEditorMode(mode: "split" | "tabs", persist = true): void {
  editorMode = mode;
  const isTabs = mode === "tabs";
  els.editorBody.classList.toggle("mode-tabs", isTabs);
  els.editorBody.classList.toggle("mode-split", !isTabs);
  els.editorTabs.classList.toggle("hidden", !isTabs);
  els.modeSplit.classList.toggle("active", !isTabs);
  els.modeTabs.classList.toggle("active", isTabs);
  applyEditorPane(editorPane, false);
  if (persist) void setMeta("ui:editor-mode", mode);
}

function applyEditorPane(pane: "write" | "preview", persist = true): void {
  editorPane = pane;
  els.editorBody.classList.toggle("show-write", pane === "write");
  els.editorBody.classList.toggle("show-preview", pane === "preview");
  els.paneWrite.classList.toggle("active", pane === "write");
  els.panePreview.classList.toggle("active", pane === "preview");
  if (persist) void setMeta("ui:editor-pane", pane);
}

interface ResizerOptions {
  min: number;
  max: number;
  value: number;
  defaultValue: number;
  onResize: (value: number) => void;
  onCommit: (value: number) => void;
  compute?: (startValue: number, deltaX: number) => number;
  isDisabled?: () => boolean;
}

function bindResizer(handle: HTMLElement, opts: ResizerOptions): void {
  let value = opts.value;

  const set = (next: number, commit = false): void => {
    value = Math.min(opts.max, Math.max(opts.min, Math.round(next)));
    opts.onResize(value);
    if (commit) opts.onCommit(value);
  };

  handle.addEventListener("pointerdown", (e) => {
    if (opts.isDisabled?.()) return;
    e.preventDefault();
    const startX = e.clientX;
    const startValue = value;
    handle.classList.add("dragging");
    try {
      handle.setPointerCapture(e.pointerId);
    } catch {
      // pointer sintetis / tidak aktif
    }

    const onMove = (ev: PointerEvent): void => {
      const delta = ev.clientX - startX;
      set(opts.compute ? opts.compute(startValue, delta) : startValue + delta);
    };
    const onUp = (): void => {
      handle.classList.remove("dragging");
      handle.removeEventListener("pointermove", onMove);
      handle.removeEventListener("pointerup", onUp);
      opts.onCommit(value);
    };

    handle.addEventListener("pointermove", onMove);
    handle.addEventListener("pointerup", onUp);
  });

  handle.addEventListener("dblclick", () => {
    if (opts.isDisabled?.()) return;
    set(opts.defaultValue, true);
  });
}

function wireResizers(): void {
  bindResizer(els.resizerSidebar, {
    min: 190,
    max: 430,
    value: sidebarWidth,
    defaultValue: 240,
    onResize: (v) => {
      sidebarWidth = v;
      if (!sidebarCollapsed) document.documentElement.style.setProperty("--sidebar-w", `${v}px`);
    },
    onCommit: (v) => {
      sidebarWidth = v;
      void setMeta("layout:sidebar-w", String(v));
    },
    isDisabled: () => sidebarCollapsed,
  });

  bindResizer(els.resizerList, {
    min: 240,
    max: 560,
    value: listWidth,
    defaultValue: 330,
    onResize: (v) => {
      listWidth = v;
      document.documentElement.style.setProperty("--list-w", `${v}px`);
    },
    onCommit: (v) => {
      listWidth = v;
      void setMeta("layout:list-w", String(v));
    },
  });

  bindResizer(els.editorResizer, {
    min: 20,
    max: 80,
    value: writePct,
    defaultValue: 50,
    compute: (start, dx) => start + (dx / Math.max(els.editorBody.clientWidth, 1)) * 100,
    onResize: (v) => {
      writePct = v;
      document.documentElement.style.setProperty("--write-pct", `${v}%`);
    },
    onCommit: (v) => {
      writePct = v;
      void setMeta("layout:write-pct", String(v));
    },
    isDisabled: () => editorMode === "tabs",
  });
}

// ---------- render ----------

function renderList(): void {
  const items = filtered();
  els.listTitle.textContent = activeTag
    ? `#${activeTag}`
    : query
      ? `Hasil: "${query}"`
      : "Semua Catatan";

  els.noteList.innerHTML = "";
  if (items.length === 0) {
    const empty = document.createElement("div");
    empty.className = "list-empty";
    empty.textContent = "Belum ada catatan yang cocok.";
    els.noteList.append(empty);
    return;
  }

  for (const note of items) {
    const card = document.createElement("button");
    card.type = "button";
    card.className = `note-card${note.id === currentId ? " active" : ""}`;

    const excerpt =
      note.content
        .replace(/[#>*`\-[\]()]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 90) || "Kosong…";

    card.innerHTML = `
      <div class="note-card-top">
        <span class="type-dot ${note.type}" title="${note.type}"></span>
        <span class="note-title">${escapeHtml(note.title || "Tanpa judul")}</span>
        <span class="note-date">${fmtDate(note.updatedAt)}</span>
      </div>
      <div class="note-excerpt">${escapeHtml(excerpt)}</div>
      ${
        note.tags.length
          ? `<div class="note-meta">${note.tags
              .map((t) => `<span class="tag-text">#${escapeHtml(t)}</span>`)
              .join("")}</div>`
          : ""
      }
    `;
    card.addEventListener("click", () => selectNote(note.id));
    els.noteList.append(card);
  }
}

function renderTags(): void {
  const tags = allTags();
  els.tagList.innerHTML = "";
  if (tags.length === 0) {
    els.tagList.innerHTML = '<div class="muted small">Belum ada tag. Tulis #tag di catatan.</div>';
    return;
  }
  for (const [tag, count] of tags) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `tag-btn${tag === activeTag ? " active" : ""}`;
    btn.innerHTML = `<span>#${escapeHtml(tag)}</span><span class="count">${count}</span>`;
    btn.addEventListener("click", () => {
      activeTag = activeTag === tag ? null : tag;
      renderTags();
      renderList();
    });
    els.tagList.append(btn);
  }
}

function renderStats(): void {
  const links = notes.reduce((sum, n) => sum + extractWikiLinks(n.content).length, 0);
  const due = cards.filter((c) => isDue(c)).length;
  const parts = [`${notes.length} catatan`, `${links} koneksi`, `${allTags().length} tag`];
  if (cards.length > 0) parts.push(`${cards.length} kartu (${due} jatuh tempo)`);
  if (reviewsToday > 0) parts.push(`${reviewsToday} review hari ini`);
  els.stats.textContent = parts.join(" · ");
}

function renderPreview(): void {
  els.preview.innerHTML = renderMarkdown(els.content.value);

  els.preview.querySelectorAll<HTMLAnchorElement>("a.wikilink").forEach((a) => {
    a.addEventListener("click", (e) => {
      e.preventDefault();
      openWikiLink(a.dataset.wikilink ?? "");
    });
  });

  els.preview.querySelectorAll<HTMLInputElement>("input.task-list-item-checkbox").forEach((box, index) => {
    box.addEventListener("change", () => toggleTaskInSource(index, box.checked));
  });
}

/** Baris task list beserta posisi karakter status di sumber. */
function taskLines(content: string): { start: number; checked: boolean }[] {
  const out: { start: number; checked: boolean }[] = [];
  let inFence = false;
  let offset = 0;

  for (const line of content.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence;
    } else if (!inFence) {
      const match = /^((?:\s*>\s*)*\s*[-*+]\s+\[)( |x|X)(\])/.exec(line);
      if (match) {
        out.push({ start: offset + match[1].length, checked: match[2].toLowerCase() === "x" });
      }
    }
    offset += line.length + 1;
  }
  return out;
}

/** Sinkronkan checklist di preview kembali ke isi catatan. */
function toggleTaskInSource(index: number, checked: boolean): void {
  const target = taskLines(els.content.value)[index];
  if (!target) return;
  const next = `${els.content.value.slice(0, target.start)}${checked ? "x" : " "}${els.content.value.slice(target.start + 1)}`;
  els.content.value = next;
  updateCurrent({ content: next });
}

function renderBacklinks(): void {
  const note = current();
  els.backlinks.innerHTML = "";
  if (!note) return;

  const title = note.title.trim().toLowerCase();
  const refs = notes.filter(
    (other) =>
      other.id !== note.id &&
      title !== "" &&
      extractWikiLinks(other.content).some((t) => t.trim().toLowerCase() === title),
  );

  if (refs.length === 0) {
    const hint = document.createElement("div");
    hint.className = "muted small";
    hint.textContent = "Belum ada catatan yang merujuk ke sini.";
    els.backlinks.append(hint);
    return;
  }

  for (const ref of refs) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "backlink";
    btn.textContent = `↩ ${ref.title || "Tanpa judul"}`;
    btn.addEventListener("click", () => selectNote(ref.id));
    els.backlinks.append(btn);
  }
}

function renderCards(): void {
  const note = current();
  const list = note ? cards.filter((c) => c.noteId === note.id) : [];
  els.cardsCountFoot.textContent = list.length ? `· ${list.length}` : "";
  els.cardList.innerHTML = "";
  if (!note) return;

  if (list.length === 0) {
    const hint = document.createElement("div");
    hint.className = "muted small";
    hint.textContent = "Belum ada kartu. Tambahkan pertanyaan & jawaban di bawah.";
    els.cardList.append(hint);
    return;
  }

  for (const card of list) {
    const item = document.createElement("div");
    item.className = "card-item";

    const main = document.createElement("div");
    main.className = "card-item-main";
    main.innerHTML = `
      <div class="card-q">${escapeHtml(card.question)}</div>
      <div class="card-a">${escapeHtml(card.answer)}</div>
      <div class="card-due">${isDue(card) ? "jatuh tempo" : dueLabel(card.due)}</div>
    `;

    const del = document.createElement("button");
    del.type = "button";
    del.className = "btn btn-icon btn-danger card-del";
    del.title = "Hapus kartu";
    del.setAttribute("aria-label", "Hapus kartu");
    del.innerHTML = X_ICON;
    del.addEventListener("click", () => {
      void removeCard(card.id).then(() => {
        cards = cards.filter((c) => c.id !== card.id);
        renderCards();
        renderReviewButton();
        renderStats();
      });
    });

    item.append(main, del);
    els.cardList.append(item);
  }
}

function renderReviewButton(): void {
  const due = cards.filter((c) => isDue(c)).length;
  els.dueBadge.textContent = String(due);
  els.dueBadge.classList.toggle("hidden", due === 0);
}

function renderEditor(): void {
  const note = current();
  if (!note) {
    els.editor.classList.add("hidden");
    els.empty.classList.remove("hidden");
    return;
  }
  els.editor.classList.remove("hidden");
  els.empty.classList.add("hidden");
  els.title.value = note.title;
  els.type.value = note.type;
  els.tags.value = note.tags.join(", ");
  els.source.value = note.source;
  els.content.value = note.content;
  renderPreview();
  renderBacklinks();
  renderCards();
}

function renderAll(): void {
  renderList();
  renderEditor();
  renderTags();
  renderStats();
  renderReviewButton();
}

function selectNote(id: string): void {
  currentId = id;
  renderList();
  renderEditor();
}

// ---------- mutasi catatan ----------

function collectTags(): string[] {
  const explicit = els.tags.value
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
  return extractTags(els.content.value, explicit);
}

function scheduleSave(id: string): void {
  if (saveTimer !== undefined) window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    saveTimer = undefined;
    const note = notes.find((n) => n.id === id);
    if (!note) return;
    void saveNote(note).then(() => {
      renderList();
      renderTags();
      renderStats();
    });
  }, 350);
}

function updateCurrent(patch: Partial<Note>): void {
  const note = current();
  if (!note) return;
  Object.assign(note, patch);
  note.tags = collectTags();
  note.updatedAt = Date.now();
  scheduleSave(note.id);
  if (patch.content !== undefined) renderPreview();
  renderBacklinks();
}

async function flushSave(): Promise<void> {
  if (saveTimer !== undefined) {
    window.clearTimeout(saveTimer);
    saveTimer = undefined;
  }
  const note = current();
  if (!note) return;
  await saveNote(note);
  renderList();
  renderTags();
  renderStats();
}

function makeNote(partial: Partial<Note> = {}): Note {
  const now = Date.now();
  const note: Note = {
    id: uid(),
    title: partial.title ?? "",
    content: partial.content ?? "",
    tags: [],
    type: partial.type ?? "note",
    source: partial.source ?? "",
    createdAt: now,
    updatedAt: now,
  };
  note.tags = extractTags(note.content, partial.tags ?? []);
  return note;
}

async function createNote(partial: Partial<Note> = {}, focusTitle = true): Promise<void> {
  const note = makeNote(partial);
  notes.push(note);
  await saveNote(note);
  currentId = note.id;
  renderAll();
  if (focusTitle) els.title.focus();
}

async function deleteCurrent(): Promise<void> {
  const note = current();
  if (!note) return;
  const label = note.title || "catatan ini";
  if (!window.confirm(`Hapus "${label}"? Tindakan ini tidak bisa dibatalkan.`)) return;

  await removeNote(note.id);
  await removeCardsForNote(note.id);
  notes = notes.filter((n) => n.id !== note.id);
  cards = cards.filter((c) => c.noteId !== note.id);
  currentId = null;
  renderAll();
}

function openWikiLink(title: string): void {
  const target = notes.find((n) => n.title.trim().toLowerCase() === title.trim().toLowerCase());
  if (target) {
    selectNote(target.id);
  } else {
    void createNote({ title: title.trim() });
  }
}

async function braindump(): Promise<void> {
  const text = els.capture.value.trim();
  if (!text) return;
  const firstLine = text.split("\n")[0].trim();
  const title = firstLine.length > 60 ? `${firstLine.slice(0, 60)}…` : firstLine;
  els.capture.value = "";
  await createNote({ title, content: text, type: "idea" }, false);
}

// ---------- flashcards ----------

const makeCard = (noteId: string, question: string, answer: string): Card => ({
  id: uid(),
  noteId,
  question,
  answer,
  due: Date.now(),
  interval: 0,
  ease: 2.5,
  reps: 0,
  lapses: 0,
  createdAt: Date.now(),
});

async function addCard(): Promise<void> {
  const note = current();
  const question = els.cardQ.value.trim();
  const answer = els.cardA.value.trim();
  if (!note) {
    toast("Pilih atau buat catatan dulu.");
    return;
  }
  if (!question || !answer) {
    toast("Pertanyaan dan jawaban harus diisi.");
    (question ? els.cardA : els.cardQ).focus();
    return;
  }

  const card = makeCard(note.id, question, answer);
  cards.push(card);
  await saveCard(card);
  els.cardQ.value = "";
  els.cardA.value = "";
  renderCards();
  renderReviewButton();
  renderStats();
  els.cardQ.focus();
}

/** Baris `Pertanyaan :: Jawaban` (boleh diawali bullet) jadi kartu. */
function pairsFromContent(content: string): { question: string; answer: string }[] {
  const pairs: { question: string; answer: string }[] = [];
  for (const line of content.split("\n")) {
    const match = /^\s*(?:[-*]\s+)?(.+?)\s*::\s*(.+?)\s*$/.exec(line);
    if (!match) continue;
    const question = match[1].trim();
    const answer = match[2].trim();
    if (question && answer) pairs.push({ question, answer });
  }
  return pairs;
}

async function extractCardsFromNote(): Promise<void> {
  const note = current();
  if (!note) return;
  const pairs = pairsFromContent(els.content.value);
  if (pairs.length === 0) {
    toast("Tidak ada baris 'Pertanyaan :: Jawaban' di catatan ini.");
    return;
  }

  let added = 0;
  for (const pair of pairs) {
    const exists = cards.some(
      (c) => c.noteId === note.id && c.question === pair.question && c.answer === pair.answer,
    );
    if (exists) continue;
    const card = makeCard(note.id, pair.question, pair.answer);
    cards.push(card);
    await saveCard(card);
    added++;
  }

  renderCards();
  renderReviewButton();
  renderStats();
  toast(added > 0 ? `${added} kartu ditambahkan dari catatan.` : "Semua baris sudah punya kartu.");
}

function showFoot(which: "backlinks" | "cards"): void {
  const showCards = which === "cards";
  els.footBacklinks.classList.toggle("hidden", showCards);
  els.footCards.classList.toggle("hidden", !showCards);
  els.tabBacklinks.classList.toggle("active", !showCards);
  els.tabCards.classList.toggle("active", showCards);
}

function openReview(): void {
  const due = cards.filter((c) => isDue(c)).sort((a, b) => a.due - b.due);
  if (due.length === 0) {
    toast("Tidak ada kartu yang jatuh tempo.");
    return;
  }
  reviewQueue = due.map((c) => c.id);
  reviewCurrent = null;
  sessionReviewed = 0;
  els.reviewView.classList.remove("hidden");
  els.reviewBody.classList.remove("hidden");
  els.reviewDone.classList.add("hidden");
  showNextCard();
}

function closeReview(): void {
  els.reviewView.classList.add("hidden");
  reviewQueue = [];
  reviewCurrent = null;
}

function finishReview(): void {
  reviewCurrent = null;
  els.reviewProgress.textContent = "";
  els.reviewBody.classList.add("hidden");
  els.reviewDone.classList.remove("hidden");
  const due = cards.filter((c) => isDue(c)).length;
  els.reviewSummary.textContent = `${sessionReviewed} kartu direview di sesi ini · ${due} masih jatuh tempo.`;
  renderReviewButton();
}

function showNextCard(): void {
  const id = reviewQueue.shift();
  const card = id ? cards.find((c) => c.id === id) : null;
  if (!card) {
    finishReview();
    return;
  }

  reviewCurrent = card;
  const note = notes.find((n) => n.id === card.noteId);
  els.reviewNote.textContent = note ? `Dari: ${note.title || "Tanpa judul"}` : "Catatan sudah dihapus";
  els.reviewQuestion.textContent = card.question;
  els.reviewAnswer.textContent = card.answer;
  els.reviewAnswer.classList.add("hidden");
  els.reviewShow.classList.remove("hidden");
  els.reviewRates.classList.add("hidden");
  els.reviewProgress.textContent = `${reviewQueue.length + 1} kartu tersisa`;
}

function revealAnswer(): void {
  if (!reviewCurrent) return;
  els.reviewAnswer.classList.remove("hidden");
  els.reviewShow.classList.add("hidden");
  els.reviewRates.classList.remove("hidden");

  for (const btn of els.reviewRates.querySelectorAll<HTMLButtonElement>("button[data-rate]")) {
    const rating = (btn.dataset.rate ?? "good") as Rating;
    const label = btn.querySelector("small");
    if (!label) continue;
    const days = nextInterval(reviewCurrent, rating);
    label.textContent = rating === "again" ? "10 mnt" : days === 1 ? "1 hari" : `${days} hari`;
  }
}

async function rateCard(rating: Rating): Promise<void> {
  if (!reviewCurrent) return;
  const updated = schedule(reviewCurrent, rating);
  const index = cards.findIndex((c) => c.id === updated.id);
  if (index >= 0) cards[index] = updated;
  await saveCard(updated);

  reviewsToday++;
  sessionReviewed++;
  void setMeta(`reviews:${dateKey()}`, String(reviewsToday));

  if (rating === "again") reviewQueue.push(updated.id);
  renderReviewButton();
  renderStats();
  showNextCard();
}

// ---------- export / import ----------

function download(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const dateStamp = (): string => new Date().toISOString().slice(0, 10);

function exportMarkdown(): void {
  const md = sorted()
    .map(
      (n) =>
        `# ${n.title || "Tanpa judul"}\n\n${n.tags.map((t) => `#${t}`).join(" ")}${
          n.source ? `\n\nSumber: ${n.source}` : ""
        }\n\n${n.content}\n\n---\n`,
    )
    .join("\n");
  download(`hikari-${dateStamp()}.md`, md, "text/markdown");
}

function exportJson(): void {
  download(
    `hikari-backup-${dateStamp()}.json`,
    JSON.stringify({ notes, cards }, null, 2),
    "application/json",
  );
}

async function importJson(file: File): Promise<void> {
  const parsed: unknown = JSON.parse(await file.text());
  const payload = Array.isArray(parsed) ? { notes: parsed, cards: [] } : (parsed as { notes?: unknown; cards?: unknown });
  if (!Array.isArray(payload.notes)) throw new Error("File bukan backup Hikari.");

  let imported = 0;
  for (const raw of payload.notes as Partial<Note>[]) {
    if (!raw || typeof raw.content !== "string") continue;
    const note: Note = makeNote({
      title: raw.title ?? "",
      content: raw.content,
      tags: raw.tags ?? [],
      type: raw.type ?? "note",
      source: raw.source ?? "",
    });
    note.createdAt = raw.createdAt ?? note.createdAt;
    note.updatedAt = raw.updatedAt ?? note.updatedAt;
    notes.push(note);
    await saveNote(note);
    imported++;
  }

  if (Array.isArray(payload.cards)) {
    for (const raw of payload.cards as Partial<Card>[]) {
      if (!raw || typeof raw.question !== "string" || typeof raw.answer !== "string") continue;
      const card: Card = {
        id: uid(),
        noteId: raw.noteId ?? "",
        question: raw.question,
        answer: raw.answer,
        due: raw.due ?? Date.now(),
        interval: raw.interval ?? 0,
        ease: raw.ease ?? 2.5,
        reps: raw.reps ?? 0,
        lapses: raw.lapses ?? 0,
        createdAt: raw.createdAt ?? Date.now(),
      };
      cards.push(card);
      await saveCard(card);
    }
  }

  renderAll();
  toast(`${imported} catatan berhasil di-import.`);
}

async function importMarkdownFile(file: File): Promise<void> {
  const text = await file.text();
  const fallback = file.name.replace(/\.(md|markdown|txt)$/i, "");
  const parsed = parseMarkdown(text, fallback);
  for (const item of parsed) {
    const note = makeNote({ title: item.title, content: item.content, source: item.source });
    notes.push(note);
    await saveNote(note);
  }
  renderAll();
  toast(`${parsed.length} catatan di-import dari Markdown.`);
}

// ---------- tema & graph ----------

function applyTheme(theme: string): void {
  document.documentElement.dataset.theme = theme;
}

function toggleGraph(show?: boolean): void {
  const willShow = show ?? els.graphView.classList.contains("hidden");
  if (willShow) {
    els.graphView.classList.remove("hidden");
    graphCleanup = createGraph(els.graphCanvas, notes, (id) => {
      toggleGraph(false);
      selectNote(id);
    });
  } else {
    graphCleanup?.();
    graphCleanup = null;
    els.graphView.classList.add("hidden");
  }
}

// ---------- events ----------

function wireEvents(): void {
  els.search.addEventListener("input", () => {
    query = els.search.value;
    renderList();
  });
  els.search.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      const first = filtered()[0];
      if (first) {
        selectNote(first.id);
        els.search.blur();
      }
    }
  });

  els.newNote.addEventListener("click", () => void createNote());
  els.emptyNew.addEventListener("click", () => void createNote());
  els.captureBtn.addEventListener("click", () => void braindump());

  els.title.addEventListener("input", () => updateCurrent({ title: els.title.value }));
  els.type.addEventListener("change", () =>
    updateCurrent({ type: els.type.value as NoteType }),
  );
  els.tags.addEventListener("input", () => updateCurrent({ tags: collectTags() }));
  els.source.addEventListener("input", () => updateCurrent({ source: els.source.value }));
  els.content.addEventListener("input", () => updateCurrent({ content: els.content.value }));
  els.deleteBtn.addEventListener("click", () => void deleteCurrent());

  els.tabBacklinks.addEventListener("click", () => showFoot("backlinks"));
  els.tabCards.addEventListener("click", () => showFoot("cards"));
  els.cardAdd.addEventListener("click", () => void addCard());
  els.cardExtract.addEventListener("click", () => void extractCardsFromNote());
  els.cardQ.addEventListener("keydown", (e) => {
    if (e.key === "Enter") void addCard();
  });
  els.cardA.addEventListener("keydown", (e) => {
    if (e.key === "Enter") void addCard();
  });

  els.sidebarToggle.addEventListener("click", () => applySidebarCollapsed(!sidebarCollapsed));
  els.modeSplit.addEventListener("click", () => applyEditorMode("split"));
  els.modeTabs.addEventListener("click", () => applyEditorMode("tabs"));
  els.paneWrite.addEventListener("click", () => applyEditorPane("write"));
  els.panePreview.addEventListener("click", () => applyEditorPane("preview"));

  els.review.addEventListener("click", openReview);
  els.reviewShow.addEventListener("click", revealAnswer);
  els.reviewRates.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-rate]");
    if (!btn) return;
    void rateCard((btn.dataset.rate ?? "good") as Rating);
  });
  els.closeReview.addEventListener("click", closeReview);
  els.reviewCloseDone.addEventListener("click", closeReview);
  els.reviewView.addEventListener("click", (e) => {
    if (e.target === els.reviewView) closeReview();
  });

  els.theme.addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    applyTheme(next);
    void setMeta("theme", next);
  });

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    installPrompt = e as BeforeInstallPromptEvent;
    els.install.classList.remove("hidden");
  });
  window.addEventListener("appinstalled", () => {
    installPrompt = null;
    els.install.classList.add("hidden");
    toast("Hikari terpasang. Buka dari menu Start atau home screen.");
  });
  els.install.addEventListener("click", async () => {
    if (!installPrompt) return;
    const prompt = installPrompt;
    installPrompt = null;
    await prompt.prompt();
    const choice = await prompt.userChoice;
    if (choice.outcome === "accepted") els.install.classList.add("hidden");
  });

  els.toggleGraph.addEventListener("click", () => toggleGraph());
  els.closeGraph.addEventListener("click", () => toggleGraph(false));

  els.exportBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    els.exportMenu.classList.toggle("hidden");
  });
  document.addEventListener("click", () => els.exportMenu.classList.add("hidden"));
  els.exportMenu.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-action]");
    if (!btn) return;
    els.exportMenu.classList.add("hidden");
    switch (btn.dataset.action) {
      case "md":
        exportMarkdown();
        break;
      case "json":
        exportJson();
        break;
      case "import-md":
        els.importMdFile.click();
        break;
      case "import":
        els.importFile.click();
        break;
    }
  });

  els.importFile.addEventListener("change", () => {
    const file = els.importFile.files?.[0];
    if (!file) return;
    void importJson(file)
      .catch((err: unknown) => toast(`Gagal import: ${(err as Error).message}`))
      .finally(() => {
        els.importFile.value = "";
      });
  });

  els.importMdFile.addEventListener("change", () => {
    const file = els.importMdFile.files?.[0];
    if (!file) return;
    void importMarkdownFile(file)
      .catch((err: unknown) => toast(`Gagal import: ${(err as Error).message}`))
      .finally(() => {
        els.importMdFile.value = "";
      });
  });

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!els.reviewView.classList.contains("hidden")) closeReview();
      else if (!els.graphView.classList.contains("hidden")) toggleGraph(false);
      else els.exportMenu.classList.add("hidden");
      return;
    }

    const mod = e.ctrlKey || e.metaKey;
    if (!mod) return;
    const key = e.key.toLowerCase();

    if (key === "k" || key === "p") {
      e.preventDefault();
      els.search.focus();
      els.search.select();
    } else if (key === "n") {
      e.preventDefault();
      void createNote();
    } else if (e.key === "Enter" && document.activeElement === els.capture) {
      e.preventDefault();
      void braindump();
    } else if (key === "s") {
      e.preventDefault();
      void flushSave();
    }
  });
}

async function init(): Promise<void> {
  const [loadedNotes, loadedCards] = await Promise.all([loadNotes(), loadCards()]);
  notes = loadedNotes;
  cards = loadedCards;
  for (const note of notes) {
    note.tags = extractTags(note.content, note.tags ?? []);
  }

  const [theme, savedReviews, sidebarMeta, listMeta, collapsedMeta, modeMeta, paneMeta, writeMeta] =
    await Promise.all([
      getMeta("theme"),
      getMeta(`reviews:${dateKey()}`),
      getMeta("layout:sidebar-w"),
      getMeta("layout:list-w"),
      getMeta("ui:sidebar-collapsed"),
      getMeta("ui:editor-mode"),
      getMeta("ui:editor-pane"),
      getMeta("layout:write-pct"),
    ]);

  applyTheme(theme ?? "dark");
  reviewsToday = savedReviews ? Number(savedReviews) || 0 : 0;

  sidebarWidth = Number(sidebarMeta) || 240;
  listWidth = Number(listMeta) || 330;
  writePct = Number(writeMeta) || 50;

  document.documentElement.style.setProperty("--sidebar-w", `${sidebarWidth}px`);
  document.documentElement.style.setProperty("--list-w", `${listWidth}px`);
  document.documentElement.style.setProperty("--write-pct", `${writePct}%`);

  applySidebarCollapsed(collapsedMeta === "1", false);
  applyEditorMode(modeMeta === "tabs" ? "tabs" : "split", false);
  applyEditorPane(paneMeta === "preview" ? "preview" : "write", false);

  wireEvents();
  wireResizers();

  if (notes.length > 0) currentId = sorted()[0].id;
  renderAll();

  // PWA: tawarkan reload saat ada versi baru, supaya sesi lama tidak tertahan.
  updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      els.updateBar.classList.remove("hidden");
    },
    onOfflineReady() {
      toast("Hikari siap dipakai offline.");
    },
    onRegisteredSW(_url, registration) {
      if (!registration) return;
      window.setInterval(() => void registration.update(), 60 * 60 * 1000);
    },
  });

  els.updateReload.addEventListener("click", () => {
    void flushSave().finally(() => void updateSW?.(true));
  });
}

void init();

import type { Card, Note } from "./types";

const DB_NAME = "hikari";
const DB_VERSION = 2;

let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains("notes")) {
          db.createObjectStore("notes", { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains("cards")) {
          db.createObjectStore("cards", { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains("meta")) {
          db.createObjectStore("meta");
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

async function run<T>(
  store: string,
  mode: IDBTransactionMode,
  action: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = action(tx.objectStore(store));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadNotes(): Promise<Note[]> {
  return (await run<Note[]>("notes", "readonly", (s) => s.getAll())) ?? [];
}

export async function saveNote(note: Note): Promise<void> {
  await run("notes", "readwrite", (s) => s.put(note));
}

export async function removeNote(id: string): Promise<void> {
  await run("notes", "readwrite", (s) => s.delete(id));
}

export async function loadCards(): Promise<Card[]> {
  return (await run<Card[]>("cards", "readonly", (s) => s.getAll())) ?? [];
}

export async function saveCard(card: Card): Promise<void> {
  await run("cards", "readwrite", (s) => s.put(card));
}

export async function removeCard(id: string): Promise<void> {
  await run("cards", "readwrite", (s) => s.delete(id));
}

export async function removeCardsForNote(noteId: string): Promise<void> {
  const cards = await loadCards();
  await Promise.all(cards.filter((c) => c.noteId === noteId).map((c) => removeCard(c.id)));
}

export async function getMeta(key: string): Promise<string | null> {
  const value = await run<string | undefined>("meta", "readonly", (s) => s.get(key));
  return value ?? null;
}

export async function setMeta(key: string, value: string): Promise<void> {
  await run("meta", "readwrite", (s) => s.put(value, key));
}

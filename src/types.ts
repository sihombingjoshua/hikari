export type NoteType = "note" | "idea" | "research" | "source";

export interface Note {
  id: string;
  title: string;
  content: string;
  tags: string[];
  type: NoteType;
  source: string;
  createdAt: number;
  updatedAt: number;
}

export interface Card {
  id: string;
  noteId: string;
  question: string;
  answer: string;
  /** Timestamp kapan kartu berikutnya jatuh tempo. */
  due: number;
  /** Interval terakhir dalam hari (0 = baru / ulangi). */
  interval: number;
  ease: number;
  reps: number;
  lapses: number;
  createdAt: number;
}

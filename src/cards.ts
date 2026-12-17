import type { Card } from "./types";

export const DAY = 24 * 60 * 60 * 1000;

export type Rating = "again" | "hard" | "good" | "easy";

export const isDue = (card: Card, now = Date.now()): boolean => card.due <= now;

/** Perkiraan interval (hari) berikutnya untuk sebuah rating. */
export function nextInterval(card: Card, rating: Rating): number {
  if (rating === "again") return 0;
  const reps = card.reps + 1;
  if (reps === 1) return rating === "easy" ? 3 : 1;
  if (reps === 2) return rating === "hard" ? 3 : rating === "easy" ? 7 : 4;
  const factor =
    rating === "hard" ? 1.2 : rating === "easy" ? Math.max(1.3, card.ease * 1.3) : Math.max(1.15, card.ease);
  return Math.max(1, Math.round(Math.max(card.interval, 1) * factor));
}

/**
 * Penjadwalan ringan bergaya SM-2:
 * - "again" mengulang kartu ~10 menit lagi dan menurunkan ease.
 * - rating lain menaikkan interval & ease secara bertahap.
 */
export function schedule(card: Card, rating: Rating, now = Date.now()): Card {
  const interval = nextInterval(card, rating);
  const ease =
    rating === "again"
      ? Math.max(1.3, card.ease - 0.2)
      : Math.min(3, card.ease + (rating === "hard" ? -0.05 : rating === "easy" ? 0.1 : 0.02));
  const due = rating === "again" ? now + 10 * 60 * 1000 : now + Math.max(interval, 1) * DAY;

  return {
    ...card,
    interval,
    ease,
    reps: rating === "again" ? 0 : card.reps + 1,
    lapses: card.lapses + (rating === "again" ? 1 : 0),
    due,
  };
}

/** Label singkat kapan kartu berikutnya muncul. */
export function dueLabel(ts: number, now = Date.now()): string {
  const diff = ts - now;
  if (diff <= 0) return "jatuh tempo";
  if (diff < DAY) {
    if (diff < 60 * 60 * 1000) {
      const mins = Math.max(1, Math.round(diff / (60 * 1000)));
      return `${mins} mnt lagi`;
    }
    const hours = Math.max(1, Math.round(diff / (60 * 60 * 1000)));
    return `${hours} jam lagi`;
  }
  const days = Math.ceil(diff / DAY);
  return days === 1 ? "besok" : `${days} hari lagi`;
}

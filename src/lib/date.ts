import { accountDate, getAccountTimeZone } from "./account-time-zone";

/** Day-level date helpers shared by the todo board and calendar. */

/**
 * Format a Date as a local yyyy-mm-dd string. Using local components (not
 * toISOString, which is UTC) keeps due dates aligned with calendar cells and
 * the native date input regardless of the user's timezone.
 */
export function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function todayIso(): string {
  return accountDate();
}

/** Short Vietnamese label like "12 Th6" for chips and calendar cells. */
export function formatShortDate(iso: string): string {
  if (!iso) return "";
  if (isNaN(new Date(iso).getTime())) return "";
  const d = new Date(accountDate(iso) + "T00:00:00");
  return `${d.getDate()} Th${d.getMonth() + 1}`;
}

/** Relative urgency used to colour due-date chips. */
export function dueState(iso: string): "none" | "overdue" | "today" | "upcoming" {
  if (!iso) return "none";
  const dateOnly = accountDate(iso);
  const today = todayIso();
  if (dateOnly < today) return "overdue";
  if (dateOnly === today) return "today";
  return "upcoming";
}

/** Returns true if a given due date string is overdue by at least `days` days compared to today. */
export function isOverdueByDays(iso: string, days: number = 3, today = todayIso(), timeZone = getAccountTimeZone()): boolean {
  if (!iso) return false;
  const dateOnly = accountDate(iso, timeZone);
  if (dateOnly >= today) return false;

  const todayMs = new Date(`${today}T00:00:00Z`).getTime();
  const dueMs = new Date(`${dateOnly}T00:00:00Z`).getTime();
  const diffDays = Math.round((todayMs - dueMs) / (24 * 60 * 60 * 1000));
  return diffDays >= days;
}

/** Compare two ISO date strings ascending. Empty dates sort last. */
export function compareDatesAsc(a?: string | null, b?: string | null): number {
  const strA = a ?? "";
  const strB = b ?? "";

  if (strA && strB) {
    const timeA = new Date(strA.includes("T") ? strA : `${strA}T00:00:00`).getTime();
    const timeB = new Date(strB.includes("T") ? strB : `${strB}T00:00:00`).getTime();
    if (!isNaN(timeA) && !isNaN(timeB)) {
      if (timeA !== timeB) return timeA - timeB;
    } else if (strA !== strB) {
      return strA.localeCompare(strB);
    }
    return 0;
  }
  if (strA && !strB) return -1;
  if (!strA && strB) return 1;
  return 0;
}

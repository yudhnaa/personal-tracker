import type { ReminderSettingsPatch } from "../notifications/reminder-settings";
import { toIsoDate, todayIso } from "../../lib/date";
import { apiJson } from "../../lib/api-client";
import { useApiState } from "../../lib/use-api-state";

export type Habit = {
  id: string;
  name: string;
  /** ISO dates (yyyy-mm-dd) on which the habit was completed. */
  done: string[];
};

/** Habit store: add / remove / toggle today's completion. */
export function useHabits() {
  const { data: habits, setData: setHabits, commit, reload } = useApiState<Habit[]>(
    "/api/v1/habits",
    [],
  );

  async function addHabit(name: string, reminderSettings?: ReminderSettingsPatch): Promise<Habit | null> {
    const clean = name.trim();
    if (!clean) return null;
    try {
      const existingIds = new Set(habits.map((habit) => habit.id));
      const next = await commit(
        apiJson<Habit[]>("/api/v1/habits", {
          method: "POST",
          body: JSON.stringify({ name: clean, ...(reminderSettings ? { reminderSettings } : {}) }),
        }),
      );
      setHabits(next);
      return next.find((habit) => !existingIds.has(habit.id)) ?? null;
    } catch {
      return null;
    }
  }

  function removeHabit(id: string) {
    setHabits((prev) => prev.filter((h) => h.id !== id));
    void commit(apiJson<Habit[]>(`/api/v1/habits/${id}`, { method: "DELETE" }), async () => {
      await reload();
    })
      .then((next) => setHabits(next))
      .catch(() => undefined);
  }

  function toggleToday(id: string) {
    const t = todayIso();
    setHabits((prev) =>
      prev.map((h) =>
        h.id === id
          ? {
              ...h,
              done: h.done.includes(t)
                ? h.done.filter((d) => d !== t)
                : [...h.done, t],
            }
          : h,
      ),
    );
    void commit(apiJson<Habit[]>(`/api/v1/habits/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ date: t }),
    }), async () => {
      await reload();
    })
      .then((next) => setHabits(next))
      .catch(() => undefined);
  }

  return { habits, addHabit, removeHabit, toggleToday };
}

function shiftIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return toIsoDate(d);
}

/** Consecutive completed days ending today (or yesterday if today isn't done). */
export function currentStreak(done: string[]): number {
  const set = new Set(done);
  let offset = set.has(shiftIso(0)) ? 0 : -1;
  let streak = 0;
  while (set.has(shiftIso(offset))) {
    streak++;
    offset--;
  }
  return streak;
}

/** The last 7 days (oldest → newest) with completion + today flags. */
export function last7Days(
  done: string[],
): Array<{ iso: string; done: boolean; isToday: boolean }> {
  const set = new Set(done);
  const today = todayIso();
  return Array.from({ length: 7 }, (_, i) => {
    const iso = shiftIso(i - 6);
    return { iso, done: set.has(iso), isToday: iso === today };
  });
}

/** Current calendar week (Monday to Sunday) with configurable weekday labels */
export function currentWeekDays(
  done: string[],
  labels?: string[],
): Array<{ letter: string; iso: string; done: boolean; isToday: boolean }> {
  const set = new Set(done);
  const now = new Date();
  const day = now.getDay(); // 0 is Sunday, 1 is Monday...
  const diffToMonday = (day + 6) % 7;
  const monday = new Date(now);
  monday.setDate(now.getDate() - diffToMonday);

  const letters = labels ?? ["M", "T", "W", "T", "F", "S", "S"];
  const today = todayIso();

  return letters.map((letter, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    const iso = toIsoDate(d);
    return {
      letter,
      iso,
      done: set.has(iso),
      isToday: iso === today,
    };
  });
}

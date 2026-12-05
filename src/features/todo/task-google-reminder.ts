import type { GoogleCalendarEventReminders } from "../google-calendar/types";

/** Task payloads retain Google's native event JSON, including metadata we do not edit. */
export function taskGoogleReminder(payload?: Record<string, unknown>): GoogleCalendarEventReminders | null {
  const reminders = payload?.reminders;
  if (!reminders || typeof reminders !== "object") return null;
  const value = reminders as Record<string, unknown>;
  if (value.useDefault === true) return { useDefault: true };
  const overrides = Array.isArray(value.overrides) ? value.overrides : [];
  const popup = overrides.find((item): item is Record<string, unknown> =>
    !!item && typeof item === "object" && item.method === "popup" &&
    typeof item.minutes === "number" && Number.isInteger(item.minutes) && item.minutes >= 0,
  );
  return { useDefault: false, minutes: popup ? popup.minutes as number : null };
}

export function withTaskGoogleReminder(
  payload: Record<string, unknown> | undefined,
  reminder: GoogleCalendarEventReminders,
): Record<string, unknown> {
  return {
    ...payload,
    reminders: reminder.useDefault
      ? { useDefault: true }
      : {
          useDefault: false,
          overrides: reminder.minutes == null ? [] : [{ method: "popup", minutes: reminder.minutes }],
        },
  };
}

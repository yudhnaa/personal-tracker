import type { GoogleCalendarListItem } from "./types";

const RECENT_GOOGLE_CALENDAR_KEY = "personal_tracker_recent_google_calendar";

type StoredCalendarSelection = {
  connectionId: string;
  calendarId: string;
};

export function preferredGoogleCalendar(
  calendars: GoogleCalendarListItem[],
): GoogleCalendarListItem | null {
  const available = calendars.filter((calendar) => calendar.selected);
  const recent = readRecentGoogleCalendar();
  if (recent) {
    const match = available.find(
      (calendar) =>
        calendar.connectionId === recent.connectionId && calendar.id === recent.calendarId,
    );
    if (match) return match;
  }
  return available.find((calendar) => calendar.primary) ?? available[0] ?? null;
}

export function rememberGoogleCalendar(calendar: GoogleCalendarListItem) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      RECENT_GOOGLE_CALENDAR_KEY,
      JSON.stringify({ connectionId: calendar.connectionId, calendarId: calendar.id }),
    );
  } catch {
    // Calendar selection must still succeed when browser storage is unavailable.
  }
}

function readRecentGoogleCalendar(): StoredCalendarSelection | null {
  if (typeof window === "undefined") return null;
  try {
    const value = JSON.parse(window.localStorage.getItem(RECENT_GOOGLE_CALENDAR_KEY) ?? "null");
    return value
      && typeof value.connectionId === "string"
      && typeof value.calendarId === "string"
      ? value
      : null;
  } catch {
    return null;
  }
}

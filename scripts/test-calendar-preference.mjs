import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const source = await readFile(
  new URL("../src/features/google-calendar/recent-calendar.ts", import.meta.url),
  "utf8",
);
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
});
const recentCalendar = await import(
  `data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`
);

const calendars = [
  calendar("connection-1", "team", false),
  calendar("connection-1", "primary", true),
  calendar("connection-2", "shared", false),
];

test("recent available Google calendar wins over primary and local", () => {
  const values = new Map();
  globalThis.window = localWindow(values);
  recentCalendar.rememberGoogleCalendar(calendars[2]);

  assert.equal(recentCalendar.preferredGoogleCalendar(calendars)?.id, "shared");
  delete globalThis.window;
});

test("primary Google calendar is preferred when recent is unavailable", () => {
  const values = new Map([
    ["personal_tracker_recent_google_calendar", JSON.stringify({ connectionId: "old", calendarId: "gone" })],
  ]);
  globalThis.window = localWindow(values);

  assert.equal(recentCalendar.preferredGoogleCalendar(calendars)?.id, "primary");
  delete globalThis.window;
});

test("first selected Google calendar is used before falling back to local", () => {
  globalThis.window = localWindow(new Map());
  const withoutPrimary = calendars.map((item) => ({ ...item, primary: false }));

  assert.equal(recentCalendar.preferredGoogleCalendar(withoutPrimary)?.id, "team");
  assert.equal(
    recentCalendar.preferredGoogleCalendar(withoutPrimary.map((item) => ({ ...item, selected: false }))),
    null,
  );
  delete globalThis.window;
});

test("remembering a calendar does not break selection when browser storage is blocked", () => {
  globalThis.window = {
    localStorage: {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    },
  };

  assert.doesNotThrow(() => recentCalendar.rememberGoogleCalendar(calendars[0]));
  assert.equal(recentCalendar.preferredGoogleCalendar(calendars)?.id, "primary");
  delete globalThis.window;
});

function calendar(connectionId, id, primary) {
  return {
    connectionId,
    googleAccountId: `${connectionId}-account`,
    googleEmail: `${connectionId}@example.test`,
    id,
    summary: id,
    primary,
    backgroundColor: null,
    accessRole: "owner",
    selected: true,
  };
}

function localWindow(values) {
  return {
    localStorage: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, String(value)),
    },
  };
}

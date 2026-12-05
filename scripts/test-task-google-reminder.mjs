import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const source = await readFile(new URL("../src/features/todo/task-google-reminder.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
});
const { taskGoogleReminder, withTaskGoogleReminder } = await import(
  `data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`
);

test("linked task reminder choices round-trip through Google's native event JSON", () => {
  for (const choice of [{ useDefault: true }, { useDefault: false, minutes: null },
    ...[0, 10, 15, 30, 60, 1440].map(minutes => ({ useDefault: false, minutes }))]) {
    assert.deepEqual(taskGoogleReminder(withTaskGoogleReminder(undefined, choice)), choice);
  }
});

test("changing a reminder keeps event identity, metadata and unrelated advanced fields", () => {
  const previous = { id: "event-1", etag: "v2", updated: "2026-12-05T10:00:00Z",
    attendees: [{ email: "alex@example.com" }], recurrence: ["RRULE:FREQ=WEEKLY"],
    reminders: { useDefault: true } };
  const result = withTaskGoogleReminder(previous, { useDefault: false, minutes: 30 });
  assert.deepEqual(result, { ...previous,
    reminders: { useDefault: false, overrides: [{ method: "popup", minutes: 30 }] } });
  assert.deepEqual(previous.reminders, { useDefault: true });
});

test("calendar default and no reminder remain distinct", () => {
  assert.deepEqual(withTaskGoogleReminder(undefined, { useDefault: true }), { reminders: { useDefault: true } });
  assert.deepEqual(withTaskGoogleReminder(undefined, { useDefault: false, minutes: null }),
    { reminders: { useDefault: false, overrides: [] } });
  assert.equal(taskGoogleReminder(undefined), null);
});

test("reading a synced Google payload handles popup overrides and malformed entries", () => {
  assert.deepEqual(taskGoogleReminder({ reminders: { useDefault: false, overrides: [null,
    { method: "email", minutes: 60 }, { method: "popup", minutes: -1 }, { method: "popup", minutes: 15 }] } }),
    { useDefault: false, minutes: 15 });
  assert.equal(taskGoogleReminder({ reminders: "invalid" }), null);
});

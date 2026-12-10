import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import vm from "node:vm";
import ts from "typescript";

async function importWithApiStub(relativePath) {
  const directory = await mkdtemp(join(tmpdir(), "pt-notification-test-"));
  const source = (await readFile(new URL(relativePath, import.meta.url), "utf8"))
    .replace(/from "\.\.\/\.\.\/lib\/api-client";/, 'from "./api-client.mjs";');
  const compiled = ts.transpileModule(source.replace('"../../lib/client-cache"', '"./client-cache.mjs"'), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  await Promise.all([
    writeFile(join(directory, "module.mjs"), compiled),
    writeFile(join(directory, "client-cache.mjs"), `
      export let scope = { subject: "account-a", generation: 1 };
      export function captureClientCacheScope() { return { ...scope }; }
      export function isClientCacheScopeCurrent(value) { return value.subject === scope.subject && value.generation === scope.generation; }
      export function switchAccount() { scope = { subject: "account-b", generation: 2 }; }
    `),
    writeFile(join(directory, "api-client.mjs"), `
      export class ClientSessionChangedError extends Error {}
      export let responder = null;
      export function setResponder(value) { responder = value; }
      export const calls = [];
      export let failure = null;
      export function failNext(error) { failure = error; }
      export async function apiJson(path, init) {
        calls.push({ path, init });
        if (failure) { const error = failure; failure = null; throw error; }
        return responder ? responder(path, init) : {};
      }
    `),
  ]);
  return {
    module: await import(`${pathToFileURL(join(directory, "module.mjs")).href}?${crypto.randomUUID()}`),
    api: await import(pathToFileURL(join(directory, "api-client.mjs")).href),
    cache: await import(pathToFileURL(join(directory, "client-cache.mjs")).href),
  };
}

test("approved reminder defaults and options stay aligned with the backend contract", async () => {
  const { module, api } = await importWithApiStub("../src/features/notifications/reminder-settings.ts");

  assert.deepEqual(module.defaultReminderSettings("subscription", "sub-1"), {
    itemType: "subscription", itemId: "sub-1", enabled: true,
    emailEnabled: true, pushEnabled: true, leadDays: 3,
    offsetMinutes: null, reminderTime: null, activeDays: [],
  });
  assert.equal(module.defaultReminderSettings("todo", "todo-1").offsetMinutes, 10);
  assert.equal(module.defaultReminderSettings("event", "event-1").offsetMinutes, 10);
  assert.equal(module.defaultReminderSettings("habit", "habit-1").reminderTime, "08:00");
  assert.equal(module.defaultReminderSettings("habit", "habit-1").activeDays.length, 7);
  assert.deepEqual(module.SUBSCRIPTION_LEAD_DAYS, [0, 1, 3, 7, 14, 30]);
  assert.deepEqual(module.TODO_OFFSETS, [0, 5, 10, 15, 30, 60, 1440, 10080]);

  await module.getReminderSettings("event", "google-event-1", {
    connectionId: "connection-1",
    calendarId: "primary",
    eventId: "google-event-1",
  });
  assert.equal(
    api.calls[0].path,
    "/api/v1/reminders/event/by-google-id?connectionId=connection-1&calendarId=primary&eventId=google-event-1",
  );
});

test("reminder writes survive editor closure, serialize selections, and recover after errors", async () => {
  const { module, api } = await importWithApiStub("../src/features/notifications/reminder-settings.ts");
  let release;
  api.setResponder(() => new Promise((resolve) => { release = resolve; }));
  const first = module.updateReminderSettings("todo", "task-1", { enabled: true, offsetMinutes: 10 });
  const second = module.updateReminderSettings("todo", "task-1", { enabled: false, offsetMinutes: 0 });
  await new Promise(setImmediate);
  assert.equal(api.calls.length, 1, "later selection must not overtake the first request");
  // The editor may unmount now: the shared queue must finish both writes.
  api.setResponder(null);
  release({});
  await Promise.all([first, second]);
  assert.equal(api.calls.length, 2);
  assert.deepEqual(JSON.parse(api.calls[1].init.body), { enabled: false, offsetMinutes: 0 });
  api.failNext(new Error("offline"));
  const failed = module.updateReminderSettings("todo", "task-1", { offsetMinutes: 5 });
  const recovered = module.updateReminderSettings("todo", "task-1", { offsetMinutes: 0 });
  await assert.rejects(failed, /offline/);
  await recovered;
  assert.equal(JSON.parse(api.calls.at(-1).init.body).offsetMinutes, 0);
});

test("reopening a reminder editor waits for its pending save before reading", async () => {
  const { module, api } = await importWithApiStub("../src/features/notifications/reminder-settings.ts");
  let release;
  api.setResponder(() => new Promise((resolve) => { release = resolve; }));
  const write = module.updateReminderSettings("todo", "task-1", { offsetMinutes: 0 });
  const read = module.getReminderSettings("todo", "task-1");
  await new Promise(setImmediate);
  assert.equal(api.calls.length, 1);
  api.setResponder(null);
  release({});
  await Promise.all([write, read]);
  assert.equal(api.calls.length, 2);
  assert.equal(api.calls[1].init, undefined, "the read must happen only after the write");
});

test("queued reminder writes never use a new account session", async () => {
  const { module, api, cache } = await importWithApiStub("../src/features/notifications/reminder-settings.ts");
  let release;
  api.setResponder(() => new Promise((resolve) => { release = resolve; }));
  const first = module.updateReminderSettings("todo", "task-1", { offsetMinutes: 10 });
  const queued = module.updateReminderSettings("todo", "task-1", { offsetMinutes: 0 });
  const rejected = assert.rejects(queued, api.ClientSessionChangedError);
  await new Promise(setImmediate);
  cache.switchAccount();
  release({});
  await first;
  await rejected;
  assert.equal(api.calls.length, 1);
});

test("closing reminder editor cannot cancel a selected change before dispatch", async () => {
  const source = await readFile(new URL("../src/features/notifications/reminder-settings-dialog.tsx", import.meta.url), "utf8");
  const ast = ts.createSourceFile("editor.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const component = ast.statements.find((n) => ts.isFunctionDeclaration(n) && n.name?.text === "ReminderSettingsInline");
  const handler = component.body.statements.find((n) => ts.isFunctionDeclaration(n) && n.name?.text === "changeSettings");
  const compiled = ts.transpileModule(handler.getText(ast), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const calls = [];
  const noop = () => {};
  const names = ["loading", "saveRevisionRef", "setSettings", "setErrorState", "settingsSignature", "lastPersistedRef", "saveStatus", "setSaveStatus", "updateReminderSettings", "itemType", "itemId", "reminderSettingsPatch", "connectionId", "calendarId", "eventId"];
  const change = Function(...names, compiled + ";return changeSettings;")(false, { current: 0 }, noop, noop, JSON.stringify, { current: "" }, "idle", noop, (...args) => { calls.push(args); return new Promise(() => {}); }, "todo", "task-1", (s) => ({ enabled: s.enabled, offsetMinutes: s.offsetMinutes }), null, null, null);
  change({ itemType: "todo", enabled: true, offsetMinutes: 0 });
  assert.equal(calls.length, 1, "the handler must dispatch before returning, even if the editor closes immediately");
  assert.deepEqual(calls[0][2], { enabled: true, offsetMinutes: 0 });
});

test("authenticated dashboard loads a stable account timezone without overwriting configured profiles", async () => {
  const [syncSource, appSource] = await Promise.all([
    readFile(new URL("../src/lib/use-profile-time-zone-sync.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/components/account-time-zone-provider.tsx", import.meta.url), "utf8"),
  ]);

  assert.match(syncSource, /Intl\.DateTimeFormat\(\)\.resolvedOptions\(\)\.timeZone/);
  assert.match(syncSource, /current\.initialized !== false/);
  assert.match(syncSource, /method: "PUT"/);
  assert.match(syncSource, /initializeOnly: true/);
  assert.doesNotMatch(syncSource, /Notification\.requestPermission|requestPermission\(/);
  assert.match(appSource, /useProfileTimeZoneSync\(accountId\)/);
});

test("created-item reminders persist D4 drafts and expose persistence failures", async () => {
  const { module, api } = await importWithApiStub("../src/features/notifications/reminder-settings.ts");
  const disabled = { ...module.defaultReminderSettings("todo", "new"), enabled: false, offsetMinutes: 30 };

  await module.persistCreatedReminder(disabled, "todo-created");
  assert.equal(api.calls[0].path, "/api/v1/reminders/todo/todo-created");
  assert.deepEqual(JSON.parse(api.calls[0].init.body), { enabled: false, offsetMinutes: 30 });

  const event = { ...module.defaultReminderSettings("event", "new"), offsetMinutes: 15 };
  await module.persistCreatedReminder(event, "google-event-created", {
    connectionId: "connection-1",
    calendarId: "primary",
    eventId: "google-event-created",
  });
  assert.match(api.calls[1].path, /reminders\/event\/by-google-id/);
  assert.deepEqual(JSON.parse(api.calls[1].init.body), { enabled: true, offsetMinutes: 15 });

  api.failNext(new Error("reminder unavailable"));
  await assert.rejects(() => module.persistCreatedReminder(
    module.defaultReminderSettings("subscription", "new"),
    "subscription-created",
  ), /reminder unavailable/);
});

test("one stable browser device id is registered and only that device is deactivated", async () => {
  const values = new Map();
  globalThis.window = {
    crypto: { randomUUID: () => "00000000-0000-4000-8000-000000000123" },
    localStorage: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, String(value)),
    },
  };
  const { module, api } = await importWithApiStub("../src/features/notifications/notification-device.ts");

  assert.equal(module.notificationDeviceId(), "00000000-0000-4000-8000-000000000123");
  assert.equal(module.notificationDeviceId(), "00000000-0000-4000-8000-000000000123");
  await module.registerNotificationDevice("fid-a");
  await module.deactivateCurrentNotificationDevice();

  assert.deepEqual(api.calls.map((call) => [call.path, call.init.method]), [
    ["/api/v1/notification-devices/00000000-0000-4000-8000-000000000123", "PUT"],
    ["/api/v1/notification-devices/00000000-0000-4000-8000-000000000123", "DELETE"],
  ]);
  delete globalThis.window;
});

test("Firebase integration uses FID registration and never deprecated token APIs", async () => {
  const source = await readFile(new URL("../src/features/notifications/firebase-messaging.ts", import.meta.url), "utf8");
  assert.match(source, /onRegistered/);
  assert.match(source, /register\(messaging/);
  assert.doesNotMatch(source, /\bgetToken\b|\bdeleteToken\b/);
});

test("permission request exists only in the explicit enable action", async () => {
  const source = await readFile(new URL("../src/features/notifications/use-notifications.ts", import.meta.url), "utf8");
  assert.equal((source.match(/Notification\.requestPermission\(\)/g) || []).length, 1);
  const enableStart = source.indexOf("const enablePush");
  assert.ok(enableStart >= 0);
  assert.ok(source.indexOf("Notification.requestPermission()", enableStart) > enableStart);
});

test("reminder timing controls are inline in each primary edit surface", async () => {
  const [habit, subscription, subscriptionDialog, taskDetail, reminderEditor] = await Promise.all([
    readFile(new URL("../src/features/habits/habit-card.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/features/subscriptions/subscription-card.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/features/subscriptions/subscription-dialog.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/features/todo/task-detail-dialog.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/features/notifications/reminder-settings-dialog.tsx", import.meta.url), "utf8"),
  ]);

  assert.match(habit, /data-reminder-action="always-visible"/);
  assert.match(subscription, /<PopoverTrigger asChild>/);
  assert.match(subscription, /onClick=\{onReminder\}/);
  assert.match(habit, /ReminderSettingsInline/);
  assert.match(subscriptionDialog, /ReminderSettingsInline/);
  assert.match(taskDetail, /ReminderSettingsInline/);
  assert.match(reminderEditor, /data-reminder-editor="inline"/);
  assert.match(reminderEditor, /Auto-saving/);
  assert.doesNotMatch(reminderEditor, /setTimeout\(\(\) =>/);
  assert.match(reminderEditor, /px-2\.5 py-2/);
  assert.match(reminderEditor, /h-8 w-full rounded-md px-2\.5 py-1\.5 text-xs/);
  assert.doesNotMatch(reminderEditor, /<Modal|import \{ Modal \}/);
  assert.doesNotMatch(reminderEditor, /Personal Tracker reminder|This is the default|Save reminder|Lưu nhắc nhở/);
  assert.doesNotMatch(reminderEditor, /px-3\.5 py-3\.5|min-h-5 items-center justify-end/);
  assert.doesNotMatch(`${habit}\n${subscription}\n${taskDetail}`, /ReminderSettingsDialog/);
});

test("all create surfaces submit controlled reminder choices with their creation", async () => {
  const [taskDialog, todoCard, habitCard, subscriptionDialog, subscriptionCard, fields] = await Promise.all([
    readFile(new URL("../src/features/todo/task-dialog.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/features/todo/todo-card.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/features/habits/habit-card.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/features/subscriptions/subscription-dialog.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/features/subscriptions/subscription-card.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/features/notifications/reminder-settings-dialog.tsx", import.meta.url), "utf8"),
  ]);

  assert.match(fields, /data-reminder-fields="controlled"/);
  assert.match(fields, /\{ value: "none", label: "None" \}/);
  assert.doesNotMatch(fields, /Reminder enabled|Bật nhắc nhở/);
  assert.doesNotMatch(fields, /\{vi \? "Kênh" : "Channel"\}/);
  assert.match(fields, /label=\{vi \? "Gửi trước thời gian bắt đầu\/đến hạn" : "Send before start\/due time"\}\s+hideLabel/);
  assert.match(fields, /hideLabel \? null : <p/);
  assert.match(fields, /enabled: false/);
  assert.match(fields, /At start time/);
  assert.match(fields, /minutes before start/);
  assert.doesNotMatch(fields, /At start\/due time/);
  assert.match(taskDialog, /Personal Tracker reminder/);
  assert.match(taskDialog, /Google Calendar reminder/);
  assert.match(taskDialog, /defaultReminderSettings\(defaultType === "event" \? "event" : "todo", "new"\)/);
  assert.match(habitCard, /defaultReminderSettings\("habit", "new"\)/);
  assert.match(habitCard, /habitReminderSummary\(createReminder, locale\)/);
  assert.match(habitCard, /aria-expanded=\{createReminderOpen\}/);
  assert.doesNotMatch(habitCard, />\{locale === "vi" \? "Nhắc nhở" : "Reminder"\}<\/span>/);
  assert.match(habitCard, /hidden shrink-0 items-center gap-0\.5 sm:flex/);
  assert.doesNotMatch(habitCard, /opacity-0 group-hover:opacity-100/);
  assert.doesNotMatch(habitCard, /min-h-\[170px\]/);
  assert.match(habitCard, /flex h-full min-h-0 flex-col overflow-hidden/);
  assert.match(fields, /settings\.itemType === "habit"[\s\S]*grid min-w-0 grid-cols-2 gap-1\.5/);
  assert.match(fields, /min-w-0 max-w-full overflow-hidden/);
  assert.match(fields, /aria-label=\{vi \? "Giờ nhắc" : "Reminder time"\}/);
  assert.match(subscriptionDialog, /defaultReminderSettings\("subscription", initial\?\.id \?\? "new"\)/);
  assert.doesNotMatch(`${todoCard}\n${habitCard}\n${subscriptionCard}`, /persistCreatedReminder/);
  assert.match(todoCard, /enabled: reminder.enabled, offsetMinutes: reminder.offsetMinutes/);
  assert.match(subscriptionCard, /addSubscription\(draft, reminderSettingsPatch\(reminder\)\)/);
  assert.match(habitCard, /addHabit\(draft, reminderSettingsPatch\(createReminder\)\)/);
  assert.doesNotMatch(`${taskDialog}\n${habitCard}\n${subscriptionDialog}`, /Notification\.requestPermission/);
});

test("service worker displays foreground/background messages once and constrains click navigation to this origin", async () => {
  const listeners = new Map();
  const shown = [];
  const posted = [];
  const navigated = [];
  const self = {
    location: { origin: "https://tracker.example" },
    registration: { showNotification: async (...args) => shown.push(args) },
    addEventListener: (name, listener) => listeners.set(name, listener),
  };
  const clients = {
    matchAll: async () => [{ navigate: async (url) => navigated.push(url), focus: async () => undefined }],
    openWindow: async (url) => navigated.push(url),
  };
  const source = await readFile(new URL("../public/firebase-messaging-sw.js", import.meta.url), "utf8");
  vm.runInNewContext(source, { self, clients, URL });

  let pushWork;
  listeners.get("push")({
    data: { json: () => ({ notification: { title: "Habit", body: "Stretch" }, data: { targetUrl: "/habits/1" } }) },
    waitUntil: (promise) => { pushWork = promise; },
  });
  await pushWork;
  assert.equal(shown[0][0], "Habit");
  assert.equal(shown[0][1].data.targetUrl, "/habits/1");

  clients.matchAll = async () => [{
    visibilityState: "visible",
    postMessage: (message) => posted.push(message),
  }];
  listeners.get("push")({
    data: { json: () => ({ notification: { title: "Task" } }) },
    waitUntil: (promise) => { pushWork = promise; },
  });
  await pushWork;
  assert.equal(shown.length, 2);
  assert.equal(shown[1][0], "Task");
  assert.equal(posted.length, 1);
  assert.equal(posted[0].type, "PERSONAL_TRACKER_FCM_PUSH");
  assert.equal(posted[0].payload.notification.title, "Task");

  clients.matchAll = async () => [{ navigate: async (url) => navigated.push(url), focus: async () => undefined }];
  let clickWork;
  listeners.get("notificationclick")({
    notification: { close() {}, data: { targetUrl: "https://evil.example/phish" } },
    waitUntil: (promise) => { clickWork = promise; },
  });
  await clickWork;
  assert.deepEqual(navigated, ["/dashboard"]);
});

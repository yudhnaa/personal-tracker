import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import test from "node:test";
import ts from "typescript";

const root = fileURLToPath(new URL("../", import.meta.url));
function loadModules(instant = "2026-12-09T18:30:00Z", deviceZone = "America/Los_Angeles") {
  const calls = [];
  let response = { timeZone: "Asia/Ho_Chi_Minh", initialized: true };
  class FixedDate extends Date {
    constructor(...args) { super(...(args.length ? args : [instant])); }
    static now() { return Date.parse(instant); }
  }
  const cache = new Map();
  const states = [], memos = [];
  let stateIndex = 0, memoIndex = 0;
  let accountContext = { accountId: "account-a", timeZone: deviceZone, today: "2026-12-09" };
  const react = {
    useId: () => "test-dnd",
    useState(initial) {
      const index = stateIndex++;
      if (!(index in states)) states[index] = typeof initial === "function" ? initial() : initial;
      return [states[index], (next) => { states[index] = typeof next === "function" ? next(states[index]) : next; }];
    },
    useMemo(compute, deps) {
      const index = memoIndex++;
      if (!memos[index] || deps.some((dep, i) => !Object.is(dep, memos[index].deps[i]))) {
        memos[index] = { value: compute(), deps };
      }
      return memos[index].value;
    },
  };
  const jsx = (type, props, key) => ({ type, props, key });
  const context = vm.createContext({ Date: FixedDate, Intl, Set, console });
  const load = (file) => {
    const path = resolve(root, file);
    if (cache.has(path)) return cache.get(path);
    const source = readFileSync(path, "utf8");
    const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
    const exports = {};
    cache.set(path, exports);
    const require = (name) => {
      if (name === "react") return react;
      if (name === "react/jsx-runtime") return { jsx, jsxs: jsx };
      if (name === "react-dom") return { createPortal: (element) => element };
      if (name === "@dnd-kit/core") return { useSensor: () => ({}), useSensors: () => [] };
      if (name.endsWith(".css")) return { default: {} };
      if (name.startsWith("@dnd-kit/") || name === "lucide-react") return {};
      if (name.endsWith("/locale-provider")) return { useLocale: () => "en" };
      if (name.endsWith("/account-time-zone-provider")) return { useAccountTimeZone: () => accountContext };
      if (name.endsWith("/i18n")) return { messages: { en: { features: { todo: { columns: { backlog: "Backlog", todo: "Todo", doing: "Doing", done: "Done" }, dialog: { dateTimeLabel: "Schedule", allDayLabel: "All day" } } } } } };
      if (name.endsWith("/cn")) return { cn: () => "" };
      if (name.endsWith("/api-client")) return { apiJson: async (url, init) => { calls.push({ url, init }); return response; } };
      if (name.endsWith("/use-api-state")) return {};
      if (name === "@tanstack/react-query") return { useQuery: (options) => options };
      return load(resolve(dirname(path), name + ".ts"));
    };
    vm.runInContext(`(function(require,exports){${compiled}\n})`, context, { filename: path })(require, exports);
    return exports;
  };
  const zone = load("src/lib/account-time-zone.ts");
  zone.setAccountTimeZone(deviceZone);
  return {
    zone, dates: load("src/lib/date.ts"), habits: load("src/features/habits/use-habits.ts"), profile: load("src/lib/use-profile-time-zone-sync.ts"),
    calls, setResponse: (value) => { response = value; },
    setAccountContext: (today, timeZone) => { accountContext = { ...accountContext, today, timeZone }; zone.setAccountTimeZone(timeZone); },
    renderComponent: (path, name, props) => { stateIndex = 0; memoIndex = 0; return load(path)[name](props); },
    memoResult: () => memos[0]?.value,
  };
}

function elements(node) {
  if (Array.isArray(node)) return node.flatMap(elements);
  return node?.props ? [node, ...elements(node.props.children)] : [];
}

test("all-day schedule editor preserves civil dates and uses daytime defaults when switching to timed", () => {
  const host = loadModules();
  host.zone.setAccountTimeZone("America/Los_Angeles");
  let patch;
  const props = { startAt: "2026-12-10T00:00:00Z", endAt: "2026-12-11T00:00:00Z", allDay: true, onChange: (value) => { patch = value; } };
  const nodes = elements(host.renderComponent("src/features/todo/task-schedule-fields.tsx", "TaskScheduleFields", props));
  assert.equal(nodes.find((node) => node.props["aria-label"] === "Starts date").props.value, "2026-12-10");
  nodes.find((node) => node.props.type === "checkbox").props.onChange({ target: { checked: false } });
  assert.equal(patch.startAt, "2026-12-10T17:00:00.000Z"); // 09:00 account time
  assert.equal(patch.endAt, "2026-12-11T18:00:00.000Z"); // 10:00 account time
});

test("board overdue memo refreshes for a new account day or zone with unchanged task data", () => {
  const host = loadModules();
  const task = { id: "task-a", dueDate: "", startAt: "2026-12-07T23:30:00Z", allDay: false, status: "todo", createdAt: 0 };
  const props = { byStatus: { backlog: [], todo: [task], doing: [], done: [] }, onReorder() {}, onOpen() {}, onAddTask() {} };
  const render = () => host.renderComponent("src/features/todo/kanban-board.tsx", "KanbanBoard", props);
  host.setAccountContext("2026-12-09", "UTC");
  render();
  assert.equal(host.memoResult().hiddenTasks.length, 0);
  host.setAccountContext("2026-12-10", "UTC");
  render();
  assert.equal(host.memoResult().hiddenTasks.length, 1);
  host.setAccountContext("2026-12-10", "Asia/Ho_Chi_Minh"); // task falls on Dec 8 here
  render();
  assert.equal(host.memoResult().hiddenTasks.length, 0);
});

test("account day and task urgency override device zone, without shifting date-only values", () => {
  const { zone, dates } = loadModules();
  zone.setAccountTimeZone("Asia/Ho_Chi_Minh");
  assert.equal(dates.todayIso(), "2026-12-10");
  assert.equal(dates.dueState("2026-12-09"), "overdue");
  assert.equal(dates.dueState("2026-12-09T18:30:00Z"), "today");
  assert.equal(zone.accountDate("2026-12-09"), "2026-12-09");
  assert.equal(dates.formatShortDate("2026-12-09"), "9 Th12");
});

test("Habit streak and week share the account calendar day across UTC midnight", () => {
  const { zone, habits } = loadModules();
  zone.setAccountTimeZone("Asia/Ho_Chi_Minh");
  const completed = ["2026-12-09", "2026-12-10"];
  assert.equal(habits.currentStreak(completed), 2);
  const week = habits.currentWeekDays(completed);
  assert.equal(week[0].iso, "2026-12-07");
  assert.equal(week.find((day) => day.isToday).iso, "2026-12-10");
  assert.equal(habits.last7Days(completed)[6].iso, "2026-12-10");
  zone.setAccountTimeZone("America/Los_Angeles");
  assert.equal(habits.currentStreak(completed), 1);
});

test("wall-time conversion uses account zone, rejects DST gaps and chooses earlier overlap", () => {
  const { zone } = loadModules();
  assert.equal(zone.accountDateTimeToInstant("2026-12-10", "08:00", "Asia/Ho_Chi_Minh"), "2026-12-10T01:00:00.000Z");
  assert.throws(() => zone.accountDateTimeToInstant("2026-03-08", "02:30", "America/New_York"), /does not exist/);
  assert.equal(zone.accountDateTimeToInstant("2026-11-01", "01:30", "America/New_York"), "2026-11-01T05:30:00.000Z");
  assert.equal(zone.accountDateTimeToInstant("2026-06-01", "08:15", "Asia/Kathmandu"), "2026-06-01T02:30:00.000Z");
});

test("configured profile including explicit UTC is read without any automatic write", async () => {
  const { profile, calls, setResponse } = loadModules();
  for (const value of [{ timeZone: "UTC", initialized: true }, { timeZone: "Asia/Ho_Chi_Minh", initialized: true }, { timeZone: "UTC" }]) {
    setResponse(value);
    assert.equal((await profile.syncProfileTimeZone("America/Los_Angeles")).timeZone, value.timeZone);
  }
  assert.equal(calls.length, 3);
  assert.ok(calls.every((call) => !call.init?.method));
});

test("unconfigured profile requests atomic initializeOnly and trusts the server's winning zone", async () => {
  const { profile, calls, setResponse } = loadModules();
  setResponse({ timeZone: "UTC", initialized: false });
  await profile.syncProfileTimeZone("Asia/Ho_Chi_Minh");
  assert.equal(calls.length, 2);
  assert.equal(calls[1].init.method, "PUT");
  assert.deepEqual(JSON.parse(calls[1].init.body), { timeZone: "Asia/Ho_Chi_Minh", initializeOnly: true });
  calls.length = 0;
  await profile.syncProfileTimeZone(null);
  assert.equal(calls.length, 1);
});

test("account-zone subscribers are notified and cleanup resets the fallback without stale values", () => {
  const { zone } = loadModules();
  let changes = 0;
  const unsubscribe = zone.subscribeAccountTimeZone(() => changes++);
  zone.setAccountTimeZone("Asia/Ho_Chi_Minh");
  zone.setAccountTimeZone("Asia/Ho_Chi_Minh");
  zone.setAccountTimeZone("UTC");
  assert.equal(changes, 2);
  assert.equal(zone.getAccountTimeZone(), "UTC");
  unsubscribe();
});

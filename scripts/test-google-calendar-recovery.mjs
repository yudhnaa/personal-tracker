import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";
import { QueryClient, QueryObserver } from "@tanstack/react-query";

// Run the actual hook against real query observers, with a minimal hook host.
// No DOM is needed: effects are irrelevant to query error recovery.
const source = await readFile(new URL("../src/features/google-calendar/use-google-calendar.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

function host({ retry = false } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry, retryDelay: 0, gcTime: Infinity } } });
  const states = [], observers = [], unsubscribes = [];
  let stateIndex = 0, queryIndex = 0;
  const failures = new Map();
  const requests = [];
  const scope = { subject: "account-a" };
  const react = {
    useState(initial) {
      const index = stateIndex++;
      if (!(index in states)) states[index] = typeof initial === "function" ? initial() : initial;
      return [states[index], (value) => { states[index] = typeof value === "function" ? value(states[index]) : value; }];
    },
    useMemo: (fn) => fn(),
    useCallback: (fn) => fn,
    useEffect() {},
  };
  const api = {
    ClientSessionChangedError: class extends Error {},
    accountBoundGatewayNavigationUrl: (path) => path,
    async apiJson(path, init) {
      const key = path.split("?")[0];
      requests.push({ key, method: init?.method ?? "GET" });
      if (failures.has(key)) {
        const error = failures.get(key);
        if (error.once) failures.delete(key);
        throw error;
      }
      return [];
    },
  };
  const modules = {
    react,
    "@tanstack/react-query": {
      useQueryClient: () => client,
      useQuery(options) {
        const index = queryIndex++;
        if (!observers[index]) {
          observers[index] = new QueryObserver(client, options);
          unsubscribes.push(observers[index].subscribe(() => {}));
        } else observers[index].setOptions(options);
        return observers[index].getCurrentResult();
      },
    },
    "@/lib/api-client": api,
    "@/lib/client-cache": { captureClientCacheScope: () => scope, isClientCacheScopeCurrent: () => true },
    "@/lib/serialized-mutation": { createSerializedMutationQueue: () => ({ enqueue: (fn) => fn() }) },
    "@/lib/use-api-state": { useApiState: () => ({ data: { connected: true, connections: [] }, reload: () => {}, setData() {} }) },
    "./event-mutation": { buildGoogleEventPatch: (_, patch) => patch },
  };
  const exports = {};
  new Function("require", "exports", compiled)((name) => {
    assert.ok(modules[name], `unexpected module ${name}`);
    return modules[name];
  }, exports);
  function render() { stateIndex = 0; queryIndex = 0; return exports.useGoogleCalendar(); }
  return { render, failures, requests, client, close() { unsubscribes.forEach((fn) => fn()); client.clear(); } };
}
const settle = () => new Promise((resolve) => setImmediate(resolve));

for (const query of ["calendars", "events"]) {
  test(`${query} failure clears after successful refetch`, async () => {
    const app = host();
    try {
      app.failures.set(`/api/v1/google-calendar/${query}`, new TypeError("Failed to fetch"));
      app.render().setVisibleRange({ start: "2026-12-01", end: "2026-12-31" });
      app.render();
      await settle();
      assert.equal(app.render().error, "Failed to fetch");
      app.failures.clear();
      await (query === "calendars" ? app.render().loadCalendars() : app.render().syncNow());
      assert.equal(app.render().error, null);
    } finally { app.close(); }
  });
}

test("successful calendar read does not hide a failed event sync", async () => {
  const app = host();
  try {
    app.failures.set("/api/v1/google-calendar/calendars", new Error("calendar unavailable"));
    app.failures.set("/api/v1/google-calendar/events", new Error("events unavailable"));
    app.render().setVisibleRange({ start: "2026-12-01", end: "2026-12-31" });
    app.render();
    await settle();
    assert.equal(app.render().error, "calendar unavailable");
    app.failures.delete("/api/v1/google-calendar/calendars");
    await app.render().loadCalendars();
    assert.equal(app.render().error, "events unavailable");
    app.failures.clear();
    await app.render().syncNow();
    assert.equal(app.render().error, null);
  } finally { app.close(); }
});

test("read recovery does not dismiss a failed write or retry it", async () => {
  const app = host();
  try {
    app.render();
    await settle();
    app.failures.set("/api/v1/google-calendar/events", new Error("write failed"));
    assert.equal(await app.render().createEvent({ summary: "Test" }), null);
    app.failures.clear();
    await app.render().loadCalendars();
    assert.equal(app.render().error, "write failed");
    assert.equal(app.requests.filter((request) => request.method === "POST").length, 1);
  } finally { app.close(); }
});

test("automatic retry recovers a transient network failure without retaining its message", async () => {
  const app = host({ retry: 1 });
  try {
    const failure = new TypeError("Failed to fetch");
    failure.once = true;
    app.failures.set("/api/v1/google-calendar/calendars", failure);
    app.render();
    const deadline = Date.now() + 1000;
    while (app.client.getQueryState(["/api/v1/google-calendar/calendars"])?.status !== "success") {
      assert.ok(Date.now() < deadline, "retry did not recover");
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    assert.equal(app.render().error, null);
    assert.equal(app.requests.filter((request) => request.key.endsWith("/calendars")).length, 2);
  } finally { app.close(); }
});

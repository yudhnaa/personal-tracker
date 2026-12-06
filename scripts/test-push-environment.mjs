import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const compile = source => ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
}).outputText;
const url = source => `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const environmentUrl = url(compile(await readFile(new URL("../src/features/notifications/push-environment.ts", import.meta.url), "utf8")));
const { homeScreenInstallRequired, requiresHomeScreenInstallation } = await import(environmentUrl);
const iphone = { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)", platform: "iPhone", maxTouchPoints: 5, standalone: false, hasPushApi: false };

test("iPhone tabs and iPad desktop-mode tabs receive Home Screen installation guidance", () => {
  assert.equal(homeScreenInstallRequired(iphone), true);
  assert.equal(homeScreenInstallRequired({ ...iphone, userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X)", platform: "MacIntel" }), true);
});

test("installed apps and browsers with working push APIs are never blocked by platform detection", () => {
  assert.equal(homeScreenInstallRequired({ ...iphone, standalone: true }), false);
  assert.equal(homeScreenInstallRequired({ ...iphone, hasPushApi: true }), false);
  assert.equal(homeScreenInstallRequired({ ...iphone, userAgent: "Macintosh", platform: "MacIntel", maxTouchPoints: 0 }), false);
  assert.equal(homeScreenInstallRequired({ ...iphone, userAgent: "Android", platform: "Linux armv8l" }), false);
});

function browser(callback, { legacyStandalone = false, display = false, push = false, secure = true } = {}) {
  const oldWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const oldNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "window", { configurable: true, value: {
    isSecureContext: secure,
    matchMedia: () => ({ matches: display }),
    ...(push ? { Notification: {}, PushManager: {} } : {}),
  } });
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: {
    userAgent: iphone.userAgent, platform: "iPhone", maxTouchPoints: 5,
    standalone: legacyStandalone, serviceWorker: {},
  } });
  return Promise.resolve().then(callback).finally(() => {
    if (oldWindow) Object.defineProperty(globalThis, "window", oldWindow); else delete globalThis.window;
    if (oldNavigator) Object.defineProperty(globalThis, "navigator", oldNavigator); else delete globalThis.navigator;
  });
}

test("both Apple standalone and standard display-mode installations bypass the install hint", async () => {
  await browser(() => assert.equal(requiresHomeScreenInstallation(), true));
  await browser(() => assert.equal(requiresHomeScreenInstallation(), false), { legacyStandalone: true });
  await browser(() => assert.equal(requiresHomeScreenInstallation(), false), { display: true });
  await browser(() => assert.equal(requiresHomeScreenInstallation(), false), { push: true });
});

const firebaseAppStub = url("export const getApp=()=>({}),getApps=()=>[],initializeApp=()=>({});");
const firebaseMessagingStub = url(`export async function isSupported(){globalThis.__pushSupportChecks++;return globalThis.__pushSupported;}
  export const getMessaging=()=>({}),onRegistered=()=>()=>{},onUnregistered=()=>()=>{},register=async()=>{};`);
const firebaseSource = compile((await readFile(new URL("../src/features/notifications/firebase-messaging.ts", import.meta.url), "utf8"))
  .replace('from "./push-environment"', `from "${environmentUrl}"`)
  .replace('from "firebase/app"', `from "${firebaseAppStub}"`)
  .replace('from "firebase/messaging"', `from "${firebaseMessagingStub}"`));
const { messagingAvailability } = await import(url(firebaseSource));

test("installation and HTTPS requirements are reported before Firebase support checks", async () => {
  globalThis.__pushSupportChecks = 0;
  globalThis.__pushSupported = false;
  try {
    await browser(async () => assert.equal(await messagingAvailability(), "install-required"));
    await browser(async () => assert.equal(await messagingAvailability(), "insecure"), { secure: false });
    assert.equal(globalThis.__pushSupportChecks, 0);
    await browser(async () => assert.equal(await messagingAvailability(), "unsupported"), { legacyStandalone: true });
    assert.equal(globalThis.__pushSupportChecks, 1);
  } finally {
    delete globalThis.__pushSupportChecks;
    delete globalThis.__pushSupported;
  }
});

test("notification display is owned by the worker, not a second page-level Notification constructor", async () => {
  const [messaging, hook] = await Promise.all([
    readFile(new URL("../src/features/notifications/firebase-messaging.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/features/notifications/use-notifications.ts", import.meta.url), "utf8"),
  ]);
  assert.doesNotMatch(`${messaging}\n${hook}`, /new Notification\(|showForegroundNotification/);
});

test("manifest launches a standalone dashboard and references correctly sized icons", async () => {
  const source = compile(await readFile(new URL("../app/manifest.ts", import.meta.url), "utf8"));
  const manifest = (await import(url(source))).default();
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.scope, "/");
  assert.equal(manifest.start_url, "/dashboard");
  for (const size of [192, 512]) {
    const icon = manifest.icons.find(item => item.sizes === `${size}x${size}`);
    assert.ok(icon);
    const image = await readFile(new URL(`../public${icon.src}`, import.meta.url));
    assert.equal(image.readUInt32BE(16), size);
    assert.equal(image.readUInt32BE(20), size);
  }
});

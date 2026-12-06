/* global self, clients */

self.addEventListener("push", (event) => {
  event.waitUntil(handlePush(event));
});

async function handlePush(event) {
  const payload = readPayload(event);
  const notification = payload.notification || {};
  const data = payload.data || {};
  const title = notification.title || data.title || "Personal Tracker";
  const targetUrl = sameOriginPath(
    payload.fcmOptions?.link || payload.fcm_options?.link || data.targetUrl || "/dashboard",
  );
  await self.registration.showNotification(title, {
    body: notification.body || data.body || "",
    icon: notification.icon || "/logo.png",
    tag: data.requestId || payload.messageId,
    data: { targetUrl },
  });

  // Safari requires each push to present a notification, even with a visible app.
  // Foreground pages receive the payload for UI updates, not a second notification.
  const windows = await clients.matchAll({ type: "window", includeUncontrolled: true });
  windows.filter((client) => client.visibilityState === "visible").forEach((client) => {
    client.postMessage({ type: "PERSONAL_TRACKER_FCM_PUSH", payload });
  });
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = sameOriginPath(event.notification.data?.targetUrl || "/dashboard");
  event.waitUntil((async () => {
    const windows = await clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      if ("focus" in client) {
        if ("navigate" in client) await client.navigate(targetUrl);
        return client.focus();
      }
    }
    return clients.openWindow ? clients.openWindow(targetUrl) : undefined;
  })());
});

function readPayload(event) {
  if (!event.data) return {};
  try {
    const value = event.data.json();
    return value && typeof value === "object" ? value : {};
  } catch {
    return {};
  }
}

function sameOriginPath(value) {
  try {
    const url = new URL(value, self.location.origin);
    return url.origin === self.location.origin
      ? `${url.pathname}${url.search}${url.hash}`
      : "/dashboard";
  } catch {
    return "/dashboard";
  }
}

/* global self, clients */

self.addEventListener("push", (event) => {
  event.waitUntil(handlePush(event));
});

async function handlePush(event) {
  const payload = readPayload(event);
  const windows = await clients.matchAll({ type: "window", includeUncontrolled: true });
  const visibleWindows = windows.filter((client) => client.visibilityState === "visible");
  if (visibleWindows.length > 0) {
    visibleWindows.forEach((client) => {
      client.postMessage({ type: "PERSONAL_TRACKER_FCM_PUSH", payload });
    });
    return;
  }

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

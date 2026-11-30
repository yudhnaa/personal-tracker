import { apiJson } from "../../lib/api-client";

const DEVICE_ID_KEY = "personal_tracker_notification_device_id";

export type NotificationPermissionState = "GRANTED" | "DENIED" | "PROMPT";

export function currentNotificationDeviceId(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(DEVICE_ID_KEY);
}

export function notificationDeviceId(): string {
  const current = currentNotificationDeviceId();
  if (current) return current;
  const created = window.crypto.randomUUID();
  window.localStorage.setItem(DEVICE_ID_KEY, created);
  return created;
}

export async function registerNotificationDevice(
  providerRegistration: string,
  permissionState: NotificationPermissionState = "GRANTED",
) {
  const deviceId = notificationDeviceId();
  await apiJson(`/api/v1/notification-devices/${deviceId}`, {
    method: "PUT",
    body: JSON.stringify({ providerRegistration, permissionState }),
  });
  return deviceId;
}

export async function deactivateCurrentNotificationDevice() {
  const deviceId = currentNotificationDeviceId();
  if (!deviceId) return;
  await apiJson<void>(`/api/v1/notification-devices/${deviceId}`, { method: "DELETE" });
}

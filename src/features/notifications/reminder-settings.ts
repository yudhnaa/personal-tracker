import { captureClientCacheScope, isClientCacheScopeCurrent } from "../../lib/client-cache";
import { apiJson, ClientSessionChangedError } from "../../lib/api-client";

export type ReminderItemType = "subscription" | "todo" | "event" | "habit";
export type EventReminderIdentity = {
  connectionId: string;
  calendarId: string;
  eventId: string;
};
export type ReminderDay =
  | "MONDAY"
  | "TUESDAY"
  | "WEDNESDAY"
  | "THURSDAY"
  | "FRIDAY"
  | "SATURDAY"
  | "SUNDAY";

export type ReminderSettings = {
  itemType: ReminderItemType;
  itemId: string;
  enabled: boolean;
  emailEnabled: boolean;
  pushEnabled: boolean;
  leadDays: number | null;
  offsetMinutes: number | null;
  reminderTime: string | null;
  activeDays: ReminderDay[];
};

export type ReminderSettingsPatch = Partial<Pick<
  ReminderSettings,
  | "enabled"
  | "emailEnabled"
  | "pushEnabled"
  | "leadDays"
  | "offsetMinutes"
  | "reminderTime"
  | "activeDays"
>>;

export const REMINDER_DAYS: ReminderDay[] = [
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
  "SUNDAY",
];

export const SUBSCRIPTION_LEAD_DAYS = [0, 1, 3, 7, 14, 30] as const;
export const TODO_OFFSETS = [0, 5, 10, 15, 30, 60, 1440, 10080] as const;

export function defaultReminderSettings(
  itemType: ReminderItemType,
  itemId: string,
): ReminderSettings {
  if (itemType === "subscription") {
    return {
      itemType,
      itemId,
      enabled: true,
      emailEnabled: true,
      pushEnabled: true,
      leadDays: 3,
      offsetMinutes: null,
      reminderTime: null,
      activeDays: [],
    };
  }
  if (itemType === "todo" || itemType === "event") {
    return {
      itemType,
      itemId,
      enabled: true,
      emailEnabled: false,
      pushEnabled: true,
      leadDays: null,
      offsetMinutes: 10,
      reminderTime: null,
      activeDays: [],
    };
  }
  return {
    itemType,
    itemId,
    enabled: true,
    emailEnabled: false,
    pushEnabled: true,
    leadDays: null,
    offsetMinutes: null,
    reminderTime: "08:00",
    activeDays: [...REMINDER_DAYS],
  };
}

export async function getReminderSettings(
  itemType: ReminderItemType,
  itemId: string,
  eventIdentity?: EventReminderIdentity,
) {
  const scope = captureClientCacheScope();
  const path = reminderPath(itemType, itemId, eventIdentity);
  await pendingReminderWrites.get(JSON.stringify([scope, path]));
  if (!isClientCacheScopeCurrent(scope)) throw new ClientSessionChangedError();
  return apiJson<ReminderSettings>(path);
}

const pendingReminderWrites = new Map<string, Promise<ReminderSettings>>();

export function updateReminderSettings(
  itemType: ReminderItemType,
  itemId: string,
  patch: ReminderSettingsPatch,
  eventIdentity?: EventReminderIdentity,
) {
  const scope = captureClientCacheScope();
  const path = reminderPath(itemType, itemId, eventIdentity);
  const key = JSON.stringify([scope, path]);
  const body = JSON.stringify(patch);
  const previous = pendingReminderWrites.get(key);
  const result = (previous ?? Promise.resolve()).catch(() => undefined).then(() => {
    if (!isClientCacheScopeCurrent(scope)) throw new ClientSessionChangedError();
    return apiJson<ReminderSettings>(path, { method: "PATCH", body });
  });
  pendingReminderWrites.set(key, result);
  const cleanup = () => {
    if (pendingReminderWrites.get(key) === result) pendingReminderWrites.delete(key);
  };
  void result.then(cleanup, cleanup);
  return result;
}

export async function persistCreatedReminder(
  settings: ReminderSettings,
  itemId: string,
  eventIdentity?: EventReminderIdentity,
) {
  const patch: ReminderSettingsPatch = settings.itemType === "subscription"
    ? {
        enabled: settings.enabled,
        emailEnabled: settings.emailEnabled,
        pushEnabled: settings.pushEnabled,
        leadDays: settings.leadDays,
      }
    : settings.itemType === "todo" || settings.itemType === "event"
      ? { enabled: settings.enabled, offsetMinutes: settings.offsetMinutes }
      : {
          enabled: settings.enabled,
          reminderTime: settings.reminderTime,
          activeDays: settings.activeDays,
        };
  return updateReminderSettings(settings.itemType, itemId, patch, eventIdentity);
}

function reminderPath(
  itemType: ReminderItemType,
  itemId: string,
  eventIdentity?: EventReminderIdentity,
) {
  if (itemType === "event") {
    if (!eventIdentity) throw new Error("Event reminder identity is required");
    const query = new URLSearchParams(eventIdentity);
    return `/api/v1/reminders/event/by-google-id?${query.toString()}`;
  }
  return `/api/v1/reminders/${itemType}/${encodeURIComponent(itemId)}`;
}

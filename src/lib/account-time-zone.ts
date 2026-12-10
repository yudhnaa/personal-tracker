import { datePartsInTimeZone } from "./timezone";

/** Active authenticated dashboard zone. The provider installs it before mounting feature views. */
const serverSnapshot = { accountId: null as string | null, timeZone: "UTC" };
let accountZone = serverSnapshot;
export function getAccountZoneSnapshot() { return accountZone; }
export function getServerZoneSnapshot() { return serverSnapshot; }
const listeners = new Set<() => void>();
export function subscribeAccountTimeZone(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function getAccountTimeZone() { return accountZone.timeZone; }

export function setAccountTimeZone(timeZone: string, accountId: string | null = null) {
  new Intl.DateTimeFormat("en-US", { timeZone }).format(0);
  if (accountZone.timeZone === timeZone && accountZone.accountId === accountId) return;
  accountZone = { accountId, timeZone };
  listeners.forEach((listener) => listener());
}

export function zonedParts(value: Date | string | number, timeZone = getAccountTimeZone()) {
  const date = value instanceof Date ? value : new Date(value);
  const parts = datePartsInTimeZone(date, timeZone);
  const pad = (value: number) => String(value).padStart(2, "0");
  return { date: `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`, time: `${pad(parts.hour)}:${pad(parts.minute)}`, second: pad(parts.second) };
}

export function accountDate(value: Date | string | number = new Date(), timeZone = getAccountTimeZone()) {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  return zonedParts(value, timeZone).date;
}

export function shiftDate(iso: string, days: number) {
  const date = new Date(`${iso}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Resolve wall time independently of the device zone. Reject DST gaps; choose earlier overlap. */
export function accountDateTimeToInstant(date: string, time: string, timeZone = getAccountTimeZone()) {
  const wall = Date.parse(`${date}T${time}:00Z`);
  if (!Number.isFinite(wall)) throw new Error("Invalid date or time");
  const offsets = new Set<number>();
  for (const hours of [-36, 0, 36]) {
    const sample = wall + hours * 3600000;
    const parts = zonedParts(sample, timeZone);
    offsets.add(Date.parse(`${parts.date}T${parts.time}:${parts.second}Z`) - sample);
  }
  const candidates = [...offsets].map((offset) => wall - offset).filter((instant) => {
    const parts = zonedParts(instant, timeZone);
    return parts.date === date && parts.time === time;
  }).sort((a, b) => a - b);
  if (!candidates.length) throw new Error("This local time does not exist in the account timezone. Choose another time.");
  return new Date(candidates[0]).toISOString();
}

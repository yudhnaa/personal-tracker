"use client";

import { useQuery } from "@tanstack/react-query";
import { apiJson } from "./api-client";

export const PROFILE_TIME_ZONE_URL = "/api/v1/profile/time-zone";
export type TimeZoneResponse = { timeZone: string; initialized?: boolean };

export function browserTimeZone() {
  try {
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!timeZone) return null;
    new Intl.DateTimeFormat("en-US", { timeZone }).format(new Date());
    return timeZone;
  } catch { return null; }
}

/** Only initialize an explicitly unconfigured profile. The server arbitrates concurrent devices. */
export async function syncProfileTimeZone(timeZone: string | null, signal?: AbortSignal) {
  const current = await apiJson<TimeZoneResponse>(PROFILE_TIME_ZONE_URL, { signal });
  if (current.initialized !== false || !timeZone) return current;
  return apiJson<TimeZoneResponse>(PROFILE_TIME_ZONE_URL, {
    method: "PUT", signal, body: JSON.stringify({ timeZone, initializeOnly: true }),
  });
}

export function useProfileTimeZoneSync(accountId: string) {
  return useQuery({
    queryKey: [PROFILE_TIME_ZONE_URL, accountId],
    queryFn: ({ signal }) => syncProfileTimeZone(browserTimeZone(), signal),
    staleTime: 30_000,
    refetchOnWindowFocus: "always",
  });
}

"use client";

import { useEffect } from "react";

import { apiJson, ClientSessionChangedError } from "./api-client";

type TimeZoneResponse = { timeZone: string };

export function browserTimeZone() {
	try {
		const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
		if (!timeZone) return null;
		new Intl.DateTimeFormat("en-US", { timeZone }).format(new Date());
		return timeZone;
	} catch {
		return null;
	}
}

export async function syncProfileTimeZone(timeZone: string, signal?: AbortSignal) {
	const current = await apiJson<TimeZoneResponse>("/api/v1/profile/time-zone", { signal });
	if (current.timeZone === timeZone) return false;
	await apiJson<TimeZoneResponse>("/api/v1/profile/time-zone", {
		method: "PUT",
		signal,
		body: JSON.stringify({ timeZone }),
	});
	return true;
}

export function useProfileTimeZoneSync(accountId: string) {
	useEffect(() => {
		const timeZone = browserTimeZone();
		if (!timeZone) return;
		const controller = new AbortController();
		void syncProfileTimeZone(timeZone, controller.signal).catch((error: unknown) => {
			if (controller.signal.aborted || error instanceof ClientSessionChangedError) return;
			// Timezone sync is best-effort and must never block the authenticated dashboard.
		});
		return () => controller.abort();
	}, [accountId]);
}

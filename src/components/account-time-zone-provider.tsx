"use client";

import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { accountDate, getAccountZoneSnapshot, getServerZoneSnapshot, setAccountTimeZone, subscribeAccountTimeZone } from "../lib/account-time-zone";
import { useProfileTimeZoneSync } from "../lib/use-profile-time-zone-sync";
import type { Locale } from "../lib/i18n";

const AccountTimeZoneContext = createContext<{ accountId: string; timeZone: string; today: string } | null>(null);

export function useAccountTimeZone() {
  const value = useContext(AccountTimeZoneContext);
  if (!value) throw new Error("Account timezone is not loaded");
  return value;
}

export function AccountTimeZoneProvider({ accountId, locale, children }: { accountId: string; locale: Locale; children: ReactNode }) {
  const profile = useProfileTimeZoneSync(accountId);
  const installed = useSyncExternalStore(subscribeAccountTimeZone, getAccountZoneSnapshot, getServerZoneSnapshot);
  const [now, setNow] = useState(() => Date.now());
  const zone = profile.data?.timeZone;
  const today = accountDate(now, installed.timeZone);

  useEffect(() => {
    if (!zone) return;
    setAccountTimeZone(zone, accountId);
    const tick = () => setNow(Date.now());
    const timer = window.setInterval(tick, 30_000);
    window.addEventListener("focus", tick);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", tick);
      setAccountTimeZone("UTC");
    };
  }, [zone, accountId]);

  if (!zone || installed.accountId !== accountId) {
    return <main className="grid min-h-screen place-items-center text-sm text-ink-soft">
      <div className="space-y-3 text-center">
        <p>{profile.error ? (locale === "vi" ? "Không thể tải múi giờ tài khoản." : "Could not load account timezone.") : (locale === "vi" ? "Đang tải dashboard…" : "Loading dashboard…")}</p>
        {profile.error ? <button type="button" className="rounded-md border px-3 py-2" onClick={() => void profile.refetch()}>{locale === "vi" ? "Thử lại" : "Try again"}</button> : null}
      </div>
    </main>;
  }
  return <AccountTimeZoneContext.Provider value={{ accountId, timeZone: installed.timeZone, today }}>{children}</AccountTimeZoneContext.Provider>;
}

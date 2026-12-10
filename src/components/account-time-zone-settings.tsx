"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { apiJson, ClientSessionChangedError } from "../lib/api-client";
import { browserTimeZone, PROFILE_TIME_ZONE_URL, type TimeZoneResponse } from "../lib/use-profile-time-zone-sync";
import { useAccountTimeZone } from "./account-time-zone-provider";
import type { Locale } from "../lib/i18n";

export function AccountTimeZoneSettings({ locale }: { locale: Locale }) {
  const { accountId, timeZone } = useAccountTimeZone();
  const queryClient = useQueryClient();
  const [selection, setSelection] = useState({ base: timeZone, value: timeZone });
  const draft = selection.base === timeZone ? selection.value : timeZone;
  const setDraft = (value: string) => setSelection({ base: timeZone, value });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const vi = locale === "vi";
  const deviceZone = browserTimeZone();
  const zones = [...new Set([timeZone, ...(deviceZone ? [deviceZone] : []), "UTC", ...(typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [])])].sort();

  async function save() {
    setError("");
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: draft }).format(0);
    } catch {
      setError(vi ? "Múi giờ không hợp lệ." : "Enter a valid IANA timezone.");
      return;
    }
    setSaving(true);
    try {
      const next = await apiJson<TimeZoneResponse>(PROFILE_TIME_ZONE_URL, { method: "PUT", body: JSON.stringify({ timeZone: draft }) });
      // Only a confirmed save changes the timezone used by feature views.
      queryClient.setQueryData([PROFILE_TIME_ZONE_URL, accountId], next);
      await queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] !== PROFILE_TIME_ZONE_URL });
    } catch (cause) {
      if (!(cause instanceof ClientSessionChangedError)) setError(vi ? "Không thể lưu múi giờ. Hãy thử lại." : "Could not save timezone. Try again.");
    } finally { setSaving(false); }
  }

  return <div className="settings-preference">
    <label htmlFor="settings-time-zone" className="settings-label">{vi ? "Múi giờ tài khoản" : "Account timezone"}</label>
    <div className="min-w-0 space-y-2">
      <input id="settings-time-zone" list="account-time-zones" className="settings-control w-full" value={draft} disabled={saving} onChange={(event) => setDraft(event.target.value)} />
      <datalist id="account-time-zones">{zones.map((zone) => <option key={zone} value={zone} />)}</datalist>
      <p className="text-xs text-ink-soft">{vi ? "Dùng cho ngày, giờ và nhắc nhở trên mọi thiết bị. Chỉ thay đổi khi bạn lưu tại đây." : "Used for dates, times, and reminders on every device. Changes only when you save here."}</p>
      {deviceZone && deviceZone !== timeZone ? <p className="text-xs text-ink-soft">
        {vi ? "Múi giờ thiết bị: " : "Device timezone: "}{deviceZone}. <button type="button" className="underline" disabled={saving} onClick={() => setDraft(deviceZone)}>{vi ? "Sử dụng múi giờ thiết bị" : "Use device timezone"}</button>
      </p> : null}
      <button type="button" className="rounded-md border px-3 py-1.5 text-xs" disabled={saving || draft === timeZone} onClick={() => void save()}>{saving ? (vi ? "Đang lưu…" : "Saving…") : (vi ? "Lưu múi giờ" : "Save timezone")}</button>
      {error ? <p role="alert" className="settings-error">{error}</p> : null}
    </div>
  </div>;
}

import { useEffect, useRef, useState } from "react";
import { Check, Loader2 } from "lucide-react";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../components/ui/select";
import { cn } from "../../lib/cn";
import { useLocale } from "../../components/locale-provider";
import {
  REMINDER_DAYS,
  SUBSCRIPTION_LEAD_DAYS,
  TODO_OFFSETS,
  defaultReminderSettings,
  getReminderSettings,
  updateReminderSettings,
  type ReminderDay,
  type EventReminderIdentity,
  type ReminderItemType,
  type ReminderSettings,
  type ReminderSettingsPatch,
} from "./reminder-settings";

export type ReminderTarget = {
  itemType: ReminderItemType;
  itemId: string;
  label: string;
  eventIdentity?: EventReminderIdentity;
};

export function ReminderSettingsInline({
  target,
  className,
}: {
  target: ReminderTarget;
  className?: string;
}) {
  const locale = useLocale();
  const vi = locale === "vi";
  const [settings, setSettings] = useState<ReminderSettings | null>(null);
  const [settingsTargetKey, setSettingsTargetKey] = useState("");
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved">("idle");
  const [errorState, setErrorState] = useState<{ targetKey: string; message: string } | null>(null);
  const lastPersistedRef = useRef("");
  const saveRevisionRef = useRef(0);
  const itemType = target.itemType;
  const itemId = target.itemId;
  const connectionId = target.eventIdentity?.connectionId;
  const calendarId = target.eventIdentity?.calendarId;
  const eventId = target.eventIdentity?.eventId;
  const targetKey = reminderTargetKey(target);
  const currentSettings = settingsTargetKey === targetKey && settings?.itemType === itemType
    ? settings
    : defaultReminderSettings(itemType, itemId);
  const loading = settingsTargetKey !== targetKey;
  const error = errorState?.targetKey === targetKey ? errorState.message : null;

  useEffect(() => {
    let active = true;
    const requestKey = targetKey;
    saveRevisionRef.current += 1;
    void getReminderSettings(
      itemType,
      itemId,
      connectionId && calendarId && eventId ? { connectionId, calendarId, eventId } : undefined,
    )
      .then((value) => {
        if (active) {
          lastPersistedRef.current = settingsSignature(value);
          setSettings(value);
          setSettingsTargetKey(requestKey);
          setErrorState(null);
          setSaveStatus("idle");
        }
      })
      .catch((reason) => {
        if (active) setErrorState({
          targetKey: requestKey,
          message: message(reason, vi ? "Không thể tải nhắc nhở." : "Could not load reminder settings."),
        });
      });
    return () => {
      active = false;
    };
  }, [calendarId, connectionId, eventId, itemId, itemType, targetKey, vi]);

  useEffect(() => {
    if (loading || saveStatus !== "saving") return;
    if (currentSettings.itemType === "habit" && currentSettings.activeDays.length === 0) return;

    const patch = reminderSettingsPatch(currentSettings);
    const signature = JSON.stringify(patch);
    if (signature === lastPersistedRef.current) return;

    const revision = ++saveRevisionRef.current;
    const timer = window.setTimeout(() => {
      void updateReminderSettings(
        itemType,
        itemId,
        patch,
        connectionId && calendarId && eventId ? { connectionId, calendarId, eventId } : undefined,
      )
        .then((value) => {
          if (revision !== saveRevisionRef.current) return;
          lastPersistedRef.current = signature;
          setSettings(value);
          setSettingsTargetKey(targetKey);
          setErrorState(null);
          setSaveStatus("saved");
        })
        .catch((reason) => {
          if (revision !== saveRevisionRef.current) return;
          setErrorState({
            targetKey,
            message: message(reason, vi ? "Không thể tự động lưu nhắc nhở." : "Could not auto-save reminder settings."),
          });
          setSaveStatus("idle");
        });
    }, 450);

    return () => window.clearTimeout(timer);
  }, [calendarId, connectionId, currentSettings, eventId, itemId, itemType, loading, saveStatus, targetKey, vi]);

  function changeSettings(next: ReminderSettings) {
    if (loading) return;
    saveRevisionRef.current += 1;
    setSettings(next);
    if (next.itemType === "habit" && next.activeDays.length === 0) {
      setErrorState({
        targetKey,
        message: vi ? "Chọn ít nhất một ngày hoạt động." : "Select at least one active day.",
      });
      setSaveStatus("idle");
      return;
    }
    setErrorState(null);
    setSaveStatus(settingsSignature(next) === lastPersistedRef.current ? "saved" : "saving");
  }

  return (
    <ReminderSettingsFields
      settings={currentSettings}
      onChange={changeSettings}
      disabled={loading}
      error={error}
      status={loading ? "loading" : saveStatus}
      className={className}
    />
  );
}

export function ReminderSettingsFields({
  settings,
  onChange,
  disabled = false,
  error,
  status = "idle",
  className,
}: {
  settings: ReminderSettings;
  onChange: (settings: ReminderSettings) => void;
  disabled?: boolean;
  error?: string | null;
  status?: "idle" | "loading" | "saving" | "saved";
  className?: string;
}) {
  const locale = useLocale();
  const vi = locale === "vi";
  const changeSettings = (next: ReminderSettings) => {
    if (!disabled) onChange(next);
  };

  return (
    <section
      data-reminder-editor="inline"
      data-reminder-fields="controlled"
      className={cn(
        "min-w-0 max-w-full overflow-hidden rounded-[var(--radius-inner)] border border-surface-muted bg-surface px-2.5 py-2",
        disabled && "opacity-70",
        className,
      )}
    >
      <div className="space-y-2">
        {settings.itemType === "subscription" ? (
            <>
              <SelectField
                label={vi ? "Gửi trước ngày gia hạn" : "Send before renewal"}
                value={settings.enabled ? String(settings.leadDays ?? 3) : "none"}
                onChange={(value) => changeSettings(value === "none"
                  ? { ...settings, enabled: false }
                  : { ...settings, enabled: true, leadDays: Number(value) })}
                options={[
                  { value: "none", label: "None" },
                  ...SUBSCRIPTION_LEAD_DAYS.map((days) => ({
                    value: String(days),
                    label: leadLabel(days, vi),
                  })),
                ]}
              />
              {settings.enabled ? (
                <div className="grid gap-1.5 sm:grid-cols-2">
                  <ToggleRow
                    label="Email"
                    checked={settings.emailEnabled}
                    onChange={(emailEnabled) => changeSettings({ ...settings, emailEnabled })}
                  />
                  <ToggleRow
                    label={vi ? "Thông báo đẩy" : "Push notification"}
                    checked={settings.pushEnabled}
                    onChange={(pushEnabled) => changeSettings({ ...settings, pushEnabled })}
                  />
                </div>
              ) : null}
            </>
        ) : null}

        {settings.itemType === "todo" || settings.itemType === "event" ? (
            <SelectField
              label={vi ? "Gửi trước thời gian bắt đầu/đến hạn" : "Send before start/due time"}
              hideLabel
              value={settings.enabled ? String(settings.offsetMinutes ?? 10) : "none"}
              onChange={(value) => changeSettings(value === "none"
                ? { ...settings, enabled: false }
                : { ...settings, enabled: true, pushEnabled: true, offsetMinutes: Number(value) })}
              options={[
                { value: "none", label: "None" },
                ...TODO_OFFSETS.map((minutes) => ({
                  value: String(minutes),
                  label: offsetLabel(minutes, vi),
                })),
              ]}
            />
        ) : null}

        {settings.itemType === "habit" ? (
            <div className="space-y-2">
              <div className="grid min-w-0 grid-cols-2 gap-1.5">
                <div className="min-w-0">
                  <SelectField
                    label={vi ? "Nhắc nhở" : "Reminder"}
                    hideLabel
                    value={settings.enabled ? "scheduled" : "none"}
                    onChange={(value) => changeSettings({ ...settings, enabled: value !== "none", pushEnabled: true })}
                    options={[
                      { value: "none", label: "None" },
                      { value: "scheduled", label: vi ? "Theo giờ đã chọn" : "At selected time" },
                    ]}
                  />
                </div>
                <input
                  type="time"
                  aria-label={vi ? "Giờ nhắc" : "Reminder time"}
                  value={settings.reminderTime ?? "08:00"}
                  disabled={!settings.enabled}
                  onChange={(event) => changeSettings({ ...settings, reminderTime: event.target.value })}
                  className="h-8 min-w-0 w-full rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-800 outline-none focus:border-emerald-600 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
              {settings.enabled ? (
                <>
                  <div>
                    <p className="mb-1 text-xs font-medium text-slate-700 dark:text-slate-300">
                      {vi ? "Ngày hoạt động" : "Active days"}
                    </p>
                    <div className="grid min-w-0 grid-cols-7 gap-1">
                      {REMINDER_DAYS.map((day, index) => {
                        const selected = settings.activeDays.includes(day);
                        return (
                          <button
                            key={day}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => changeSettings({ ...settings, activeDays: toggleDay(settings.activeDays, day) })}
                            className={cn(
                              "h-8 rounded-md text-xs font-semibold transition-colors",
                              selected
                                ? "bg-emerald-700 text-white"
                                : "bg-slate-100 text-slate-500 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-400",
                            )}
                          >
                            {(vi ? ["T2", "T3", "T4", "T5", "T6", "T7", "CN"] : ["M", "T", "W", "T", "F", "S", "S"])[index]}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              ) : null}
            </div>
        ) : null}

        {error ? <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">{error}</p> : null}

        {status !== "idle" ? (
            <div aria-live="polite" className="flex items-center justify-end gap-1 text-[11px] text-ink-faint">
              {status === "loading" ? (
                <>
                  <Loader2 size={13} className="animate-spin" />
                  {vi ? "Đang tải…" : "Loading…"}
                </>
              ) : status === "saving" ? (
                <>
                  <Loader2 size={13} className="animate-spin" />
                  {vi ? "Đang tự động lưu…" : "Auto-saving…"}
                </>
              ) : status === "saved" ? (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                  <Check size={13} />
                  {vi ? "Đã tự động lưu" : "Auto-saved"}
                </span>
              ) : null}
            </div>
        ) : null}
      </div>
    </section>
  );
}

function ToggleRow({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="flex min-h-8 cursor-pointer items-center justify-between gap-2 rounded-md px-0.5 py-0.5 transition-colors hover:bg-surface-muted">
      <span className="text-xs font-medium text-slate-700 dark:text-slate-200">{label}</span>
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} className="h-4 w-4 accent-emerald-700" />
    </label>
  );
}

function SelectField({ label, hideLabel = false, value, onChange, options }: { label: string; hideLabel?: boolean; value: string; onChange: (value: string) => void; options: { value: string; label: string }[] }) {
  return (
    <div className={cn("grid gap-1 sm:items-center", !hideLabel && "sm:grid-cols-[minmax(0,1fr)_minmax(11rem,0.9fr)]")}>
      {hideLabel ? null : <p className="text-xs font-medium text-slate-700 dark:text-slate-300">{label}</p>}
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger className="h-8 w-full rounded-md px-2.5 py-1.5 text-xs"><SelectValue /></SelectTrigger>
        <SelectContent>
          {options.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}

export function reminderSettingsPatch(settings: ReminderSettings): ReminderSettingsPatch {
  if (settings.itemType === "subscription") {
    return {
      enabled: settings.enabled,
      emailEnabled: settings.emailEnabled,
      pushEnabled: settings.pushEnabled,
      leadDays: settings.leadDays,
    };
  }
  if (settings.itemType === "todo" || settings.itemType === "event") {
    return { enabled: settings.enabled, offsetMinutes: settings.offsetMinutes };
  }
  return {
    enabled: settings.enabled,
    reminderTime: settings.reminderTime,
    activeDays: settings.activeDays,
  };
}

function toggleDay(days: ReminderDay[], day: ReminderDay) {
  return days.includes(day) ? days.filter((value) => value !== day) : REMINDER_DAYS.filter((value) => value === day || days.includes(value));
}

function settingsSignature(settings: ReminderSettings) {
  return JSON.stringify(reminderSettingsPatch(settings));
}

function leadLabel(days: number, vi: boolean) {
  if (days === 0) return vi ? "Trong ngày gia hạn" : "On renewal day";
  return vi ? `Trước ${days} ngày` : `${days} day${days === 1 ? "" : "s"} before`;
}

function offsetLabel(minutes: number, vi: boolean) {
  if (minutes === 0) return vi ? "Đúng giờ bắt đầu" : "At start time";
  if (minutes === 1440) return vi ? "Trước giờ bắt đầu 1 ngày" : "1 day before start";
  if (minutes === 10080) return vi ? "Trước giờ bắt đầu 1 tuần" : "1 week before start";
  if (minutes >= 60) return vi
    ? `Trước giờ bắt đầu ${minutes / 60} giờ`
    : `${minutes / 60} hour${minutes === 60 ? "" : "s"} before start`;
  return vi ? `Trước giờ bắt đầu ${minutes} phút` : `${minutes} minutes before start`;
}

function message(reason: unknown, fallback: string) {
  return reason instanceof Error && reason.message ? reason.message : fallback;
}

function reminderTargetKey(target: ReminderTarget) {
  const event = target.eventIdentity;
  return event
    ? `${target.itemType}:${event.connectionId}:${event.calendarId}:${event.eventId}`
    : `${target.itemType}:${target.itemId}`;
}

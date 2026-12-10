import { useMemo, useState } from "react";
import { accountDate, accountDateTimeToInstant, zonedParts } from "../../lib/account-time-zone";
import { cn } from "../../lib/cn";
import { Modal } from "../../components/modal";
import { TaskScheduleFields } from "./task-schedule-fields";
import { TaskChecklist } from "./task-checklist";
import { TASK_STATUSES, type Task } from "./task-types";
import type { TaskDraft } from "./use-todos";
import { CalendarDays, CheckSquare, ChevronDown } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../components/ui/select";
import styles from "./task-dialog-layout.module.css";
import { messages } from "../../lib/i18n";
import { useLocale } from "../../components/locale-provider";
import { preferredGoogleCalendar, rememberGoogleCalendar } from "../google-calendar/recent-calendar";
import type { GoogleCalendarListItem } from "../google-calendar/types";
import type { GoogleCalendarEventReminders } from "../google-calendar/types";
import { ReminderSettingsFields } from "../notifications/reminder-settings-dialog";
import { defaultReminderSettings, type ReminderSettings } from "../notifications/reminder-settings";

export type ItemType = "task" | "event";

export type ItemDialogDraft = TaskDraft & {
  type: ItemType;
  googleCalendarConnectionId?: string;
  googleCalendarAccountId?: string;
  googleCalendarId?: string;
};

type ItemDialogProps = {
  open: boolean;
  /** Prefilled fields (status from a column, due date from the calendar). */
  task: Task | null;
  /** Initial type if we are strictly opening a task or an event by default */
  defaultType?: ItemType;
  googleCalendarConnected?: boolean;
  googleCalendars?: GoogleCalendarListItem[];
  onClose: () => void;
  onSubmit: (
    draft: ItemDialogDraft,
    reminder: ReminderSettings,
    googleReminder: GoogleCalendarEventReminders | null,
  ) => Promise<"saved" | "partial" | "failed">;
};

const EMPTY: ItemDialogDraft = {
  type: "task",
  title: "",
  description: "",
  dueDate: "",
  status: "todo",
  checklist: [],
  googleCalendarConnectionId: "",
  googleCalendarAccountId: "",
  googleCalendarId: "",
  startAt: "",
  endAt: "",
  allDay: false,
  location: "",
};

export function TaskDialog({
  ...props
}: ItemDialogProps) {
  const instanceKey = props.open
    ? `open:${props.task?.id ?? "new"}:${props.task?.dueDate ?? ""}:${props.defaultType ?? "task"}`
    : "closed";
  return <TaskDialogForm key={instanceKey} {...props} />;
}

function TaskDialogForm({
  open,
  task,
  defaultType = "task",
  googleCalendarConnected = false,
  googleCalendars = [],
  onClose,
  onSubmit,
}: ItemDialogProps) {
  const locale = useLocale();
  const t = messages[locale].features.todo;
  const enabledGoogleCalendars = useMemo(
    () => (googleCalendarConnected ? googleCalendars.filter((calendar) => calendar.selected) : []),
    [googleCalendarConnected, googleCalendars],
  );
  const preferredCalendar = useMemo(
    () => preferredGoogleCalendar(enabledGoogleCalendars),
    [enabledGoogleCalendars],
  );
  const [draft, setDraft] = useState<ItemDialogDraft>(() => {
    const now = new Date();
    let startDate = now;
    if (task?.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(task.dueDate)) {
      try {
        startDate = new Date(accountDateTimeToInstant(task.dueDate, zonedParts(now).time));
      } catch {
        // A new draft on a DST transition day starts at a valid daytime hour.
        startDate = new Date(accountDateTimeToInstant(task.dueDate, "09:00"));
      }
    }
    const endDate = new Date(startDate.getTime() + 60 * 60 * 1000);
    return task && task.id
      ? {
        type: defaultType,
        title: task.title,
        description: task.description,
        dueDate: task.dueDate,
        status: task.status,
        checklist: task.checklist ?? [],
        googleCalendarConnectionId: task.googleCalendarConnectionId || (task.dueDate ? preferredCalendar?.connectionId ?? "" : ""),
        googleCalendarAccountId: task.googleCalendarAccountId || (task.dueDate ? preferredCalendar?.googleAccountId ?? "" : ""),
        googleCalendarId: task.googleCalendarId || (task.dueDate ? preferredCalendar?.id ?? "" : ""),
        startAt: task.startAt ?? "",
        endAt: task.endAt ?? "",
        allDay: task.allDay ?? false,
        location: task.location ?? "",
      }
      : {
        ...EMPTY,
        type: defaultType,
        googleCalendarConnectionId: preferredCalendar?.connectionId ?? "",
        googleCalendarAccountId: preferredCalendar?.googleAccountId ?? "",
        googleCalendarId: preferredCalendar?.id ?? "",
        startAt: startDate.toISOString(),
        endAt: endDate.toISOString(),
        dueDate: task?.dueDate || accountDate(startDate),
        status: task?.status || "todo",
      };
  });
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [created, setCreated] = useState(false);
  const [reminder, setReminder] = useState<ReminderSettings>(() =>
    defaultReminderSettings(defaultType === "event" ? "event" : "todo", "new"),
  );
  const [googleReminderValue, setGoogleReminderValue] = useState("default");

  async function submit() {
    if (saving || !draft.title.trim()) return;
    if (draft.type === "event" && (!draft.googleCalendarConnectionId || !draft.googleCalendarId)) return;
    if (draft.type === "event" && (!draft.startAt || !draft.endAt)) {
      alert(t.dialog.eventTimesRequired);
      return;
    }
    const selectedCalendar = enabledGoogleCalendars.find(
      (calendar) => calendar.connectionId === draft.googleCalendarConnectionId && calendar.id === draft.googleCalendarId,
    );
    setSaving(true);
    setSubmitError(null);
    const normalizedDraft = draft.allDay ? draft : normalizeDraftTimedRange(draft, draft, false, false);
    try {
      const result = await onSubmit({
        ...normalizedDraft,
        title: normalizedDraft.title.trim(),
        googleCalendarConnectionId: (normalizedDraft.startAt || normalizedDraft.dueDate || normalizedDraft.type === "event") ? normalizedDraft.googleCalendarConnectionId : undefined,
        googleCalendarAccountId: (normalizedDraft.startAt || normalizedDraft.dueDate || normalizedDraft.type === "event") ? selectedCalendar?.googleAccountId ?? normalizedDraft.googleCalendarAccountId : undefined,
        googleCalendarId: (normalizedDraft.startAt || normalizedDraft.dueDate || normalizedDraft.type === "event") ? normalizedDraft.googleCalendarId : undefined,
      }, reminder, googleReminder(googleReminderValue));
      if (result === "saved") {
        if (selectedCalendar) rememberGoogleCalendar(selectedCalendar);
        onClose();
      }
      else if (result === "partial") {
        setCreated(true);
        setSubmitError(locale === "vi"
          ? "Mục đã được tạo, nhưng chưa lưu được nhắc nhở. Đóng cửa sổ này, mở mục vừa tạo và thử lại trong phần Nhắc nhở."
          : "The item was created, but its reminder could not be saved. Close this form, open the new item, and retry from its Reminder section.");
      } else setSubmitError(t.dialog.saveError);
    } catch {
      setSubmitError(t.dialog.saveError);
    } finally {
      setSaving(false);
    }
  }

  const isEvent = draft.type === "event";

  function changeType(type: ItemType) {
    setDraft((d) => ({
      ...d,
      type,
      googleCalendarConnectionId: type === "event" ? d.googleCalendarConnectionId || preferredCalendar?.connectionId || "" : d.googleCalendarConnectionId,
      googleCalendarAccountId: type === "event" ? d.googleCalendarAccountId || preferredCalendar?.googleAccountId || "" : d.googleCalendarAccountId,
      googleCalendarId: type === "event" ? d.googleCalendarId || preferredCalendar?.id || "" : d.googleCalendarId,
    }));
    setReminder(defaultReminderSettings(type === "event" ? "event" : "todo", "new"));
  }

  const typeToggle = (
    <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-full w-full border border-slate-200/60 dark:border-slate-700/60">
      <button
        type="button"
        onClick={() => changeType("task")}
        className={cn(
          "flex-1 py-1 px-4 rounded-full text-xs font-semibold transition-all text-center",
          !isEvent
            ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm border border-slate-200/60 dark:border-slate-800"
            : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
        )}
      >
        {t.dialog.taskType}
      </button>
      {googleCalendarConnected && (
        <button
          type="button"
          onClick={() => changeType("event")}
          className={cn(
            "flex-1 py-1 px-4 rounded-full text-xs font-medium transition-all text-center",
            isEvent
              ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-semibold shadow-sm border border-slate-200/60 dark:border-slate-800"
              : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
          )}
        >
          {t.dialog.eventType}
        </button>
      )}
    </div>
  );

  const statusPills = (
    <div className="flex flex-wrap items-center gap-2 mb-1">
      {TASK_STATUSES.map((s) => {
        const active = draft.status === s;
        return (
          <button
            key={s}
            type="button"
            onClick={() => setDraft((d) => ({ ...d, status: s }))}
            className={cn(
              "inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium transition-all cursor-pointer",
              active
                ? s === "backlog"
                  ? "bg-slate-700 text-white shadow-xs"
                  : s === "todo"
                    ? "bg-rose-600 text-white shadow-xs"
                    : s === "doing"
                      ? "bg-amber-500 text-white shadow-xs"
                      : "bg-emerald-600 text-white shadow-xs"
                : "bg-slate-100/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/60 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700/60",
            )}
          >
            <span
              className={cn(
                "w-2 h-2 rounded-full",
                active
                  ? "bg-white"
                  : s === "backlog"
                    ? "bg-slate-400"
                    : s === "todo"
                      ? "bg-rose-500"
                      : s === "doing"
                        ? "bg-amber-500"
                        : "bg-emerald-500",
              )}
            />
            <span>{t.columns[s]}</span>
          </button>
        );
      })}
    </div>
  );

  return (
    <Modal
      open={open}
      title={typeToggle}
      titleIcon={isEvent ? <CalendarDays size={17} className="text-accent-strong" /> : <CheckSquare size={17} className="text-accent-strong" />}
      onClose={onClose}
      wide
      className={styles.dialog}
      footer={
        <div className={styles.footer}>
          {submitError ? <p role="alert" className={styles.error}>{submitError}</p> : null}
          <div className={styles.footerRow}>
            <span className={styles.hint}>{isEvent ? t.dialog.eventType : t.dialog.taskType}</span>
            <div className="flex items-center gap-2">
              <button type="button" onClick={onClose} className={styles.secondary}>
                {locale === "vi" ? "Đóng" : "Close"}
              </button>
              <button
                type="submit"
                form="task-item-form"
                disabled={saving || created || (isEvent && (!draft.googleCalendarConnectionId || !draft.googleCalendarId))}
                className={styles.primary}
              >
                {saving ? t.dialog.saving : isEvent ? t.dialog.submitEvent : t.dialog.submit}
              </button>
            </div>
          </div>
        </div>
      }
    >
      <form
        id="task-item-form"
        className={styles.body}
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div className={styles.main}>
        {/* Title */}
        <div className={styles.title}>
          <label className="block text-[11px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-1.5">
            {t.dialog.titleLabel}
          </label>
          <input
            autoFocus
            value={draft.title}
            onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
            placeholder={isEvent ? t.calendar.eventDialog.titlePlaceholder : t.dialog.titlePlaceholder}
            className="w-full h-11 px-3.5 bg-[#f8fafc] dark:bg-slate-800/80 border border-[#e2e8f0] dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-1 focus:ring-slate-900 dark:focus:ring-slate-400 focus:border-slate-900 dark:focus:border-slate-400 transition-colors"
          />
        </div>

          {!isEvent && <div className={styles.statuses}>{statusPills}</div>}
          <TaskScheduleFields
            startAt={draft.startAt || draft.dueDate}
            endAt={draft.endAt ?? ""}
            allDay={draft.allDay ?? false}
            onChange={(patch) => setDraft((d) => ({
              ...d,
              ...patch,
              googleCalendarConnectionId: patch.startAt ? d.googleCalendarConnectionId || preferredCalendar?.connectionId || "" : "",
              googleCalendarAccountId: patch.startAt ? d.googleCalendarAccountId || preferredCalendar?.googleAccountId || "" : "",
              googleCalendarId: patch.startAt ? d.googleCalendarId || preferredCalendar?.id || "" : "",
            }))}
          />

        {/* Location */}
        <div>
          <label className="block text-[11px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-1.5">
            {t.dialog.locationLabel}
          </label>
          <input
            value={draft.location ?? ""}
            onChange={(e) => setDraft((d) => ({ ...d, location: e.target.value }))}
            placeholder={t.dialog.locationPlaceholder}
            className="w-full h-11 px-3.5 bg-[#f8fafc] dark:bg-slate-800/80 border border-[#e2e8f0] dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-1 focus:ring-slate-900 dark:focus:ring-slate-400 focus:border-slate-900 dark:focus:border-slate-400 transition-colors"
          />
        </div>

        {/* Description */}
        <div>
          <label className="block text-[11px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-1.5">
            {t.dialog.descriptionLabel}
          </label>
          <textarea
            rows={3}
            value={draft.description}
            onChange={(e) =>
              setDraft((d) => ({ ...d, description: e.target.value }))
            }
            placeholder={t.dialog.descriptionPlaceholder}
            className="w-full p-3 bg-[#f8fafc] dark:bg-slate-800/80 border border-[#e2e8f0] dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-1 focus:ring-slate-900 dark:focus:ring-slate-400 focus:border-slate-900 dark:focus:border-slate-400 transition-colors resize-none"
          />
        </div>

        {/* Subtasks (Only in Task mode) */}
        {!isEvent && (
          <div className={styles.checklist}>
            <TaskChecklist
              items={draft.checklist ?? []}
              onChange={(checklist) => setDraft((d) => ({ ...d, checklist }))}
            />
          </div>
        )}

        </div>
        <aside className={styles.side}>
          <p className={styles.sideHeading}>{locale === "vi" ? "Lịch & thông báo" : "Calendar & notifications"}</p>
        {/* Google Calendar */}
        {googleCalendarConnected && (draft.dueDate || draft.startAt || isEvent) ? (
          <div>
            <label className="block text-[11px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-1.5">
              {t.dialog.syncCalendarLabel}
            </label>
            {enabledGoogleCalendars.length ? (
              <div className="relative">
                <select
                  value={calendarSelectValue(draft.googleCalendarConnectionId, draft.googleCalendarId)}
                  onChange={(e) => {
                    const selected = parseCalendarSelectValue(e.target.value);
                    setDraft((d) => ({
                      ...d,
                      googleCalendarConnectionId: selected.connectionId,
                      googleCalendarAccountId: enabledGoogleCalendars.find(
                        (calendar) => calendar.connectionId === selected.connectionId && calendar.id === selected.calendarId,
                      )?.googleAccountId ?? "",
                      googleCalendarId: selected.calendarId,
                    }));
                  }}
                  className="w-full h-11 pl-3.5 pr-10 bg-[#f8fafc] dark:bg-slate-800/80 border border-[#e2e8f0] dark:border-slate-700 rounded-lg text-sm text-slate-800 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-1 focus:ring-slate-900 dark:focus:ring-slate-400 focus:border-slate-900 dark:focus:border-slate-400 transition-colors appearance-none cursor-pointer"
                >
                  {!isEvent && <option value="">{t.dialog.localOnlyOption}</option>}
                  {enabledGoogleCalendars.map((calendar) => (
                    <option key={`${calendar.connectionId}:${calendar.id}`} value={calendarSelectValue(calendar.connectionId, calendar.id)}>
                      {calendar.googleEmail} - {calendar.summary}
                    </option>
                  ))}
                </select>
                <div className="absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">
                  <ChevronDown size={16} />
                </div>
              </div>
            ) : (
              <p className="rounded-lg bg-[#f8fafc] dark:bg-slate-800/80 border border-[#e2e8f0] dark:border-slate-700 px-3.5 py-2.5 text-sm text-slate-500 dark:text-slate-400">
                {t.dialog.noSyncedCalendars}
              </p>
            )}
          </div>
        ) : null}

        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            {locale === "vi" ? "Nhắc nhở Personal Tracker" : "Personal Tracker reminder"}
          </p>
          <ReminderSettingsFields settings={reminder} onChange={setReminder} />
        </div>

        {isEvent || (googleCalendarConnected && draft.googleCalendarConnectionId && draft.googleCalendarId && (draft.startAt || draft.dueDate)) ? (
          <div className="space-y-1.5 border-t border-surface-muted">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              {locale === "vi" ? "Nhắc nhở Google Calendar" : "Google Calendar reminder"}
            </label>
            <Select value={googleReminderValue} onValueChange={setGoogleReminderValue}>
              <SelectTrigger
                data-google-reminder-trigger
                aria-label={locale === "vi" ? "Nhắc nhở Google Calendar" : "Google Calendar reminder"}
                className="h-8 w-full rounded-md px-2.5 py-1.5 text-xs"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="default">{t.detail.reminderOptions.default}</SelectItem>
              <SelectItem value="none">{t.detail.reminderOptions.none}</SelectItem>
              <SelectItem value="10">{t.detail.reminderOptions.min10}</SelectItem>
              <SelectItem value="15">{t.detail.reminderOptions.min15}</SelectItem>
              <SelectItem value="30">{t.detail.reminderOptions.min30}</SelectItem>
              <SelectItem value="60">{t.detail.reminderOptions.hour1}</SelectItem>
              <SelectItem value="1440">{t.detail.reminderOptions.day1}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        ) : null}

        </aside>
      </form>
    </Modal>
  );
}

function googleReminder(value: string): GoogleCalendarEventReminders | null {
  if (value === "default") return { useDefault: true };
  if (value === "none") return { useDefault: false, minutes: null };
  return { useDefault: false, minutes: Number(value) };
}

function calendarSelectValue(connectionId?: string, calendarId?: string) {
  if (!connectionId || !calendarId) return "";
  return `${encodeURIComponent(connectionId)}:${encodeURIComponent(calendarId)}`;
}

function parseCalendarSelectValue(value: string) {
  if (!value) return { connectionId: "", calendarId: "" };
  const [connectionId = "", calendarId = ""] = value.split(":");
  return {
    connectionId: decodeURIComponent(connectionId),
    calendarId: decodeURIComponent(calendarId),
  };
}

const MIN_EVENT_DURATION_MS = 30 * 60 * 1000;

function normalizeDraftTimedRange(
  previous: ItemDialogDraft,
  next: ItemDialogDraft,
  startChanged: boolean,
  endChanged: boolean,
): ItemDialogDraft {
  if (next.allDay || !next.startAt || !next.endAt) return next;
  const startMs = Date.parse(next.startAt);
  const endMs = Date.parse(next.endAt);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs > startMs) return next;

  const previousDuration = Math.max(
    MIN_EVENT_DURATION_MS,
    Date.parse(previous.endAt ?? "") - Date.parse(previous.startAt ?? "") || MIN_EVENT_DURATION_MS,
  );
  if (startChanged && !endChanged) {
    return { ...next, endAt: new Date(startMs + previousDuration).toISOString() };
  }
  if (endChanged && !startChanged) {
    return { ...next, startAt: new Date(endMs - previousDuration).toISOString() };
  }
  return { ...next, endAt: new Date(startMs + MIN_EVENT_DURATION_MS).toISOString() };
}

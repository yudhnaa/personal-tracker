import { useMemo, useState } from "react";
import { CalendarDays, CheckSquare, Bell, ChevronDown, Plus, Trash2, Users, X } from "lucide-react";
import { taskGoogleReminder, withTaskGoogleReminder } from "./task-google-reminder";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../components/ui/select";
import styles from "./task-dialog-layout.module.css";
import { cn } from "../../lib/cn";
import { useConfirm } from "../../components/confirm-dialog";
import { IconButton } from "../../components/icon-button";
import { Modal } from "../../components/modal";
import { TaskScheduleFields } from "./task-schedule-fields";
import { TaskChecklist } from "./task-checklist";
import { STATUS_META, TASK_STATUSES, type Task } from "./task-types";
import { messages } from "../../lib/i18n";
import { useLocale } from "../../components/locale-provider";
import type { GoogleCalendarEvent, GoogleCalendarEventPatch, GoogleCalendarListItem } from "../google-calendar/types";
import { rememberGoogleCalendar } from "../google-calendar/recent-calendar";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ReminderSettingsInline, type ReminderTarget } from "../notifications/reminder-settings-dialog";

type TaskDetailDialogProps = {
  task: Task | null;
  event: GoogleCalendarEvent | null;
  googleCalendarConnected?: boolean;
  googleCalendars?: GoogleCalendarListItem[];
  onClose: () => void;
  onPatchTask?: (patch: Partial<Task>) => void;
  onDeleteTask?: () => void;
  onPatchEvent?: (patch: GoogleCalendarEventPatch) => void;
  onDeleteEvent?: () => void;
  onConvertEvent?: (event: GoogleCalendarEvent) => void;
};

export function TaskDetailDialog({
	...props
}: TaskDetailDialogProps) {
	const active = props.task ?? props.event;
	const kind = props.event ? "event" : "task";
	return (
		<TaskDetailDialogContent
			key={active ? `${kind}:${active.id}` : "closed"}
			{...props}
		/>
	);
}

function TaskDetailDialogContent({
  task,
  event,
  googleCalendarConnected = false,
  googleCalendars = [],
  onClose,
  onPatchTask,
  onDeleteTask,
  onPatchEvent,
  onDeleteEvent,
  onConvertEvent,
}: TaskDetailDialogProps) {
  const confirm = useConfirm();
  const [editingTitle, setEditingTitle] = useState(false);
  const [editingDesc, setEditingDesc] = useState(false);
  const [attendeeInput, setAttendeeInput] = useState("");
  const activeItem = task || event;
  const locale = useLocale();
  const t = messages[locale].features.todo;

  const isEvent = !!event;

  const enabledGoogleCalendars = useMemo(
    () => (googleCalendarConnected ? googleCalendars.filter((calendar) => calendar.selected) : []),
    [googleCalendarConnected, googleCalendars],
  );

  const reminderTarget = useMemo<ReminderTarget | null>(() => {
    if (task) return { itemType: "todo", itemId: task.id, label: task.title };
    if (!event) return null;
    return {
      itemType: "event",
      itemId: event.id,
      label: event.title,
      eventIdentity: {
        connectionId: event.connectionId,
        calendarId: event.calendarId,
        eventId: event.id,
      },
    };
  }, [event, task]);

  if (!activeItem) {
    return <Modal open={false} title="" onClose={onClose}>{null}</Modal>;
  }

  function commitTitle(input: HTMLInputElement) {
    const clean = input.value.trim();
    if (clean && clean !== activeItem!.title) {
      if (isEvent) onPatchEvent?.({ title: clean });
      else onPatchTask?.({ title: clean });
    } else {
      input.value = activeItem!.title;
    }
    setEditingTitle(false);
  }

  function commitDesc(input: HTMLTextAreaElement) {
    if (input.value !== (activeItem!.description || "")) {
      if (isEvent) onPatchEvent?.({ description: input.value });
      else onPatchTask?.({ description: input.value });
    }
    setEditingDesc(false);
  }

  async function handleDelete() {
    const ok = await confirm({
      title: t.detail.deleteTitle,
      message: t.detail.deleteMessage(activeItem!.title),
      confirmLabel: t.detail.deleteConfirm,
      danger: true,
    });
    if (ok) {
      if (isEvent) onDeleteEvent?.();
      else onDeleteTask?.();
      onClose();
    }
  }

  function patchDate(patch: { startAt?: string; endAt?: string; dueDate?: string; allDay?: boolean }) {
    if (isEvent) {
      const e = event!;
      let start = patch.startAt ?? e.start;
      let end = patch.endAt ?? e.end;
      const allDay = patch.allDay ?? e.allDay;
      if (!allDay) {
        const range = normalizeTimedRange(
          e.start,
          e.end,
          start,
          end,
          patch.startAt !== undefined,
          patch.endAt !== undefined,
        );
        start = range.start;
        end = range.end;
      }
      onPatchEvent?.({
        start: allDay ? start.slice(0, 10) : start,
        end: allDay ? end.slice(0, 10) : end,
        allDay,
      });
    } else {
      onPatchTask?.(patch);
    }
  }

  function patchLocation(location: string) {
    if (isEvent) onPatchEvent?.({ location });
    else onPatchTask?.({ location });
  }

  function handleCalendarChange(value: string) {
    const selected = parseCalendarSelectValue(value);
    const cal = enabledGoogleCalendars.find(
      (candidate) => candidate.connectionId === selected.connectionId && candidate.id === selected.calendarId,
    );
    if (cal) rememberGoogleCalendar(cal);
    if (isEvent) {
      if (selected.calendarId && selected.calendarId !== event?.calendarId) {
        onPatchEvent?.({ calendarId: selected.calendarId });
      }
    } else {
      onPatchTask?.({
        googleCalendarConnectionId: selected.connectionId || undefined,
        googleCalendarAccountId: cal?.googleAccountId || undefined,
        googleCalendarId: selected.calendarId || undefined,
      });
    }
  }

  const attendeeList = event?.attendees ?? [];

  function handleAddAttendee() {
    const email = attendeeInput.trim();
    if (!email || !email.includes("@") || attendeeList.includes(email)) return;
    onPatchEvent?.({ attendees: [...attendeeList, email] });
    setAttendeeInput("");
  }

  function handleRemoveAttendee(emailToRemove: string) {
    onPatchEvent?.({ attendees: attendeeList.filter((e) => e !== emailToRemove) });
  }

  const currentReminders = isEvent ? event?.reminders : taskGoogleReminder(task?.googleEventPayload);
  const reminderSelectValue = currentReminders
    ? currentReminders.useDefault
      ? "default"
      : currentReminders.minutes != null
        ? String(currentReminders.minutes)
        : "none"
    : "default";

  function handleReminderChange(val: string) {
    const reminders = val === "default"
      ? { useDefault: true }
      : { useDefault: false, minutes: val === "none" ? null : Number(val) };
    if (isEvent) onPatchEvent?.({ reminders });
    else if (task?.googleCalendarConnectionId && task.googleCalendarId) {
      onPatchTask?.({ googleEventPayload: withTaskGoogleReminder(task.googleEventPayload, reminders) });
    }
  }

  // Status pills live in the modal header
  const statusPills = !isEvent && task ? (
    <div className="flex flex-wrap gap-1.5">
      {TASK_STATUSES.map((s) => {
        const active = task.status === s;
        return (
          <button
            key={s}
            type="button"
            onClick={() => onPatchTask?.({ status: s })}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors",
              active
                ? "bg-accent-strong text-white"
                : "bg-surface-muted text-ink-soft hover:bg-surface-hover",
            )}
          >
            <span
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                active ? "bg-white/80" : STATUS_META[s].dot,
              )}
            />
            {t.columns[s]}
          </button>
        );
      })}
    </div>
  ) : (
    <div className="flex items-center">
      <span className="shrink-0 rounded-full bg-violet-100 px-3 py-1 text-xs font-semibold text-violet-700 dark:bg-violet-500/20 dark:text-violet-300">
        {t.detail.googleEvent}
      </span>
    </div>
  );

  const headerActions = (
    <div className="flex items-center gap-2">
      {isEvent && onConvertEvent && (
        <button
          type="button"
          onClick={() => {
            onConvertEvent(event!);
            onClose();
          }}
          className="rounded-full bg-surface-muted px-3 py-1 text-xs font-semibold text-ink-soft hover:bg-surface-hover hover:text-ink transition-colors"
        >
          {t.calendar.eventDetail.convertToTask}
        </button>
      )}
      <IconButton
        aria-label={t.detail.deleteTooltip}
        title={t.detail.deleteTooltip}
        onClick={handleDelete}
        className="bg-transparent text-ink-faint hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/15"
      >
        <Trash2 size={16} />
      </IconButton>
    </div>
  );

  const currentStartAt = isEvent ? event!.start : task!.startAt ?? task!.dueDate;
  const currentEndAt = isEvent ? event!.end : task!.endAt ?? "";
  const currentAllDay = isEvent ? event!.allDay : task!.allDay ?? false;
  const currentLocation = isEvent ? event!.location : task!.location;
  const currentLink = isEvent ? event!.htmlLink : task!.googleEventLink;

  return (
    <Modal
      open
      title={isEvent ? t.dialog.eventType : t.dialog.taskType}
      titleIcon={isEvent ? <CalendarDays size={17} className="text-accent-strong" /> : <CheckSquare size={17} className="text-accent-strong" />}
      onClose={onClose}
      wide
      className={styles.dialog}
      footer={
        <div className={styles.footer}>
          <div className={styles.footerRow}>
            {headerActions}
            <button type="button" onClick={onClose} className={styles.secondary}>
              {locale === "vi" ? "Đóng" : "Close"}
            </button>
          </div>
        </div>
      }
    >
      <div className={styles.body}>
        <div className={styles.main}>
          <div className={styles.title}>
        {/* Title — click to edit inline. */}
        {editingTitle ? (
          <input
            autoFocus
            defaultValue={activeItem.title}
            onBlur={(e) => commitTitle(e.currentTarget)}
            onKeyDown={(e) => {
              if (e.key === "Enter") commitTitle(e.currentTarget);
              if (e.key === "Escape") {
                e.stopPropagation();
                e.currentTarget.value = activeItem.title;
                setEditingTitle(false);
              }
            }}
            className="w-full rounded-[var(--radius-inner)] bg-surface-sunken px-3 py-2 text-lg font-semibold text-ink outline-none ring-2 ring-accent/40"
          />
        ) : (
          <button
            type="button"
            onClick={() => setEditingTitle(true)}
            className="-mx-2 block w-[calc(100%+1rem)] break-words rounded-[var(--radius-inner)] px-2 py-1 text-left text-lg font-semibold leading-snug text-ink transition-colors hover:bg-surface-sunken"
          >
            {activeItem.title}
          </button>
        )}

          </div>
          {!isEvent && <div className={styles.statuses}>{statusPills}</div>}
          <TaskScheduleFields
            startAt={currentStartAt}
            endAt={currentEndAt}
            allDay={currentAllDay}
            onChange={patchDate}
          />

        {/* Location. */}
        <div>
          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-ink-faint">
            {t.detail.locationLabel}
          </p>
          <input
            value={currentLocation ?? ""}
            onChange={(e) => patchLocation(e.target.value)}
            placeholder={t.detail.locationPlaceholder}
            className="w-full rounded-[var(--radius-inner)] bg-surface-muted px-3.5 py-2.5 text-sm text-ink outline-none transition-colors placeholder:text-ink-faint focus:bg-surface-sunken focus:ring-2 focus:ring-accent/40"
          />
        </div>

        {/* Description — click to edit inline. */}
        <div>
          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-ink-faint">
            {t.detail.descriptionLabel}
          </p>
          {editingDesc ? (
            <textarea
              autoFocus
              rows={5}
              defaultValue={activeItem.description || ""}
              onBlur={(e) => commitDesc(e.currentTarget)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.stopPropagation();
                  e.currentTarget.value = activeItem.description || "";
                  setEditingDesc(false);
                }
              }}
              placeholder={t.detail.descriptionPlaceholder}
              className={styles.description}
            />
          ) : (
            <div
              role="button"
              tabIndex={0}
              onClick={() => setEditingDesc(true)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setEditingDesc(true);
                }
              }}
              className={cn(
                styles.description,
                activeItem.description ? "prose prose-sm dark:prose-invert max-w-none text-ink" : "text-ink-faint",
              )}
            >
              {activeItem.description ? (
                <ReactMarkdown remarkPlugins={[remarkGfm]}>
                  {activeItem.description}
                </ReactMarkdown>
              ) : (
                t.detail.descriptionPlaceholder
              )}
            </div>
          )}
        </div>

        {/* Checklist. */}
        {!isEvent && task && (
          <div className={styles.checklist}>
            <TaskChecklist
              items={task.checklist ?? []}
              onChange={(checklist) => onPatchTask?.({ checklist })}
            />
          </div>
        )}

        {/* Attendees (Google event only) */}
        {isEvent && (
          <div>
            <label className="block text-xs font-medium uppercase tracking-wide text-ink-faint mb-1.5 flex items-center gap-1.5">
              <Users size={13} />
              {t.detail.attendeesLabel}
            </label>
            <div className="space-y-2">
              {attendeeList.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {attendeeList.map((email) => (
                    <span
                      key={email}
                      className="inline-flex items-center gap-1.5 rounded-full bg-surface-muted px-2.5 py-1 text-xs text-ink"
                    >
                      <span>{email}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveAttendee(email)}
                        className="text-ink-faint hover:text-red-500 transition-colors"
                      >
                        <X size={12} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <div className="flex gap-2">
                <input
                  type="email"
                  value={attendeeInput}
                  onChange={(e) => setAttendeeInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddAttendee();
                    }
                  }}
                  placeholder={t.detail.attendeesPlaceholder}
                  className="flex-1 h-9 px-3 rounded-[var(--radius-inner)] bg-surface-sunken border border-surface-muted text-sm text-ink outline-none focus:ring-2 focus:ring-accent/40 placeholder:text-ink-faint"
                />
                <button
                  type="button"
                  onClick={handleAddAttendee}
                  className="px-3 h-9 rounded-[var(--radius-inner)] bg-surface-muted hover:bg-surface-hover text-ink text-xs font-semibold transition-colors flex items-center gap-1"
                >
                  <Plus size={14} />
                </button>
              </div>
            </div>
          </div>
        )}

        </div>
        <aside className={styles.side}>
          <p className={styles.sideHeading}>{locale === "vi" ? "Lịch & thông báo" : "Calendar & notifications"}</p>
        {/* Google Calendar */}
        {googleCalendarConnected && (isEvent || task?.googleCalendarId || task?.dueDate || task?.startAt) ? (
          <div>
            <label className="block text-xs font-medium uppercase tracking-wide text-ink-faint mb-1.5 flex items-center gap-1.5">
              {t.detail.calendarLabel}
            </label>
            {enabledGoogleCalendars.length ? (
              <div className="relative">
                <select
                  value={
                    isEvent
                      ? calendarSelectValue(event?.connectionId, event?.calendarId)
                      : calendarSelectValue(task?.googleCalendarConnectionId, task?.googleCalendarId)
                  }
                  onChange={(e) => handleCalendarChange(e.target.value)}
                  className="w-full h-10 pl-3 pr-8 rounded-[var(--radius-inner)] bg-surface-sunken border border-surface-muted text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent/40 cursor-pointer appearance-none"
                >
                  {!isEvent && <option value="">{t.dialog.localOnlyOption}</option>}
                  {enabledGoogleCalendars.map((calendar) => (
                    <option
                      key={`${calendar.connectionId}:${calendar.id}`}
                      value={calendarSelectValue(calendar.connectionId, calendar.id)}
                    >
                      {calendar.googleEmail} - {calendar.summary}
                    </option>
                  ))}
                </select>
                <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-ink-faint">
                  <ChevronDown size={14} />
                </div>
              </div>
            ) : (
              <p className="rounded-[var(--radius-inner)] bg-surface-sunken px-3 py-2 text-sm text-ink-faint">
                {t.dialog.noSyncedCalendars}
              </p>
            )}
          </div>
        ) : null}

          {reminderTarget ? (
            <div>
              <p className={styles.reminderLabel}>{locale === "vi" ? "Nhắc nhở Personal Tracker" : "Personal Tracker reminder"}</p>
              <ReminderSettingsInline target={reminderTarget} />
            </div>
          ) : null}
        {/* Google reminders belong to events and calendar-linked tasks. */}
        {(isEvent || (task?.googleCalendarConnectionId && task.googleCalendarId)) && (
          <div>
            <label className="block text-xs font-medium uppercase tracking-wide text-ink-faint mb-1.5 flex items-center gap-1.5">
              <Bell size={13} />
              {locale === "vi" ? "Nhắc nhở Google Calendar" : "Google Calendar reminder"}
            </label>
            <div className="relative">
            <Select value={reminderSelectValue} onValueChange={handleReminderChange}>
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
            <p className="mt-1.5 text-xs text-ink-faint">
              {locale === "vi"
                ? "Tùy chọn này được lưu trực tiếp trên sự kiện Google Calendar."
                : "This setting is saved directly on the Google Calendar event."}
            </p>
          </div>
        )}

        {/* Advanced / Meta */}
        <details className="group rounded-[var(--radius-inner)] border border-surface-muted [&_summary::-webkit-details-marker]:hidden">
          <summary className="cursor-pointer px-3.5 py-2.5 text-sm font-medium text-ink-faint outline-none transition-colors hover:text-ink">
            {t.detail.advancedLabel}
          </summary>
          <div className="border-t border-surface-muted px-3.5 py-3 text-sm text-ink-soft">
            <p className="mb-2">
              {t.detail.advancedDescription}
            </p>
            {currentLink ? (
              <a href={currentLink} target="_blank" rel="noreferrer" className="text-accent hover:underline font-medium">
                {t.detail.openGoogleCalendar}
              </a>
            ) : (
              <p className="text-ink-faint italic">{t.detail.syncToAccessAdvanced}</p>
            )}
          </div>
        </details>
        </aside>
      </div>
    </Modal>
  );
}

const MIN_EVENT_DURATION_MS = 30 * 60 * 1000;

function normalizeTimedRange(
  previousStart: string,
  previousEnd: string,
  nextStart: string,
  nextEnd: string,
  startChanged: boolean,
  endChanged: boolean,
) {
  const startMs = Date.parse(nextStart);
  const endMs = Date.parse(nextEnd);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs > startMs) {
    return { start: nextStart, end: nextEnd };
  }

  const previousDuration = Math.max(
    MIN_EVENT_DURATION_MS,
    Date.parse(previousEnd) - Date.parse(previousStart) || MIN_EVENT_DURATION_MS,
  );
  if (startChanged && !endChanged) {
    return { start: nextStart, end: new Date(startMs + previousDuration).toISOString() };
  }
  if (endChanged && !startChanged) {
    return { start: new Date(endMs - previousDuration).toISOString(), end: nextEnd };
  }
  return { start: nextStart, end: new Date(startMs + MIN_EVENT_DURATION_MS).toISOString() };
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

import { Bell, Check, ChevronDown, Flame, Plus, Repeat, X } from "lucide-react";
import { useState } from "react";
import { BentoCard } from "../../components/bento-card";
import { Tooltip } from "../../components/ui/tooltip";
import { cn } from "../../lib/cn";
import { todayIso } from "../../lib/date";
import { currentStreak, currentWeekDays, useHabits, type Habit } from "./use-habits";
import { messages } from "../../lib/i18n";
import { useLocale } from "../../components/locale-provider";
import { ReminderSettingsFields, ReminderSettingsInline, type ReminderTarget } from "../notifications/reminder-settings-dialog";
import { defaultReminderSettings, persistCreatedReminder } from "../notifications/reminder-settings";

/** Daily habit tracker: check off today, streak badge, weekly M-T-W-T-F-S-S calendar row. */
export function HabitCard({
  className,
  editMode,
  onHide,
}: {
  className?: string;
  editMode?: boolean;
  onHide?: () => void;
}) {
  const { habits, addHabit, removeHabit, toggleToday } = useHabits();
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [partialSaveError, setPartialSaveError] = useState(false);
  const [createReminder, setCreateReminder] = useState(() => defaultReminderSettings("habit", "new"));
  const [createReminderOpen, setCreateReminderOpen] = useState(false);
  const [reminderTarget, setReminderTarget] = useState<ReminderTarget | null>(null);
  const locale = useLocale();
  const t = messages[locale].features.habits;

  async function submit() {
    if (saving || !draft.trim()) return;
    if (createReminder.enabled && createReminder.activeDays.length === 0) {
      setSaveError(true);
      return;
    }
    setSaving(true);
    setSaveError(false);
    setPartialSaveError(false);
    try {
      const saved = await addHabit(draft);
      if (!saved) {
        setSaveError(true);
        return;
      }
      setDraft("");
      try {
        await persistCreatedReminder(createReminder, saved.id);
        setCreateReminder(defaultReminderSettings("habit", "new"));
        setCreateReminderOpen(false);
      } catch {
        setPartialSaveError(true);
        setReminderTarget({ itemType: "habit", itemId: saved.id, label: saved.name });
      }
    } catch {
      setSaveError(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <BentoCard
      icon={Repeat}
      title={t.title}
      scrollBody={false}
      className={className}
      editMode={editMode}
      onHide={onHide}
      action={
        <span className="text-[11px] font-mono text-slate-500">
          {habits.length} {locale === "vi" ? "hoạt động" : "active"}
        </span>
      }
    >
      <div className="flex h-full min-h-0 flex-col overflow-hidden">
        <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-0.5 custom-scrollbar">
          {habits.length === 0 ? (
            <p className="grid flex-1 place-items-center text-center text-xs text-slate-400 whitespace-pre-line py-4">
              {t.empty}
            </p>
          ) : (
            habits.map((h) => {
              const reminderOpen = reminderTarget?.itemId === h.id;
              return (
                <div key={h.id} className="min-w-0 space-y-2">
                  <HabitRow
                    habit={h}
                    onToggle={() => toggleToday(h.id)}
                    onReminder={() => setReminderTarget(reminderOpen
                      ? null
                      : { itemType: "habit", itemId: h.id, label: h.name })}
                    onRemove={() => removeHabit(h.id)}
                  />
                  {reminderOpen && reminderTarget ? (
                    <ReminderSettingsInline target={reminderTarget} className="min-w-0 max-w-full overflow-hidden bg-surface-muted/40" />
                  ) : null}
                </div>
              );
            })
          )}
        </div>

        {/* Inline Add Habit Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
          className="mt-2 shrink-0 border-t border-slate-100 pt-2 dark:border-slate-800"
        >
          <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-md p-1 focus-within:border-slate-400 dark:focus-within:border-slate-500 focus-within:bg-white dark:focus-within:bg-slate-800 transition-colors">
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={t.placeholder}
              className="flex-1 text-xs bg-transparent border-0 focus:ring-0 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-2 py-1 outline-none"
            />
            <button
              type="submit"
              disabled={saving || !draft.trim()}
              title={t.addTooltip}
              aria-label={t.addTooltip}
              className="w-7 h-7 flex items-center justify-center rounded-md bg-[#0f172a] dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white active:bg-slate-950 transition-colors shadow-xs shrink-0 disabled:opacity-50"
            >
              <Plus size={14} strokeWidth={2.2} />
            </button>
          </div>
          <div className="mt-1.5 min-w-0">
            <button
              type="button"
              onClick={() => setCreateReminderOpen((open) => !open)}
              aria-expanded={createReminderOpen}
              className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-xs text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-200"
            >
              <Bell size={13} className="shrink-0" />
              <span className="min-w-0 flex-1 truncate text-[11px] text-slate-400 dark:text-slate-500">
                {habitReminderSummary(createReminder, locale)}
              </span>
              <ChevronDown size={13} className={cn("shrink-0 transition-transform", createReminderOpen && "rotate-180")} />
            </button>
            {createReminderOpen ? (
              <div className="mt-1 min-w-0 border-t border-slate-100 pt-1.5 dark:border-slate-800">
                <ReminderSettingsFields
                  settings={createReminder}
                  onChange={setCreateReminder}
                  error={createReminder.enabled && createReminder.activeDays.length === 0
                    ? (locale === "vi" ? "Chọn ít nhất một ngày hoạt động." : "Select at least one active day.")
                    : null}
                />
              </div>
            ) : null}
          </div>
          {saveError ? <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{t.saveError}</p> : null}
          {partialSaveError ? (
            <p role="alert" className="mt-1 text-xs text-rose-600 dark:text-rose-400">
              {locale === "vi"
                ? "Thói quen đã được tạo, nhưng chưa lưu được nhắc nhở. Hãy thử lại trong phần Nhắc của thói quen vừa tạo."
                : "The habit was created, but its reminder could not be saved. Retry in the new habit's Reminder section."}
            </p>
          ) : null}
        </form>
      </div>
    </BentoCard>
  );
}

function HabitRow({
  habit,
  onToggle,
  onReminder,
  onRemove,
}: {
  habit: Habit;
  onToggle: () => void;
  onReminder: () => void;
  onRemove: () => void;
}) {
  const doneToday = habit.done.includes(todayIso());
  const streak = currentStreak(habit.done);
  const locale = useLocale();
  const t = messages[locale].features.habits;
  const weekDays = currentWeekDays(habit.done, t.weekdays);

  return (
    <div className="group flex w-full items-center gap-2 rounded-md px-1.5 py-1.5 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <button
            type="button"
            onClick={onToggle}
            aria-label={doneToday ? t.unmarkTooltip : t.markTooltip}
            className={cn(
              "flex h-5 w-5 shrink-0 items-center justify-center rounded-md transition-colors",
              doneToday
                ? "bg-[#15803d] text-white"
                : "border border-slate-300 dark:border-slate-600 text-transparent hover:border-slate-400"
            )}
          >
            <Check size={11} strokeWidth={3} />
          </button>
          <span className={cn("truncate text-xs font-medium", doneToday ? "text-slate-900 dark:text-slate-100" : "text-slate-700 dark:text-slate-300")}>
            {habit.name}
          </span>
        </div>

        <div className="hidden shrink-0 items-center gap-0.5 sm:flex" aria-label={t.thisWeek}>
          {weekDays.map((d, i) => (
            <span
              key={i}
              title={`${d.iso} · ${d.letter}`}
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                d.done ? "bg-emerald-600 dark:bg-emerald-400" : "bg-slate-200 dark:bg-slate-700"
              )}
            />
          ))}
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          <span className="inline-flex h-7 items-center gap-0.5 px-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400" title={t.streakDays(streak)}>
            <Flame size={12} />
            {streak}
          </span>
          <Tooltip label={locale === "vi" ? "Cài đặt nhắc nhở" : "Reminder settings"}>
            <button
              type="button"
              onClick={onReminder}
              aria-label={locale === "vi" ? "Cài đặt nhắc nhở" : "Reminder settings"}
              data-reminder-action="always-visible"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-emerald-50 hover:text-emerald-700 dark:hover:bg-emerald-950/50 dark:hover:text-emerald-300"
            >
              <Bell size={13} />
            </button>
          </Tooltip>
          <Tooltip label={t.deleteTooltip}>
            <button
              type="button"
              onClick={onRemove}
              aria-label={t.deleteTooltip}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-300 opacity-70 transition-colors hover:bg-rose-50 hover:text-rose-600 group-hover:opacity-100 dark:text-slate-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
            >
              <X size={13} />
            </button>
          </Tooltip>
        </div>
    </div>
  );
}

function habitReminderSummary(
  settings: ReturnType<typeof defaultReminderSettings>,
  locale: "en" | "vi",
) {
  if (!settings.enabled) return "None";
  const days = settings.activeDays.length;
  const dayLabel = days === 7
    ? (locale === "vi" ? "Hằng ngày" : "Every day")
    : (locale === "vi" ? `${days} ngày` : `${days} days`);
  return `${settings.reminderTime ?? "08:00"} · ${dayLabel}`;
}

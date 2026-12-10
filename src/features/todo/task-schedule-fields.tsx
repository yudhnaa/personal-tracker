import { useState } from "react";
import { accountDate, accountDateTimeToInstant, zonedParts } from "../../lib/account-time-zone";
import { useLocale } from "../../components/locale-provider";
import { messages } from "../../lib/i18n";
import styles from "./task-dialog-layout.module.css";

export type TaskSchedulePatch = {
  startAt: string;
  endAt: string;
  dueDate: string;
  allDay: boolean;
};

type ScheduleFieldsProps = {
  startAt: string;
  endAt: string;
  allDay: boolean;
  onChange: (patch: TaskSchedulePatch) => void;
};

function datePart(value: string, allDay = false) {
  if (allDay) return value.slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : accountDate(date);
}

function timePart(value: string) {
  if (!value.includes("T")) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : zonedParts(date).time;
}

/** Local date/time controls; API boundaries continue to receive ISO instants or all-day dates. */
export function TaskScheduleFields({ startAt, endAt, allDay, onChange }: ScheduleFieldsProps) {
  const locale = useLocale();
  const vi = locale === "vi";
  const t = messages[locale].features.todo.dialog;
  const [rememberedTimes, setRememberedTimes] = useState(() => ({
    start: (!allDay && timePart(startAt)) || "09:00",
    end: (!allDay && timePart(endAt)) || "10:00",
  }));
  const [adjusted, setAdjusted] = useState(false);
  const [scheduleError, setScheduleError] = useState("");
  const startDate = datePart(startAt, allDay);
  const endDate = datePart(endAt, allDay);
  const startTime = allDay ? rememberedTimes.start : timePart(startAt) || rememberedTimes.start;
  const endTime = allDay ? rememberedTimes.end : timePart(endAt) || rememberedTimes.end;

  function commit(dates: { start: string; end: string }, times: { start: string; end: string }, nextAllDay: boolean) {
    let start = dates.start;
    let end = dates.end;
    let corrected = false;
    if (!nextAllDay) {
      const resolve = (date: string, time: string, previous: string) => {
        if (!date) return "";
        if (!allDay && previous && datePart(previous) === date && timePart(previous) === time) return previous;
        return accountDateTimeToInstant(date, time);
      };
      try {
        start = resolve(dates.start, times.start, startAt);
        end = resolve(dates.end, times.end, endAt);
      } catch {
        setScheduleError(vi ? "Giờ này không tồn tại trong múi giờ tài khoản. Hãy chọn giờ khác." : "This time does not exist in the account timezone. Choose another time.");
        return;
      }
      if (start && end && Date.parse(end) <= Date.parse(start)) {
        end = new Date(Date.parse(start) + 30 * 60 * 1000).toISOString();
        times = { ...times, end: timePart(end) };
        corrected = true;
      }
    }
    setScheduleError("");
    setRememberedTimes(times);
    setAdjusted(corrected);
    onChange({ startAt: start, endAt: end, dueDate: dates.start, allDay: nextAllDay });
  }

  return (
    <div className={styles.schedule}>
      <div className={styles.scheduleHeading}>
        <span>{t.dateTimeLabel}</span>
        <label className={styles.allDay}>
          <input
            type="checkbox"
            checked={allDay}
            onChange={(e) => commit({ start: startDate, end: endDate }, { start: startTime, end: endTime }, e.target.checked)}
          />
          {t.allDayLabel}
        </label>
      </div>
      <div className={styles.scheduleRows}>
        {([
          { key: "start", label: vi ? "Bắt đầu" : "Starts", date: startDate, time: startTime },
          { key: "end", label: vi ? "Kết thúc" : "Ends", date: endDate, time: endTime },
        ] as const).map((row) => (
          <div className={styles.scheduleRow} key={row.key}>
            <span>{row.label}</span>
            <input
              type="date"
              aria-label={`${row.label} ${vi ? "ngày" : "date"}`}
              value={row.date}
              onChange={(e) => commit(
                { start: startDate, end: endDate, [row.key]: e.target.value },
                { start: startTime, end: endTime },
                allDay,
              )}
            />
            <input
              type="time"
              aria-label={`${row.label} ${vi ? "giờ" : "time"}`}
              value={row.time}
              disabled={allDay}
              onChange={(e) => {
                if (!e.target.value) return;
                commit(
                  { start: startDate, end: endDate },
                  { start: startTime, end: endTime, [row.key]: e.target.value },
                  allDay,
                );
              }}
            />
          </div>
        ))}
      </div>
      {scheduleError ? <p role="alert" className={styles.scheduleNotice}>{scheduleError}</p> : null}
      {adjusted ? (
        <p className={styles.scheduleNotice} role="status">
          {vi ? "Thời gian kết thúc đã được đặt sau thời gian bắt đầu 30 phút." : "End adjusted to 30 minutes after start."}
        </p>
      ) : null}
    </div>
  );
}

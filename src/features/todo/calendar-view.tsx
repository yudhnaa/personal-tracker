import {
	CalendarClock,
	ChevronLeft,
	ChevronRight,
	Plus,
	RefreshCw,
	ListChecks,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { cn } from "../../lib/cn";
import { toIsoDate, todayIso } from "../../lib/date";
import { accountDate, getAccountTimeZone, shiftDate } from "../../lib/account-time-zone";
import { useAccountTimeZone } from "../../components/account-time-zone-provider";
import { IconButton } from "../../components/icon-button";
import { Modal } from "../../components/modal";
import { Tooltip } from "../../components/ui/tooltip";
import type { Task } from "./task-types";
import { messages, type Locale } from "../../lib/i18n";
import { useLocale } from "../../components/locale-provider";
import type { UseGoogleCalendarResult } from "../google-calendar/use-google-calendar";
import type { GoogleCalendarEvent } from "../google-calendar/types";

type CalendarViewProps = {
	tasks: Task[];
	googleCalendar: UseGoogleCalendarResult;
	onOpenTask: (task: Task) => void;
	onOpenEvent: (event: GoogleCalendarEvent) => void;
	onCreateOn: (dateIso: string) => void;
	onConvertEvent?: (event: GoogleCalendarEvent) => void | Promise<void>;
	onToggleTaskStatus?: (taskId: string, done: boolean) => void;
};

export function CalendarView({
	tasks,
	googleCalendar,
	onOpenTask,
	onOpenEvent,
	onCreateOn,
	onConvertEvent,
	onToggleTaskStatus,
}: CalendarViewProps) {
	const { timeZone } = useAccountTimeZone();
	const [cursor, setCursor] = useState(() => {
		const d = new Date(todayIso() + "T12:00:00");
		return { year: d.getFullYear(), month: d.getMonth() };
	});
	const locale = useLocale();
	const t = messages[locale].features.todo;
	const [dayView, setDayView] = useState<string | null>(null);
	const [selectedDay, setSelectedDay] = useState(todayIso);
	const [convertingDay, setConvertingDay] = useState<string | null>(null);

	const getSpanDates = useCallback(function getSpanDates(
		startStr: string,
		endStr: string | null | undefined,
		isGoogleAllDay: boolean,
	): string[] {
		const startIso = calendarDateKey(startStr, isGoogleAllDay, timeZone);
		if (!endStr) return [startIso];
		const endIso = calendarDateKey(endStr, isGoogleAllDay, timeZone);
		if (startIso === endIso) return [startIso];

		const dates: string[] = [];
		const startD = new Date(startIso + "T00:00:00");
		const endD = new Date(endIso + "T00:00:00");

		if (isGoogleAllDay) {
			endD.setDate(endD.getDate() - 1);
		}

		if (startD > endD) return [startIso];

		const current = new Date(startD);
		while (current <= endD) {
			dates.push(toIsoDate(current));
			current.setDate(current.getDate() + 1);
		}
		return dates.length > 0 ? dates : [startIso];
	}, [timeZone]);

	const byDate = useMemo(() => {
		const map = new Map<string, Task[]>();
		for (const t of tasks) {
			const startStr = t.allDay ? t.dueDate || t.startAt : t.startAt || t.dueDate;
			if (!startStr) continue;
			const dates = getSpanDates(startStr, t.endAt, t.allDay ?? false);
			for (const dateKey of dates) {
				const list = map.get(dateKey) ?? [];
				list.push(t);
				map.set(dateKey, list);
			}
		}
		return map;
	}, [tasks, getSpanDates]);

	const linkedEventIds = useMemo(() => {
		const keys = new Set<string>();
		for (const task of tasks) {
			if (!task.googleCalendarId || !task.googleEventId) continue;
			const calendarIds = new Set([task.googleCalendarId]);
			if (task.googleCalendarId.includes("@")) calendarIds.add("primary");
			for (const calendarId of calendarIds) {
				if (task.googleCalendarAccountId) {
					keys.add(eventKey(task.googleCalendarAccountId, calendarId, task.googleEventId));
				}
				if (task.googleCalendarConnectionId) {
					keys.add(eventKey(task.googleCalendarConnectionId, calendarId, task.googleEventId));
				}
			}
		}
		return keys;
	}, [tasks]);

	const eventsByDate = useMemo(() => {
		const map = new Map<string, GoogleCalendarEvent[]>();
		for (const event of googleCalendar.events) {
			if (
				linkedEventIds.has(eventKey(event.googleAccountId, event.calendarId, event.id)) ||
				linkedEventIds.has(eventKey(event.connectionId, event.calendarId, event.id))
			) {
				continue;
			}

			const isPending = tasks.some(
				(t) =>
					(t.googleCalendarAccountId ?? t.googleCalendarConnectionId) === event.googleAccountId &&
					t.googleCalendarId === event.calendarId &&
					!t.googleEventId &&
					t.title === event.title,
			);
			if (isPending) continue;

			const dates = getSpanDates(event.start, event.end, event.allDay);
			for (const iso of dates) {
				const list = map.get(iso) ?? [];
				list.push(event);
				map.set(iso, list);
			}
		}
		for (const [iso, events] of map) {
			map.set(
				iso,
				events.sort((a, b) => eventSortKey(a).localeCompare(eventSortKey(b))),
			);
		}
		return map;
	}, [googleCalendar.events, linkedEventIds, tasks, getSpanDates]);

	const cells = useMemo(
		() => buildMonthCells(cursor.year, cursor.month),
		[cursor],
	);
	const setVisibleRange = googleCalendar.setVisibleRange;

	useEffect(() => {
		const first = cells[0]?.iso;
		const last = cells[cells.length - 1]?.iso;
		// The API date-only range is UTC. Pad it to include account-zone instants at either edge.
		if (first && last) setVisibleRange({ start: shiftDate(first, -1), end: shiftDate(last, 1) });
	}, [cells, setVisibleRange]);

	function shift(delta: number) {
		const next = new Date(cursor.year, cursor.month + delta, 1);
		const day = Math.min(new Date(selectedDay + "T00:00:00").getDate(), new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate());
		setCursor({ year: next.getFullYear(), month: next.getMonth() });
		setSelectedDay(toIsoDate(new Date(next.getFullYear(), next.getMonth(), day)));
	}

	const today = todayIso();
	function selectMobileDay(iso: string) {
		setSelectedDay(iso);
		const date = new Date(iso + "T00:00:00");
		if (date.getMonth() !== cursor.month || date.getFullYear() !== cursor.year) {
			setCursor({ year: date.getFullYear(), month: date.getMonth() });
		}
		setBannerMessage(null);
	}
	const mobileItems = buildDayItems(byDate.get(selectedDay) ?? [], eventsByDate.get(selectedDay) ?? []);

	const dayItemsInView = useMemo(
		() => buildDayItems(
			dayView ? (byDate.get(dayView) ?? []) : [],
			dayView ? (eventsByDate.get(dayView) ?? []) : [],
		),
		[byDate, dayView, eventsByDate],
	);
	const dayEventsInView = dayView ? (eventsByDate.get(dayView) ?? []) : [];

	const googleConnected =
		googleCalendar.connection.connected;

	const [dayFilter, setDayFilter] = useState<"all" | "event" | "task">("all");
	const [bannerMessage, setBannerMessage] = useState<string | null>(null);

	function showToast(msg: string) {
		setBannerMessage(msg);
		window.setTimeout(() => {
			setBannerMessage((prev) => (prev === msg ? null : prev));
		}, 3500);
	}

	function shiftDay(deltaDays: number) {
		if (!dayView) return;
		const d = new Date(dayView + "T00:00:00");
		d.setDate(d.getDate() + deltaDays);
		setDayView(toIsoDate(d));
	}

	const allDayItems = dayItemsInView;
	const filteredDayItems = useMemo(() => {
		if (dayFilter === "all") return allDayItems;
		return allDayItems.filter((i) => i.kind === dayFilter);
	}, [allDayItems, dayFilter]);

	const countAll = allDayItems.length;
	const countEvents = dayEventsInView.length;
	const countTasks = allDayItems.filter((i) => i.kind === "task").length;

	async function convertAllDayEvents(date = dayView) {
		const events = date ? (eventsByDate.get(date) ?? []) : [];
		if (!date || !onConvertEvent || events.length === 0 || convertingDay) {
			showToast(t.calendar.noEventsToConvert);
			return;
		}
		setConvertingDay(date);
		try {
			await Promise.all(events.map((event) => onConvertEvent(event)));
			showToast(t.calendar.allEventsConverted);
		} finally {
			setConvertingDay(null);
		}
	}

	async function handleConvertSingle(event: GoogleCalendarEvent) {
		if (!onConvertEvent) return;
		await onConvertEvent(event);
		showToast(t.calendar.convertedEventSuccess(event.title || "Event"));
	}

	return (
		<>
			<div className="flex h-full min-h-0 flex-col overflow-y-auto overscroll-contain sm:overflow-visible">
				<div className="mb-3 flex shrink-0 items-center justify-between gap-2">
					<h3 className="text-sm font-semibold text-ink">
						{t.calendar.months[cursor.month]} {cursor.year}
					</h3>
					<div className="flex items-center gap-1.5">
						{googleConnected ? (
							<IconButton
								aria-label={t.calendar.syncNow}
								disabled={googleCalendar.syncing}
								className="h-11 w-11 sm:h-9 sm:w-9"
								title={t.calendar.syncNow}
								onClick={() => void googleCalendar.syncNow()}
							>
								<RefreshCw
									size={16}
									className={googleCalendar.syncing ? "animate-spin" : ""}
								/>
							</IconButton>
						) : null}
						<IconButton
							aria-label={t.calendar.prevMonth}
							className="h-11 w-11 sm:h-9 sm:w-9"
							onClick={() => shift(-1)}
						>
							<ChevronLeft size={18} />
						</IconButton>
						<IconButton
							aria-label={t.calendar.nextMonth}
							className="h-11 w-11 sm:h-9 sm:w-9"
							onClick={() => shift(1)}
						>
							<ChevronRight size={18} />
						</IconButton>
					</div>
				</div>

				<div className="mb-1.5 grid shrink-0 grid-cols-7 gap-1 sm:gap-2">
					{t.calendar.weekdays.map((d, index) => (
						<div
							key={index}
							className="text-center text-[11px] font-medium text-ink-faint"
						>
							{d}
						</div>
					))}
				</div>

				<div className="grid shrink-0 grid-cols-7 gap-1 sm:hidden" aria-label={t.calendar.months[cursor.month]} data-mobile-calendar="month">
					{cells.map((cell) => {
						const tasks = byDate.get(cell.iso) ?? [];
						const events = eventsByDate.get(cell.iso) ?? [];
						const count = tasks.length + events.length;
						return (
							<button key={cell.iso} type="button" onClick={() => selectMobileDay(cell.iso)}
								aria-pressed={selectedDay === cell.iso}
								aria-current={cell.iso === today ? "date" : undefined}
								aria-label={`${formatFullDate(cell.iso, locale)}, ${count} ${locale === "vi" ? "mục" : "items"}`}
								className={cn("flex min-h-11 min-w-0 flex-col items-center justify-center gap-1 rounded-xl text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
									selectedDay === cell.iso ? "bg-accent-strong font-semibold text-white" : cell.iso === today ? "bg-accent-soft font-semibold text-accent-ink" : cell.inMonth ? "text-ink hover:bg-surface-muted" : "text-ink-faint/50 hover:bg-surface-muted")}>
								<span>{cell.day}</span>
								<span className="flex h-1 items-center gap-0.5" aria-hidden="true">
									{tasks.length > 0 && <span className={cn("h-1 w-1 rounded-full", selectedDay === cell.iso ? "bg-white" : "bg-emerald-600 dark:bg-emerald-400")} />}
									{events.length > 0 && <span className={cn("h-1 w-1 rounded-full", selectedDay === cell.iso ? "bg-white/60" : "bg-sky-500")} />}
								</span>
							</button>
						);
					})}
				</div>
				<div className="mb-2 mt-1 flex shrink-0 items-center justify-between gap-2 sm:hidden">
					<div className="flex flex-wrap items-center gap-3 text-[11px] text-ink-faint">
						<span className="inline-flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />{t.calendar.filterTasks}</span>
						<span className="inline-flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-sky-500" />{t.calendar.filterEvents}</span>
					</div>
					<button type="button" onClick={() => selectMobileDay(today)} className="min-h-10 shrink-0 rounded-lg px-2 text-xs font-semibold text-accent-ink hover:bg-accent-soft">{t.calendar.today}</button>
				</div>
				<div className="shrink-0 sm:hidden">
					<MobileDayAgenda date={selectedDay} items={mobileItems} locale={locale}
						onOpenTask={onOpenTask} onOpenEvent={onOpenEvent} onCreate={() => onCreateOn(selectedDay)}
						onToggleTaskStatus={onToggleTaskStatus} onConvertEvent={onConvertEvent ? handleConvertSingle : undefined}
						onConvertAll={onConvertEvent ? () => void convertAllDayEvents(selectedDay) : undefined}
						converting={convertingDay !== null} banner={bannerMessage} />
				</div>
				<div className="hidden min-h-0 flex-1 auto-rows-[minmax(88px,1fr)] grid-cols-7 gap-2 overflow-y-auto sm:grid">
					{cells.map((cell) => {
						const dayTasks = byDate.get(cell.iso) ?? [];
						const dayEvents = eventsByDate.get(cell.iso) ?? [];
						const dayItems = buildDayItems(dayTasks, dayEvents);
						return (
							<div
								key={cell.iso}
								onClick={() => {
									setDayFilter("all");
									setBannerMessage(null);
									setDayView(cell.iso);
								}}
								className={cn(
									"flex min-h-0 flex-col gap-1 overflow-hidden rounded-[0.85rem] p-1.5 text-left transition-colors",
									cell.inMonth
										? "bg-surface-sunken hover:bg-surface-muted"
										: "bg-transparent",
								)}
							>
								<button
									type="button"
									aria-label={formatFullDate(cell.iso, locale)}
									className={cn(
										"grid h-5 w-5 place-items-center rounded-full text-[11px] font-medium",
										cell.iso === today
											? "bg-accent-strong text-white"
											: cell.inMonth
												? "text-ink-soft"
												: "text-ink-faint/60",
									)}
								>
									{cell.day}
								</button>
								<div className="flex min-h-0 flex-1 flex-col gap-1 overflow-hidden">
									{dayItems.slice(0, 3).map((item) => (
										<Tooltip
											key={item.kind === "task" ? `task-${item.task.id}` : `event-${item.event.connectionId}-${item.event.calendarId}-${item.event.id}`}
											label={<CalendarItemDetails item={item} locale={locale} />}
										>
											<button
												type="button"
												onClick={(e) => {
													e.stopPropagation();
													if (item.kind === "task") onOpenTask(item.task);
													else onOpenEvent(item.event);
												}}
												className={cn(
													"flex w-full cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-left text-[10px] font-medium leading-tight outline-none focus-visible:ring-2 focus-visible:ring-offset-1",
													item.kind === "task"
														? "border border-accent/20 bg-accent-soft text-accent-ink focus-visible:ring-accent"
														: "bg-sky-50 text-sky-700 focus-visible:ring-sky-500 dark:bg-sky-950/50 dark:text-sky-300",
													item.kind === "task" && item.task.status === "done" && "opacity-75",
												)}
											>
												{item.kind === "event" && <CalendarClock size={10} className="shrink-0" aria-hidden="true" />}
												<span className={cn("truncate", item.kind === "task" && item.task.status === "done" && "line-through")}>
													{item.kind === "task" ? item.task.title : `${formatEventTimeRange(item.event, locale)} ${item.event.title}`}
												</span>
												{item.kind === "task" && item.task.source === "google" && (
													<CalendarClock size={10} className="shrink-0 opacity-60" aria-hidden="true" />
												)}
											</button>
										</Tooltip>
									))}
									{dayItems.length > 3 ? (
										<span className="px-1 text-[10px] text-ink-faint">
											+{dayItems.length - 3}
										</span>
									) : null}
								</div>
							</div>
						);
					})}
				</div>
			</div>

			<Modal
				open={dayView !== null}
				title={
					<div className="flex flex-col gap-3">
						<div className="flex flex-wrap items-center gap-2.5">
							<h3 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
								{dayView ? formatFullDate(dayView, locale) : ""}
							</h3>
							{onConvertEvent && dayEventsInView.length > 0 ? (
								<button
									type="button"
									onClick={() => void convertAllDayEvents()}
									disabled={convertingDay === dayView}
									className="group inline-flex items-center gap-1.5 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 px-3 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-all active:scale-95 disabled:cursor-wait disabled:opacity-60"
									title={t.calendar.convertAllEventsToTasks}
								>
									<ListChecks size={14} className="text-slate-500 dark:text-slate-400 group-hover:text-slate-800 dark:group-hover:text-white transition-colors" />
									<span>{t.calendar.convertAllEventsToTasks}</span>
								</button>
							) : null}
						</div>
						{/* Sub-filter bar & Date navigation controls */}
						<div className="flex items-center justify-between border-t border-slate-100 dark:border-slate-800 pt-2.5 text-xs">
							{/* Filter Tabs */}
							<div className="flex items-center gap-1.5" role="tablist">
								<button
									type="button"
									onClick={() => setDayFilter("all")}
									className={cn(
										"px-2.5 py-1 rounded-md text-xs font-medium transition-colors",
										dayFilter === "all"
											? "bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-semibold"
											: "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800",
									)}
								>
									{t.calendar.filterAll}{" "}
									<span className={dayFilter === "all" ? "opacity-80 font-normal ml-0.5" : "text-slate-400 dark:text-slate-500 ml-0.5"}>
										({countAll})
									</span>
								</button>
								<button
									type="button"
									onClick={() => setDayFilter("event")}
									className={cn(
										"px-2.5 py-1 rounded-md text-xs font-medium transition-colors",
										dayFilter === "event"
											? "bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-semibold"
											: "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800",
									)}
								>
									{t.calendar.filterEvents}{" "}
									<span className={dayFilter === "event" ? "opacity-80 font-normal ml-0.5" : "text-slate-400 dark:text-slate-500 ml-0.5"}>
										({countEvents})
									</span>
								</button>
								<button
									type="button"
									onClick={() => setDayFilter("task")}
									className={cn(
										"px-2.5 py-1 rounded-md text-xs font-medium transition-colors",
										dayFilter === "task"
											? "bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-semibold"
											: "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800",
									)}
								>
									{t.calendar.filterTasks}{" "}
									<span className={dayFilter === "task" ? "opacity-80 font-normal ml-0.5" : "text-slate-400 dark:text-slate-500 ml-0.5"}>
										({countTasks})
									</span>
								</button>
							</div>
							{/* Mini Date Navigator */}
							<div className="flex items-center gap-2 text-slate-500 dark:text-slate-400 font-medium">
								<button
									type="button"
									onClick={() => shiftDay(-1)}
									className="hover:text-slate-900 dark:hover:text-slate-100 transition-colors p-0.5"
									title={t.calendar.prevDay}
								>
									<ChevronLeft size={15} />
								</button>
								<button
									type="button"
									onClick={() => setDayView(today)}
									className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 px-2 py-0.5 rounded transition-colors"
								>
									{t.calendar.today}
								</button>
								<button
									type="button"
									onClick={() => shiftDay(1)}
									className="hover:text-slate-900 dark:hover:text-slate-100 transition-colors p-0.5"
									title={t.calendar.nextDay}
								>
									<ChevronRight size={15} />
								</button>
							</div>
						</div>
					</div>
				}
				headerAction={
					<IconButton
						aria-label={t.calendar.addTaskForDay}
						title={t.calendar.addTaskForDay}
						onClick={() => {
							if (dayView) onCreateOn(dayView);
							setDayView(null);
						}}
						className="h-8 w-8 rounded-full bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 active:scale-95 shadow-xs"
					>
						<Plus size={16} />
					</IconButton>
				}
				onClose={() => setDayView(null)}
			>
				<div className="space-y-3">
					{/* Toast banner */}
					{bannerMessage ? (
						<div className="flex items-center justify-between rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-3.5 py-2 text-xs font-medium text-emerald-800 dark:text-emerald-300 transition-all">
							<span>{bannerMessage}</span>
							<button
								type="button"
								onClick={() => setBannerMessage(null)}
								className="text-emerald-600 dark:text-emerald-400 hover:text-emerald-900 dark:hover:text-emerald-200 ml-2"
							>
								×
							</button>
						</div>
					) : null}

					{filteredDayItems.length > 0 ? (
						<div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1">
							{filteredDayItems.map((item) =>
								item.kind === "task" ? (
									<article
										key={`task-${item.task.id}`}
										className="group flex items-center justify-between gap-3 rounded-xl border border-accent/20 bg-accent-soft/40 p-3.5 transition-all duration-150 hover:border-accent/40 hover:shadow-xs"
									>
										<div className="flex items-center gap-3 min-w-0 flex-1">
											<label
												className="cursor-pointer flex items-center shrink-0"
												onClick={(e) => e.stopPropagation()}
											>
												<input
													type="checkbox"
													checked={item.task.status === "done"}
													onChange={(e) => {
														e.stopPropagation();
														if (onToggleTaskStatus) {
															onToggleTaskStatus(item.task.id, e.target.checked);
														}
													}}
													className="w-4 h-4 rounded text-slate-900 dark:text-slate-100 border-slate-300 dark:border-slate-600 focus:ring-slate-900 transition cursor-pointer"
												/>
											</label>
											<div
												className="min-w-0 flex-1 cursor-pointer"
												onClick={() => {
													onOpenTask(item.task);
													setDayView(null);
												}}
											>
												<span
													className={cn(
														"font-medium text-sm text-slate-800 dark:text-slate-200 block truncate transition-colors",
														item.task.status === "done" && "line-through text-slate-400 dark:text-slate-500",
													)}
												>
													{item.task.title}
												</span>
												{item.task.description ? (
													<span className="text-[11px] text-slate-400 dark:text-slate-500 block truncate mt-0.5">
														{item.task.description}
													</span>
												) : null}
											</div>
										</div>
										<span
											className={cn(
												"inline-flex shrink-0 items-center px-3 py-0.5 rounded-full text-xs font-medium border",
												"border border-accent/20 bg-accent-soft text-accent-ink",
											)}
										>
											{t.columns[item.task.status]}
										</span>
									</article>
								) : (
									<article
										key={`event-${item.event.connectionId}-${item.event.calendarId}-${item.event.id}`}
										className="group relative rounded-xl border border-sky-100 dark:border-sky-900 bg-sky-50 dark:bg-sky-950/30 p-3.5 transition-all duration-150 hover:border-sky-200 dark:hover:border-sky-800 hover:shadow-xs"
									>
										<div className="flex items-center justify-between gap-3">
											{/* Left: Icon, Title, and Time */}
											<div
												className="flex items-start gap-3 min-w-0 flex-1 cursor-pointer"
												onClick={() => {
													onOpenEvent(item.event);
													setDayView(null);
												}}
											>
												<div className="mt-0.5 text-sky-600 dark:text-sky-400 shrink-0">
													<CalendarClock size={20} />
												</div>
												<div className="min-w-0 flex-1">
													<h4 className="font-semibold text-sm text-slate-900 dark:text-slate-100 leading-tight truncate">
														{item.event.title}
													</h4>
													<p className="text-xs font-semibold text-sky-700 dark:text-sky-300 mt-1 truncate">
														{formatEventTimeRange(item.event, locale)}
														{item.event.location ? ` • ${item.event.location}` : ""}
													</p>
												</div>
											</div>
											{/* Right: Google badge & Convert to task action */}
											<div className="flex flex-col items-end gap-1.5 shrink-0">
												<span className="inline-flex items-center px-3 py-0.5 rounded-full text-xs font-medium text-sky-700 dark:text-sky-300 bg-white/95 dark:bg-sky-900/40 border border-sky-200/90 dark:border-sky-800/50 shadow-2xs">
													{t.calendar.googleEvent}
												</span>
												{onConvertEvent ? (
													<button
														type="button"
														onClick={(e) => {
															e.stopPropagation();
															void handleConvertSingle(item.event);
														}}
														className="text-[12px] font-medium text-sky-700 dark:text-sky-400 hover:text-sky-900 dark:hover:text-sky-200 flex items-center gap-1 transition-colors hover:underline pt-0.5 active:scale-95"
														title={t.calendar.convertToTask}
													>
														<ListChecks size={13} className="text-sky-600 dark:text-sky-400" />
														<span>{t.calendar.convertToTask}</span>
													</button>
												) : null}
											</div>
										</div>
									</article>
								),
							)}
						</div>
					) : (
						<p className="py-8 text-center text-sm text-slate-400 dark:text-slate-500">
							{t.calendar.empty}
						</p>
					)}
				</div>
			</Modal>
		</>
	);
}

function MobileDayAgenda({
	date, items, locale, onOpenTask, onOpenEvent, onCreate, onToggleTaskStatus, onConvertEvent, onConvertAll, converting, banner,
}: {
	date: string;
	items: DayItem[];
	locale: Locale;
	onOpenTask: (task: Task) => void;
	onOpenEvent: (event: GoogleCalendarEvent) => void;
	onCreate: () => void;
	onToggleTaskStatus?: (id: string, done: boolean) => void;
	onConvertEvent?: (event: GoogleCalendarEvent) => void | Promise<void>;
	onConvertAll?: () => void;
	converting: boolean;
	banner: string | null;
}) {
	const [filter, setFilter] = useState<"all" | "task" | "event">("all");
	const t = messages[locale].features.todo;
	const vi = locale === "vi";
	const selected = new Date(date + "T00:00:00");
	const counts = { all: items.length, task: items.filter((i) => i.kind === "task").length, event: items.filter((i) => i.kind === "event").length };
	const itemTime = (item: DayItem) => {
		const value = item.kind === "event" ? item.event.start : item.task.startAt;
		const allDay = item.kind === "event" ? item.event.allDay : item.task.allDay;
		if (allDay) return Number.NEGATIVE_INFINITY;
		if (!value) return Number.POSITIVE_INFINITY;
		const timestamp = new Date(value).getTime();
		return Number.isNaN(timestamp) ? Number.POSITIVE_INFINITY : timestamp;
	};
	const filtered = items.filter((item) => filter === "all" || item.kind === filter)
		.sort((a, b) => itemTime(a) - itemTime(b));
	const emptyMessage = vi
		? filter === "task" ? "Không có công việc trong ngày này." : filter === "event" ? "Không có sự kiện trong ngày này." : "Chưa có lịch trong ngày này."
		: filter === "task" ? "No tasks for this day." : filter === "event" ? "No events for this day." : "Nothing planned for this day.";
	const filters = [{ key: "all", label: t.calendar.filterAll }, { key: "task", label: t.calendar.filterTasks }, { key: "event", label: t.calendar.filterEvents }] as const;
	const time = (value: string) => new Intl.DateTimeFormat(vi ? "vi-VN" : "en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: getAccountTimeZone() }).format(new Date(value));

	return (
		<section className="border-t border-surface-muted pt-4" aria-label={vi ? "Lịch trong ngày" : "Daily agenda"} data-mobile-calendar="agenda">
			<div className="mb-3 flex min-w-0 items-center justify-between gap-3">
				<div className="min-w-0">
					<p className="mb-0.5 text-xs text-ink-faint">{t.calendar.weekdayFullNames[selected.getDay()]}</p>
					<h4 className="text-base font-semibold tracking-tight text-ink">{new Intl.DateTimeFormat(vi ? "vi-VN" : "en-US", { day: "numeric", month: "long" }).format(selected)}</h4>
				</div>
				<button type="button" onClick={onCreate} className="group inline-flex min-h-11 shrink-0 items-center rounded-lg py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
					<span className="inline-flex h-8 items-center gap-1 rounded-lg bg-accent-strong px-2.5 text-[11px] font-medium text-white transition-opacity group-hover:opacity-90">
						<Plus size={14} aria-hidden="true" />{vi ? "Thêm mới" : "Add new"}
					</span>
				</button>
			</div>
			<div className="mb-3 grid grid-cols-3 gap-1 rounded-xl bg-surface-sunken p-1" role="group" aria-label={vi ? "Lọc lịch" : "Filter agenda"}>
				{filters.map(({ key, label }) => (
					<button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}
						className={cn("flex min-h-10 min-w-0 items-center justify-center gap-1 rounded-lg px-1 text-xs font-medium transition-colors", filter === key ? "bg-surface text-ink shadow-xs" : "text-ink-faint hover:text-ink")}>
						{label}<span className="text-[10px] tabular-nums opacity-60">{counts[key]}</span>
					</button>
				))}
			</div>
			{banner && <p role="status" className="mb-3 rounded-lg bg-accent-soft px-3 py-2 text-xs text-accent-ink">{banner}</p>}
			{filtered.length ? (
				<div className="space-y-2.5">
					{filtered.map((item) => item.kind === "task" ? (
						<article key={`task-${item.task.id}`} className="rounded-xl border border-accent/15 bg-accent-soft/30 px-3 py-2">
							<div className="flex items-start gap-2">
								<label className="-ml-2 flex h-11 w-10 shrink-0 cursor-pointer items-center justify-center">
									<input type="checkbox" checked={item.task.status === "done"} disabled={!onToggleTaskStatus}
										aria-label={`${vi ? "Hoàn thành" : "Complete"}: ${item.task.title}`}
										onChange={(event) => onToggleTaskStatus?.(item.task.id, event.target.checked)}
										className="h-[18px] w-[18px] rounded accent-emerald-700" />
								</label>
								<button type="button" onClick={() => onOpenTask(item.task)} className="min-h-11 min-w-0 flex-1 py-2 text-left">
									<span className={cn("block break-words text-sm font-medium leading-relaxed text-ink", item.task.status === "done" && "text-ink-faint line-through")}>{item.task.title}</span>
									<span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-ink-faint">
										{item.task.startAt && !item.task.allDay && <span className="font-medium tabular-nums">{time(item.task.startAt)}</span>}
										<span>{t.columns[item.task.status]}</span>
										{item.task.googleEventId && <CalendarClock size={12} aria-label={t.calendar.googleEvent} />}
									</span>
								</button>
							</div>
						</article>
					) : (
						<article key={`event-${item.event.connectionId}-${item.event.calendarId}-${item.event.id}`} className="rounded-xl border border-sky-200/60 bg-sky-50/60 px-3 py-2 dark:border-sky-900 dark:bg-sky-950/20">
							<button type="button" onClick={() => onOpenEvent(item.event)} className="flex min-h-11 w-full min-w-0 items-start gap-3 py-2 text-left">
								<CalendarClock size={18} className="mt-0.5 shrink-0 text-sky-600 dark:text-sky-400" aria-hidden="true" />
								<span className="min-w-0 flex-1">
									<span className="block break-words text-sm font-medium leading-relaxed text-ink">{item.event.title}</span>
									<span className="mt-1 block text-[11px] font-medium tabular-nums text-sky-700 dark:text-sky-300">{item.event.allDay ? t.calendar.allDay : `${time(item.event.start)} – ${time(item.event.end)}`}</span>
									{item.event.location && <span className="mt-1 block break-words text-[11px] text-ink-faint">{item.event.location}</span>}
								</span>
							</button>
							{onConvertEvent && <button type="button" disabled={converting} onClick={() => void onConvertEvent(item.event)} className="ml-[30px] inline-flex min-h-10 items-center gap-1.5 text-[11px] font-medium text-sky-700 disabled:opacity-50 dark:text-sky-300"><ListChecks size={14} />{t.calendar.convertToTask}</button>}
						</article>
					))}
				</div>
			) : (
				<div className="rounded-xl border border-dashed border-surface-muted px-4 py-7 text-center">
					<CalendarClock size={24} className="mx-auto mb-2 text-ink-faint/50" aria-hidden="true" />
					<p className="text-sm text-ink-faint">{emptyMessage}</p>
				</div>
			)}
			{counts.event > 0 && onConvertAll && <button type="button" disabled={converting} onClick={onConvertAll} className="mt-3 inline-flex min-h-11 items-center gap-1.5 text-xs font-medium text-ink-faint disabled:opacity-50"><ListChecks size={15} />{t.calendar.convertAllEventsToTasks}</button>}
		</section>
	);
}

function CalendarItemDetails({ item, locale }: { item: DayItem; locale: Locale }) {
	const t = messages[locale].features.todo;
	const vi = locale === "vi";
	const task = item.kind === "task" ? item.task : null;
	const event = item.kind === "event" ? item.event : null;
	const title = task?.title ?? event?.title;
	const description = task?.description ?? event?.description;
	const location = task?.location ?? event?.location;
	const checklist = task?.checklist ?? [];

	return (
		<div className="w-64 max-w-[calc(100vw-48px)] space-y-2 p-1.5 text-left text-xs leading-relaxed">
			<div className="flex items-center gap-1.5 text-[10px] font-medium opacity-75">
				<span className={cn("h-1.5 w-1.5 rounded-full", task ? "bg-emerald-400" : "bg-sky-400")} />
				{task ? (vi ? "Công việc" : "Task") : (vi ? "Sự kiện" : "Event")}
				{task && <span>· {t.columns[task.status]}</span>}
			</div>
			<p className="break-words text-sm font-semibold">{title}</p>
			<div className="space-y-1 font-normal opacity-90">
				{event && (
					<p>
						{formatFullDate(calendarDateKey(event.start, event.allDay), locale)}
						<br />
						{formatEventTimeRange(event, locale)}
					</p>
				)}
				{task?.startAt && (
					<p>
						{vi ? "Bắt đầu" : "Starts"}: {formatFullDate(calendarDateKey(task.startAt, !!task.allDay), locale)}
						{!task.allDay && ` · ${formatEventTime(task.startAt, locale)}`}
						{!task.allDay && task.endAt && ` – ${formatEventTime(task.endAt, locale)}`}
					</p>
				)}
				{task?.dueDate && <p>{vi ? "Hạn" : "Due"}: {formatFullDate(task.dueDate, locale)}</p>}
				{location && <p className="break-words">{vi ? "Địa điểm" : "Location"}: {location}</p>}
				{checklist.length > 0 && (
					<p>{vi ? "Việc phụ" : "Subtasks"}: {checklist.filter((entry) => entry.done).length}/{checklist.length}</p>
				)}
			</div>
			{description && <p className="line-clamp-4 whitespace-pre-wrap break-words border-t border-current/20 pt-2 font-normal opacity-90">{description}</p>}
		</div>
	);
}

function formatFullDate(iso: string, locale: Locale): string {
	const d = new Date(iso + "T00:00:00");
	const t = messages[locale].features.todo;
	const weekday = t.calendar.weekdayFullNames[d.getDay()];
	if (locale === "vi") {
		return `${weekday}, ${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;
	}
	return `${weekday}, ${t.calendar.months[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

type Cell = { iso: string; day: number; inMonth: boolean };

function buildMonthCells(year: number, month: number): Cell[] {
	const first = new Date(year, month, 1);
	const offset = (first.getDay() + 6) % 7; // Mon = 0
	const daysInMonth = new Date(year, month + 1, 0).getDate();
	const weeks = Math.ceil((offset + daysInMonth) / 7);
	const start = new Date(year, month, 1 - offset);
	return Array.from({ length: weeks * 7 }, (_, i) => {
		const d = new Date(
			start.getFullYear(),
			start.getMonth(),
			start.getDate() + i,
		);
		return {
			iso: toIsoDate(d),
			day: d.getDate(),
			inMonth: d.getMonth() === month,
		};
	});
}

type DayItem =
	| { kind: "event"; event: GoogleCalendarEvent; sort: string }
	| { kind: "task"; task: Task; sort: string };

function buildDayItems(
	tasks: Task[],
	events: GoogleCalendarEvent[],
): DayItem[] {
	return [
		...events.map((event) => ({
			kind: "event" as const,
			event,
			sort: eventSortKey(event),
		})),
		...tasks.map((task) => ({
			kind: "task" as const,
			task,
			sort: `z-${task.createdAt}`,
		})),
	].sort((a, b) => a.sort.localeCompare(b.sort));
}

function eventKey(googleAccountId: string, calendarId: string, eventId: string) {
	return `${googleAccountId}:${calendarId}:${eventId}`;
}

function calendarDateKey(value: string, allDay: boolean, timeZone = getAccountTimeZone()) {
	if (allDay || /^\d{4}-\d{2}-\d{2}$/.test(value)) return value.slice(0, 10);
	const date = new Date(value);
	return Number.isNaN(date.getTime()) ? value.slice(0, 10) : accountDate(date, timeZone);
}

function eventSortKey(event: GoogleCalendarEvent) {
	return event.allDay ? `00-${event.title}` : `${event.start}-${event.title}`;
}

function formatEventTimeRange(event: GoogleCalendarEvent, locale: Locale) {
	const t = messages[locale].features.todo.calendar;
	if (event.allDay) return t.allDay;
	return `${formatEventTime(event.start, locale)} - ${formatEventTime(event.end, locale)}`;
}

function formatEventTime(value: string, locale: Locale) {
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) return value.slice(11, 16);
	return new Intl.DateTimeFormat(locale === "vi" ? "vi-VN" : "en-US", {
		hour: "2-digit",
		minute: "2-digit",
		timeZone: getAccountTimeZone(),
	}).format(date);
}

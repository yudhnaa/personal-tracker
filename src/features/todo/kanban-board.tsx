import { useId, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { CalendarClock, Check, ChevronLeft, ChevronRight, GripVertical, ListChecks, Plus } from "lucide-react";
import { cn } from "../../lib/cn";
import { compareDatesAsc, dueState, formatShortDate, isOverdueByDays } from "../../lib/date";
import {
  STATUS_META,
  TASK_STATUSES,
  type Task,
  type TaskStatus,
} from "./task-types";
import { messages } from "../../lib/i18n";
import { useLocale } from "../../components/locale-provider";
import { useAccountTimeZone } from "../../components/account-time-zone-provider";

type KanbanBoardProps = {
  byStatus: Record<TaskStatus, Task[]>;
  onReorder: (tasks: Task[]) => void;
  onOpen: (task: Task) => void;
  /** Create a new task pre-set to a column's status (Trello-style add). */
  onAddTask: (status: TaskStatus) => void;
};

type Columns = Record<TaskStatus, string[]>;

const columnsFromStatus = (byStatus: Record<TaskStatus, Task[]>): Columns =>
  Object.fromEntries(
    TASK_STATUSES.map((s) => [s, byStatus[s].map((t) => t.id)]),
  ) as Columns;

function compareTasksByDate(a: Task, b: Task): number {
  const dateA = a.allDay ? a.dueDate : a.startAt || a.dueDate || a.endAt || "";
  const dateB = b.allDay ? b.dueDate : b.startAt || b.dueDate || b.endAt || "";
  const cmp = compareDatesAsc(dateA, dateB);
  if (cmp !== 0) return cmp;
  return (a.createdAt || 0) - (b.createdAt || 0);
}

/**
 * Four-column board with full sortable drag-and-drop (dnd-kit): cards reorder
 * within a column and move across columns, with siblings shifting to open a
 * gap as you drag. Live order is local state during a drag, then persisted.
 */
export function KanbanBoard({
  byStatus,
  onReorder,
  onOpen,
  onAddTask,
}: KanbanBoardProps) {
  const { today, timeZone } = useAccountTimeZone();
  const dndId = useId();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [mobileStatus, setMobileStatus] = useState<TaskStatus>("todo");
  const [moveNotice, setMoveNotice] = useState("");
  const locale = useLocale();
  const t = messages[locale].features.todo;

  // Filter out tasks overdue by 3 days or more on the Kanban board and sort ascending by date
  const { visibleByStatus, hiddenTasks, taskMap } = useMemo(() => {
    const visible: Record<TaskStatus, Task[]> = {
      backlog: [],
      todo: [],
      doing: [],
      done: [],
    };
    const hidden: Task[] = [];
    const map = new Map<string, Task>();

    for (const s of TASK_STATUSES) {
      for (const t of byStatus[s]) {
        map.set(t.id, t);
        const deadline = t.allDay ? t.dueDate : t.startAt || t.dueDate || t.endAt || "";
        if (isOverdueByDays(deadline, 3, today, timeZone)) {
          hidden.push(t);
        } else {
          visible[s].push(t);
        }
      }
      visible[s].sort(compareTasksByDate);
    }
    return { visibleByStatus: visible, hiddenTasks: hidden, taskMap: map };
  }, [byStatus, today, timeZone]);

  const [columns, setColumns] = useState<Columns>(() =>
    columnsFromStatus(visibleByStatus),
  );

  const visibleColumns = activeId ? columns : columnsFromStatus(visibleByStatus);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 140, tolerance: 6 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  /** Which column an id belongs to (a card id, or a column id itself). */
  function findColumn(id: string): TaskStatus | null {
    if ((TASK_STATUSES as readonly string[]).includes(id)) {
      return id as TaskStatus;
    }
    return TASK_STATUSES.find((s) => columns[s].includes(id)) ?? null;
  }

  /** Flatten columns into an ordered task list with each card's new status. */
  function persist(next: Columns) {
    const flat: Task[] = [];
    for (const status of TASK_STATUSES) {
      for (const id of next[status]) {
        const t = taskMap.get(id);
        if (t) flat.push(t.status === status ? t : { ...t, status });
      }
    }
    for (const hidden of hiddenTasks) {
      flat.push(hidden);
    }
    onReorder(flat);
  }

  function handleDragStart(e: DragStartEvent) {
    setColumns(columnsFromStatus(visibleByStatus));
    setActiveId(e.active.id as string);
  }

  // Move the dragged card into the hovered column live, so siblings shift.
  function handleDragOver(e: DragOverEvent) {
    const { active, over } = e;
    if (!over) return;
    const from = findColumn(active.id as string);
    const to = findColumn(over.id as string);
    if (!from || !to || from === to) return;

    setColumns((prev) => {
      const overItems = prev[to];
      const overIndex = overItems.indexOf(over.id as string);
      const insertAt = overIndex >= 0 ? overIndex : overItems.length;
      return {
        ...prev,
        [from]: prev[from].filter((id) => id !== active.id),
        [to]: [
          ...overItems.slice(0, insertAt),
          active.id as string,
          ...overItems.slice(insertAt),
        ],
      };
    });
  }

  function handleDragEnd(e: DragEndEvent) {
    const { active, over } = e;
    setActiveId(null);
    if (!over) return;
    const from = findColumn(active.id as string);
    const to = findColumn(over.id as string);
    if (!from || !to) return;

    let next = columns;
    if (from === to) {
      const items = columns[from];
      const oldIndex = items.indexOf(active.id as string);
      const newIndex = items.indexOf(over.id as string);
      if (newIndex !== -1 && oldIndex !== newIndex) {
        next = { ...columns, [from]: arrayMove(items, oldIndex, newIndex) };
        setColumns(next);
      }
    }
    persist(next);
  }

  function moveTask(taskId: string, to: TaskStatus) {
    const current = columnsFromStatus(visibleByStatus);
    const from = TASK_STATUSES.find((status) => current[status].includes(taskId));
    if (!from || from === to) return;
    const next = { ...current, [from]: current[from].filter((id) => id !== taskId), [to]: [...current[to], taskId] };
    persist(next);
    setMoveNotice(locale === "vi" ? `Đã chuyển sang ${t.columns[to]}` : `Moved to ${t.columns[to]}`);
  }

  const activeTask = activeId ? taskMap.get(activeId) : null;

  return (
    <DndContext
      id={dndId}
      sensors={sensors}
      collisionDetection={(args) => closestCorners({
        ...args,
        droppableContainers: args.droppableContainers.filter((container) => {
          const rect = args.droppableRects.get(container.id);
          return rect && rect.width > 0 && rect.height > 0;
        }),
      })}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setActiveId(null)}
    >
      <div className="flex h-full min-h-0 flex-col gap-3">
        <div className="flex shrink-0 gap-1 overflow-x-auto rounded-xl bg-surface-sunken p-1 sm:hidden" role="group" aria-label={locale === "vi" ? "Trạng thái công việc" : "Task status"}>
          {TASK_STATUSES.map((status) => (
            <button key={status} type="button" aria-pressed={mobileStatus === status} onClick={() => setMobileStatus(status)}
              className={cn("flex min-h-10 min-w-max flex-1 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-1.5 text-[11px] font-medium transition-colors", mobileStatus === status ? "bg-surface text-ink shadow-xs" : "text-ink-faint hover:text-ink")}>
              <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", STATUS_META[status].dot)} aria-hidden="true" />
              <span>{t.columns[status]}</span>
              <span className="text-[10px] tabular-nums opacity-60">{visibleColumns[status].length}</span>
            </button>
          ))}
        </div>
        <span className="sr-only" role="status">{moveNotice}</span>
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {TASK_STATUSES.map((status) => (
          <Column
            key={status}
            status={status}
            ids={visibleColumns[status]}
            taskMap={taskMap}
            onOpen={onOpen}
            onAddTask={onAddTask}
            onMove={moveTask}
            mobileVisible={mobileStatus === status}
          />
        ))}
        </div>
      </div>
      {typeof document !== "undefined"
        ? createPortal(
            <DragOverlay dropAnimation={{ duration: 180 }}>
              {activeTask ? <TaskCardBody task={activeTask} overlay /> : null}
            </DragOverlay>,
            document.body,
          )
        : null}
    </DndContext>
  );
}

type ColumnProps = {
  status: TaskStatus;
  ids: string[];
  taskMap: Map<string, Task>;
  onOpen: (task: Task) => void;
  onAddTask: (status: TaskStatus) => void;
  onMove: (taskId: string, status: TaskStatus) => void;
  mobileVisible: boolean;
};

function Column({
  status,
  ids,
  taskMap,
  onOpen,
  onAddTask,
  onMove,
  mobileVisible,
}: ColumnProps) {
  const meta = STATUS_META[status];
  // The column id doubles as a droppable so empty columns still accept drops.
  const { setNodeRef, isOver } = useDroppable({ id: status });
  const locale = useLocale();
  const t = messages[locale].features.todo;
  return (
    <section ref={setNodeRef} aria-label={t.columns[status]}
      className={cn("min-h-0 min-w-0 flex-col rounded-xl border border-surface-muted bg-surface-sunken/60 p-2.5 transition-colors",
        mobileVisible ? "flex" : "hidden sm:flex",
        isOver && "border-accent/50 bg-accent-soft/60 ring-1 ring-accent/20")}>
      <header className="mb-2 flex shrink-0 items-center justify-end gap-2 px-1 sm:justify-between">
        <h3 className="hidden min-w-0 items-center gap-2 text-xs font-semibold text-ink sm:flex">
          <span className={cn("h-2 w-2 shrink-0 rounded-full", meta.dot)} />
          <span>{t.columns[status]}</span>
          <span className="rounded-md bg-surface px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-ink-faint">{ids.length}</span>
        </h3>
        <button type="button" onClick={() => onAddTask(status)} aria-label={`${t.addTask} · ${t.columns[status]}`}
          className="group inline-flex min-h-11 shrink-0 items-center rounded-lg py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
          <span className="inline-flex h-8 items-center gap-1 rounded-lg border border-surface-muted bg-surface px-2 text-[11px] font-medium text-ink-soft group-hover:border-accent/40 group-hover:text-accent-ink">
            <Plus size={13} aria-hidden="true" />{locale === "vi" ? "Thêm" : "Add"}
          </span>
        </button>
      </header>
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto overscroll-contain pb-1 custom-scrollbar">
          {ids.length ? ids.map((id) => {
            const task = taskMap.get(id);
            return task ? <SortableTaskCard key={id} task={task} onClick={() => onOpen(task)} onMove={onMove} /> : null;
          }) : (
            <div className="flex min-h-36 flex-1 flex-col items-center justify-center rounded-lg border border-dashed border-surface-muted px-3 text-center">
              <ListChecks size={22} className="mb-2 text-ink-faint/50" aria-hidden="true" />
              <p className="text-xs font-medium text-ink-faint">{locale === "vi" ? "Chưa có công việc" : "No tasks yet"}</p>
            </div>
          )}
        </div>
      </SortableContext>
    </section>
  );
}

function SortableTaskCard({
  task, onClick, onMove,
}: {
  task: Task;
  onClick: () => void;
  onMove: (id: string, status: TaskStatus) => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: task.id });
  const locale = useLocale();
  const t = messages[locale].features.todo;
  const statusIndex = TASK_STATUSES.indexOf(task.status);
  const previousStatus = TASK_STATUSES[statusIndex - 1];
  const nextStatus = TASK_STATUSES[statusIndex + 1];
  return (
    <article ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn("group relative shrink-0 rounded-xl border border-surface-muted bg-surface shadow-2xs transition-colors hover:border-accent/30", isDragging && "opacity-35")}>
      <button type="button" onClick={onClick} aria-label={task.title}
        className={cn("block min-h-11 w-full min-w-0 rounded-xl p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent", task.googleEventId ? "sm:pr-14" : "sm:pr-9")}>
        <TaskCardBody task={task} />
      </button>
      <button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners}
        aria-label={`${locale === "vi" ? "Kéo để di chuyển" : "Drag to move"}: ${task.title}`}
        className="absolute right-1 top-1 hidden h-9 w-7 touch-none cursor-grab items-center justify-center rounded-lg text-ink-faint/60 hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent active:cursor-grabbing sm:inline-flex">
        <GripVertical size={15} aria-hidden="true" />
      </button>
      {task.googleEventId && <CalendarClock size={13} className="pointer-events-none absolute right-9 top-3 hidden text-sky-600 dark:text-sky-400 sm:block" aria-label={t.calendar.googleEvent} />}
      <div className="flex items-center justify-between gap-2 border-t border-surface-muted/70 px-3 py-1 sm:hidden">
        <button type="button" disabled={!previousStatus || isDragging}
          onClick={() => { if (previousStatus) onMove(task.id, previousStatus); }}
          aria-label={previousStatus
            ? `${locale === "vi" ? "Chuyển về" : "Move back to"} ${t.columns[previousStatus]}: ${task.title}`
            : (locale === "vi" ? "Đã ở trạng thái đầu tiên" : "Already at the first status")}
          className="inline-flex min-h-9 min-w-0 items-center gap-1 rounded-md px-1.5 text-[11px] font-medium text-slate-600 transition-colors enabled:hover:bg-surface-muted enabled:hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 disabled:cursor-default disabled:text-slate-300 dark:text-slate-300 dark:enabled:hover:text-slate-100 dark:disabled:text-slate-600">
          <ChevronLeft size={14} className="shrink-0" aria-hidden="true" />
          <span>{previousStatus ? t.columns[previousStatus] : locale === "vi" ? "Lùi" : "Back"}</span>
        </button>
        {task.googleEventId && <CalendarClock size={13} className="shrink-0 text-sky-600 dark:text-sky-400" aria-label={t.calendar.googleEvent} />}
        <button type="button" disabled={!nextStatus || isDragging}
          onClick={() => { if (nextStatus) onMove(task.id, nextStatus); }}
          aria-label={nextStatus
            ? `${locale === "vi" ? "Chuyển sang" : "Move forward to"} ${t.columns[nextStatus]}: ${task.title}`
            : (locale === "vi" ? "Đã ở trạng thái cuối cùng" : "Already at the final status")}
          className="inline-flex min-h-9 min-w-0 items-center rounded-md px-1.5 py-0.5 text-[11px] font-medium text-slate-900 transition-colors enabled:hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 disabled:cursor-default disabled:text-slate-300 dark:text-slate-100 dark:disabled:text-slate-600">
          <span className="inline-flex h-7 items-center gap-1">
            <span>{nextStatus ? t.columns[nextStatus] : locale === "vi" ? "Tiếp" : "Next"}</span>
            <ChevronRight size={14} className="shrink-0" aria-hidden="true" />
          </span>
        </button>
      </div>
    </article>
  );
}

/** Visual content of a task card, shared by the column items and drag overlay. */
function TaskCardBody({ task, overlay }: { task: Task; overlay?: boolean }) {
  const isDone = task.status === "done";
  const displayDate = !task.allDay && task.startAt ? task.startAt : task.dueDate;
  const due = dueState(displayDate);
  const checklistTotal = task.checklist?.length ?? 0;
  const checklistDone = task.checklist?.filter((c) => c.done).length ?? 0;
  const content = (
    <>
      <div className="flex items-start justify-between gap-1">
        <p
          className={cn(
            "min-w-0 break-words text-sm font-medium leading-relaxed sm:text-xs",
            isDone
              ? "text-slate-400 dark:text-slate-500 line-through group-hover:text-slate-500 dark:group-hover:text-slate-400"
              : "text-slate-800 dark:text-slate-100 group-hover:text-slate-900 dark:group-hover:text-white"
          )}
        >
          {task.title}
        </p>
        {isDone && (
          <span className="text-emerald-600 dark:text-emerald-400 opacity-80 group-hover:opacity-100 shrink-0">
            <Check size={14} strokeWidth={2.5} />
          </span>
        )}
      </div>
      {task.description && !isDone ? (
        <p className="mt-1 line-clamp-2 break-words text-xs leading-relaxed text-ink-faint">
          {task.description}
        </p>
      ) : null}
      {!isDone && (displayDate || checklistTotal > 0) ? (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {displayDate ? (
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium border",
                due === "overdue" && "bg-rose-50 text-rose-700 border-rose-100 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900/50",
                due === "today" && "bg-amber-50 text-amber-700 border-amber-100 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900/50",
                due === "upcoming" && "bg-slate-100 text-slate-600 border-slate-200/60 dark:bg-slate-700/50 dark:text-slate-300 dark:border-slate-700",
              )}
            >
              <CalendarClock size={11} />
              {formatShortDate(displayDate)}
            </span>
          ) : null}
          {checklistTotal > 0 ? (
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium font-mono tabular-nums border",
                checklistDone === checklistTotal
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800"
                  : "bg-slate-100 text-slate-600 border-slate-200/60 dark:bg-slate-700/50 dark:text-slate-300 dark:border-slate-700",
              )}
            >
              <ListChecks size={11} />
              {checklistDone}/{checklistTotal}
            </span>
          ) : null}
        </div>
      ) : null}
    </>
  );

  if (overlay) {
    return (
      <div className="w-[240px] cursor-grabbing rounded-xl border border-accent/30 bg-surface p-3 text-left shadow-lg">
        {content}
      </div>
    );
  }
  return content;
}

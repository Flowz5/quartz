import { monthGrid, ymd } from "./dates";
import { EventChip } from "./EventChip";
import { DEFAULT_COLOR } from "./colors-of";
import type { AgendaEvent, Task } from "./google";
import { eventsOnDay, tasksOnDay } from "./layout";
import { TaskItem } from "./TaskItem";

const LONG = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const WEEKDAY = new Intl.DateTimeFormat("fr-FR", { weekday: "short" });
/** Éléments visibles par jour avant « +N ». */
const MAX_ITEMS = 3;

interface Props {
  anchor: Date;
  events: AgendaEvent[];
  tasks: Task[];
  colors: Map<string, string>;
  onOpenEvent(e: AgendaEvent): void;
  onMore(day: Date): void;
  onCreateAt(day: Date): void;
}

export function MonthView({ anchor, events, tasks, colors, onOpenEvent, onMore, onCreateAt }: Props) {
  const days = monthGrid(anchor);
  const today = ymd(new Date());
  const weeks = Array.from({ length: 6 }, (_, w) => days.slice(w * 7, w * 7 + 7));

  return (
    <div role="grid" aria-label="Mois" className="flex min-h-0 flex-1 flex-col">
      <div role="row" className="grid grid-cols-7 border-b border-q-border">
        {weeks[0].map((d) => (
          <div key={d.getDay()} role="columnheader" className="px-2 py-1 text-xs text-q-text-2">
            {WEEKDAY.format(d)}
          </div>
        ))}
      </div>
      {weeks.map((week) => (
        <div key={ymd(week[0])} role="row" className="grid min-h-0 flex-1 grid-cols-7 border-b border-q-border last:border-b-0">
          {week.map((day) => {
            const key = ymd(day);
            const items: ({ kind: "event"; event: AgendaEvent } | { kind: "task"; task: Task })[] = [
              ...eventsOnDay(events, day).map((event) => ({ kind: "event" as const, event })),
              ...tasksOnDay(tasks, day).map((task) => ({ kind: "task" as const, task })),
            ];
            const extra = items.length - MAX_ITEMS;
            const shown = extra > 0 ? items.slice(0, MAX_ITEMS) : items;
            const inMonth = day.getMonth() === anchor.getMonth();
            return (
              <div
                key={key}
                role="gridcell"
                aria-label={LONG.format(day)}
                aria-current={key === today ? "date" : undefined}
                onClick={(e) => {
                  if (!(e.target as HTMLElement).closest("button")) onCreateAt(day);
                }}
                className={`flex min-h-0 min-w-0 cursor-default flex-col gap-0.5 overflow-hidden border-r border-q-border p-1 last:border-r-0 ${inMonth ? "" : "opacity-45"}`}
              >
                <span
                  className={`mb-0.5 flex size-5 items-center justify-center self-start rounded-full text-xs ${key === today ? "bg-[#A98BE0] font-semibold text-q-bg" : "text-q-text-2"}`}
                >
                  {day.getDate()}
                </span>
                {shown.map((item) =>
                  item.kind === "event" ? (
                    <EventChip
                      key={`e:${item.event.calendarId}/${item.event.id}`}
                      event={item.event}
                      color={colors.get(item.event.calendarId) ?? DEFAULT_COLOR}
                      onOpen={onOpenEvent}
                    />
                  ) : (
                    <TaskItem key={`t:${item.task.listId}/${item.task.id}`} task={item.task} compact />
                  ),
                )}
                {extra > 0 && (
                  <button
                    type="button"
                    onClick={() => onMore(day)}
                    className="self-start rounded px-1 text-xs text-q-text-2 hover:bg-q-surface-2 hover:text-q-text"
                  >
                    +{extra}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

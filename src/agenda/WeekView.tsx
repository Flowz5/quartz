import { useEffect, useRef, useState } from "react";
import { addDays, weekDays, ymd } from "./dates";
import { EventChip } from "./EventChip";
import { DEFAULT_COLOR } from "./colors-of";
import type { AgendaEvent, Task } from "./google";
import { layoutDay, tasksOnDay } from "./layout";
import { TaskItem } from "./TaskItem";

/** Hauteur d'une heure, en px. */
const HOUR = 48;
const OPEN_AT = 8;
const HEADER = new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric" });
const LONG = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" });
const TIME = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });

interface Props {
  anchor: Date;
  events: AgendaEvent[];
  tasks: Task[];
  colors: Map<string, string>;
  onOpenEvent(e: AgendaEvent): void;
  /** Clic sur un créneau vide : jour et minutes depuis minuit. */
  onCreateAt(day: Date, minutes: number): void;
}

/** Journées entières de la semaine, rangées en lignes sans chevauchement. */
function allDayRows(events: AgendaEvent[], days: Date[]) {
  const first = days[0];
  const after = addDays(days[6], 1);
  const dayIndex = (d: Date) => Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - first.getTime()) / 86_400_000);
  const rows: number[] = [];
  return events
    .filter((e) => e.allDay && e.start < after && e.end > first)
    .sort((a, b) => a.start.getTime() - b.start.getTime() || b.end.getTime() - a.end.getTime())
    .map((event) => {
      const from = Math.max(0, dayIndex(event.start));
      const to = Math.min(7, dayIndex(event.end));
      let row = rows.findIndex((end) => end <= from);
      if (row === -1) row = rows.push(0) - 1;
      rows[row] = to;
      return { event, from, span: Math.max(1, to - from), row };
    });
}

function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

export function WeekView({ anchor, events, tasks, colors, onOpenEvent, onCreateAt }: Props) {
  const days = weekDays(anchor);
  const now = useNow();
  const today = ymd(now);
  const scroller = useRef<HTMLDivElement>(null);
  const bands = allDayRows(events, days);
  const color = (e: AgendaEvent) => colors.get(e.calendarId) ?? DEFAULT_COLOR;

  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = OPEN_AT * HOUR;
  }, []);

  return (
    <div role="grid" aria-label="Semaine" className="flex min-h-0 flex-1 flex-col">
      <div role="row" className="ml-12 grid grid-cols-7 border-b border-q-border">
        {days.map((d) => (
          <div
            key={ymd(d)}
            role="columnheader"
            className={`px-2 py-1 text-xs ${ymd(d) === today ? "font-semibold text-[#A98BE0]" : "text-q-text-2"}`}
          >
            {HEADER.format(d)}
          </div>
        ))}
      </div>

      <div className="ml-12 grid grid-cols-7 gap-y-0.5 border-b border-q-border py-1">
        {bands.map(({ event, from, span, row }) => (
          <div key={`${event.calendarId}/${event.id}`} className="px-0.5" style={{ gridColumn: `${from + 1} / span ${span}`, gridRow: row + 1 }}>
            <EventChip event={event} color={color(event)} onOpen={onOpenEvent} />
          </div>
        ))}
        {days.map((d, i) => (
          <div key={ymd(d)} className="flex flex-col gap-0.5 px-0.5" style={{ gridColumn: i + 1, gridRow: bands.length ? Math.max(...bands.map((b) => b.row)) + 2 : 1 }}>
            {tasksOnDay(tasks, d).map((t) => (
              <TaskItem key={`${t.listId}/${t.id}`} task={t} compact />
            ))}
          </div>
        ))}
      </div>

      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto">
        <div role="row" className="relative flex" style={{ height: 24 * HOUR }}>
          <div className="w-12 shrink-0">
            {Array.from({ length: 24 }, (_, h) => (
              <div key={h} className="pr-2 text-right text-[10px] text-q-text-2" style={{ height: HOUR }}>
                {h === 0 ? "" : `${h}:00`}
              </div>
            ))}
          </div>
          {days.map((d) => (
            <div
              key={ymd(d)}
              role="gridcell"
              aria-label={LONG.format(d)}
              className="relative flex-1 border-l border-q-border"
              onClick={(e) => {
                if ((e.target as HTMLElement).closest("button")) return;
                const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
                onCreateAt(d, Math.max(0, Math.min(24 * 60 - 1, Math.floor((y / HOUR) * 60))));
              }}
            >
              {Array.from({ length: 24 }, (_, h) => (
                <div key={h} className="border-b border-q-border/50" style={{ height: HOUR }} />
              ))}
              {layoutDay(events, d).map((p) => (
                <button
                  key={`${p.event.calendarId}/${p.event.id}`}
                  type="button"
                  onClick={() => onOpenEvent(p.event)}
                  className="absolute flex flex-col overflow-hidden rounded-r border-l-[3px] px-1 text-left text-xs text-q-text hover:brightness-125"
                  style={{
                    top: `${(p.top * HOUR) / 60}px`,
                    height: `${(p.height * HOUR) / 60}px`,
                    left: `${(p.col / p.cols) * 100}%`,
                    width: `${100 / p.cols}%`,
                    borderColor: color(p.event),
                    backgroundColor: `${color(p.event)}26`,
                  }}
                >
                  <span className="truncate">{p.event.title}</span>
                  <span className="truncate text-q-text-2">
                    {TIME.format(p.event.start)} – {TIME.format(p.event.end)}
                  </span>
                </button>
              ))}
              {ymd(d) === today && (
                <div
                  role="separator"
                  aria-label="Heure actuelle"
                  className="pointer-events-none absolute right-0 left-0 h-0.5 bg-[#A98BE0]"
                  style={{ top: `${((now.getHours() * 60 + now.getMinutes()) * HOUR) / 60}px` }}
                />
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

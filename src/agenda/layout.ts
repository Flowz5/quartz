import { addDays, ymd } from "./dates";
import type { AgendaEvent, Task } from "./google";

const MIN_MINUTES = 20;

/** Événements qui recouvrent le jour : journées entières d'abord, puis par début. */
export function eventsOnDay(events: AgendaEvent[], day: Date): AgendaEvent[] {
  const start = new Date(day.getFullYear(), day.getMonth(), day.getDate());
  const end = addDays(start, 1);
  return events
    .filter((e) => e.start < end && (e.end > start || (e.end.getTime() === e.start.getTime() && e.start >= start)))
    .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.getTime() - b.start.getTime());
}

export function tasksOnDay(tasks: Task[], day: Date): Task[] {
  const key = ymd(day);
  return tasks.filter((t) => t.due === key);
}

export interface Placed {
  event: AgendaEvent;
  /** Minutes depuis minuit du jour. */
  top: number;
  height: number;
  col: number;
  cols: number;
}

/** Événements horaires du jour, coupés au jour et placés en colonnes par grappe de chevauchements. */
export function layoutDay(events: AgendaEvent[], day: Date): Placed[] {
  const dayStart = new Date(day.getFullYear(), day.getMonth(), day.getDate());
  const dayEnd = addDays(dayStart, 1);
  const minutes = (d: Date) => (d.getTime() - dayStart.getTime()) / 60_000;

  const items = eventsOnDay(events, day)
    .filter((e) => !e.allDay)
    .map((event) => {
      const top = minutes(event.start < dayStart ? dayStart : event.start);
      const bottom = minutes(event.end > dayEnd ? dayEnd : event.end);
      return { event, top, height: Math.max(MIN_MINUTES, bottom - top), col: 0, cols: 1 };
    })
    .sort((a, b) => a.top - b.top || b.top + b.height - (a.top + a.height));

  const placed: Placed[] = [];
  let cluster: Placed[] = [];
  let colEnds: number[] = [];
  let clusterEnd = -Infinity;
  const close = () => {
    for (const p of cluster) p.cols = colEnds.length;
    placed.push(...cluster);
    cluster = [];
    colEnds = [];
    clusterEnd = -Infinity;
  };
  for (const item of items) {
    if (item.top >= clusterEnd) close();
    let col = colEnds.findIndex((end) => end <= item.top);
    if (col === -1) col = colEnds.push(0) - 1;
    colEnds[col] = item.top + item.height;
    item.col = col;
    cluster.push(item);
    clusterEnd = Math.max(clusterEnd, item.top + item.height);
  }
  close();
  return placed;
}

/** Non faites, échéance passée, plus ancienne d'abord. */
export function overdue(tasks: Task[], today: Date): Task[] {
  const key = ymd(today);
  return tasks.filter((t) => !t.done && t.due !== null && t.due < key).sort((a, b) => a.due!.localeCompare(b.due!));
}

/** Non faites et sans date, dans l'ordre reçu. */
export function undated(tasks: Task[]): Task[] {
  return tasks.filter((t) => !t.done && t.due === null);
}

import { addDays, fromYmd, ymd } from "./dates";
import type { AgendaEvent, EventBody, Task, TaskBody } from "./google";

/** Formulaire d'événement. Dates `AAAA-MM-JJ`, heures `HH:MM` ; en journée entière, `endDate` est incluse. */
export interface EventDraft {
  title: string;
  allDay: boolean;
  startDate: string;
  endDate: string;
  startTime: string;
  endTime: string;
  calendarId: string;
  location: string;
  description: string;
}

export interface TaskDraft {
  title: string;
  due: string | null;
  listId: string;
  notes: string;
}

const pad = (n: number) => String(n).padStart(2, "0");
const hhmm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const DEFAULT_START = "09:00";
const DEFAULT_END = "10:00";

function at(date: string, time: string): Date {
  const [h, m] = time.split(":").map(Number);
  const d = fromYmd(date);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m);
}

/** Sans `minutes` : journée entière ce jour. Avec : début arrondi à la demi-heure inférieure, durée 1 h. */
export function newEventDraft(day: Date, calendarId: string, minutes?: number): EventDraft {
  const base = { title: "", calendarId, location: "", description: "" };
  if (minutes === undefined) {
    const d = ymd(day);
    return { ...base, allDay: true, startDate: d, endDate: d, startTime: DEFAULT_START, endTime: DEFAULT_END };
  }
  const rounded = Math.floor(minutes / 30) * 30;
  const start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, rounded);
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate(), start.getHours() + 1, start.getMinutes());
  return { ...base, allDay: false, startDate: ymd(start), endDate: ymd(end), startTime: hhmm(start), endTime: hhmm(end) };
}

export function eventDraftFrom(e: AgendaEvent): EventDraft {
  const base = { title: e.title, calendarId: e.calendarId, location: e.location ?? "", description: e.description ?? "" };
  if (e.allDay) {
    const last = addDays(e.end, -1);
    return {
      ...base,
      allDay: true,
      startDate: ymd(e.start),
      endDate: ymd(last < e.start ? e.start : last),
      startTime: DEFAULT_START,
      endTime: DEFAULT_END,
    };
  }
  return { ...base, allDay: false, startDate: ymd(e.start), endDate: ymd(e.end), startTime: hhmm(e.start), endTime: hhmm(e.end) };
}

export function validateEvent(d: EventDraft): string | null {
  if (d.title.trim() === "") return "Titre requis";
  const ok = d.allDay ? d.endDate >= d.startDate : at(d.endDate, d.endTime) > at(d.startDate, d.startTime);
  return ok ? null : "La fin doit être après le début";
}

/** Corps Google : journée entière à fin exclusive, horaire en instant + fuseau. */
export function eventBody(d: EventDraft, timeZone: string): EventBody {
  const when = d.allDay
    ? { start: { date: d.startDate }, end: { date: ymd(addDays(fromYmd(d.endDate), 1)) } }
    : {
        start: { dateTime: at(d.startDate, d.startTime).toISOString(), timeZone },
        end: { dateTime: at(d.endDate, d.endTime).toISOString(), timeZone },
      };
  return { summary: d.title.trim(), location: d.location.trim(), description: d.description, ...when };
}

export function newTaskDraft(due: string | null, listId: string): TaskDraft {
  return { title: "", due, listId, notes: "" };
}

export function taskDraftFrom(t: Task): TaskDraft {
  return { title: t.title, due: t.due, listId: t.listId, notes: t.notes ?? "" };
}

export function validateTask(d: TaskDraft): string | null {
  return d.title.trim() === "" ? "Titre requis" : null;
}

/** Google ne garde que la date de l'échéance : minuit UTC ; `null` l'efface. */
export function taskBody(d: TaskDraft): TaskBody {
  return { title: d.title.trim(), notes: d.notes, due: d.due ? `${d.due}T00:00:00.000Z` : null };
}

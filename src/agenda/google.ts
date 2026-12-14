import { googleAccessToken } from "../account/auth-store";
import { fromYmd } from "./dates";

const CALENDAR = "https://www.googleapis.com/calendar/v3";
const TASKS = "https://tasks.googleapis.com/tasks/v1";

export interface Calendar {
  id: string;
  name: string;
  /** Couleur Google (hex). */
  color: string;
  primary: boolean;
  /** Écriture permise (`accessRole` owner ou writer). */
  writable: boolean;
}

export interface AgendaEvent {
  id: string;
  calendarId: string;
  title: string;
  allDay: boolean;
  start: Date;
  /** Exclusive ; journée entière : minuit local du jour qui suit. */
  end: Date;
  location?: string;
  description?: string;
  link?: string;
  /** Occurrence d'une série (`recurringEventId`) : on n'agit que sur elle. */
  recurring: boolean;
}

export interface TaskList {
  id: string;
  name: string;
}

export interface Task {
  id: string;
  listId: string;
  title: string;
  /** Échéance `AAAA-MM-JJ` (Google ne garde que la date). */
  due: string | null;
  done: boolean;
  notes?: string;
}

/** Corps de requête prêts à envoyer (voir `drafts.ts`). */
export type EventBody = Record<string, unknown>;
export type TaskBody = Record<string, unknown>;

export class AgendaError extends Error {
  constructor(
    readonly kind: "reconnect" | "network" | "http",
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (typeof v === "object" && v !== null ? (v as Raw) : {});
const str = (v: unknown): string | undefined => (typeof v === "string" && v !== "" ? v : undefined);

function parseWhen(v: unknown): { date: Date; allDay: boolean } | null {
  const w = obj(v);
  const date = str(w.date);
  if (date) return { date: fromYmd(date), allDay: true };
  const dateTime = str(w.dateTime);
  if (dateTime) {
    const d = new Date(dateTime);
    if (!Number.isNaN(d.getTime())) return { date: d, allDay: false };
  }
  return null;
}

export function parseEvent(raw: unknown, calendarId: string): AgendaEvent | null {
  const r = obj(raw);
  const id = str(r.id);
  if (!id || r.status === "cancelled") return null;
  const start = parseWhen(r.start);
  const end = parseWhen(r.end);
  if (!start || !end) return null;
  return {
    id,
    calendarId,
    title: str(r.summary) ?? "(Sans titre)",
    allDay: start.allDay,
    start: start.date,
    end: end.date,
    location: str(r.location),
    description: str(r.description),
    link: str(r.htmlLink),
    recurring: !!str(r.recurringEventId),
  };
}

export function parseTask(raw: unknown, listId: string): Task | null {
  const r = obj(raw);
  const id = str(r.id);
  const title = str(r.title)?.trim();
  if (!id || !title || r.deleted === true) return null;
  const due = str(r.due);
  return { id, listId, title, due: due ? due.slice(0, 10) : null, done: r.status === "completed", notes: str(r.notes) };
}

async function token(): Promise<string> {
  try {
    return await googleAccessToken();
  } catch (e) {
    if ((e as { code?: unknown } | null)?.code === "reconnect") throw new AgendaError("reconnect", "Accès Google perdu");
    const detail = (e as { message?: unknown } | null)?.message;
    throw new AgendaError("network", typeof detail === "string" && detail ? `Jeton Google indisponible : ${detail}` : "Jeton Google indisponible");
  }
}

/** Appel authentifié ; 401 → nouveau jeton et un seul nouvel essai. */
async function request(url: string, init: RequestInit = {}): Promise<Raw> {
  for (let attempt = 0; ; attempt++) {
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${await token()}`);
    if (init.body) headers.set("Content-Type", "application/json");
    let res: Response;
    try {
      res = await fetch(url, { ...init, headers });
    } catch {
      throw new AgendaError("network", "Google injoignable");
    }
    if (res.status === 401 && attempt === 0) continue;
    if (!res.ok) {
      const body = obj(await res.json().catch(() => ({})));
      const message = str(obj(body.error).message) ?? `Erreur Google ${res.status}`;
      throw new AgendaError("http", message, res.status);
    }
    return obj(await res.json().catch(() => ({})));
  }
}

/** Suit les pages (`nextPageToken`) et renvoie tous les `items`. */
async function paged(base: string, params: Record<string, string>): Promise<unknown[]> {
  const items: unknown[] = [];
  let pageToken: string | undefined;
  do {
    const q = new URLSearchParams(params);
    if (pageToken) q.set("pageToken", pageToken);
    const page = await request(`${base}?${q}`);
    if (Array.isArray(page.items)) items.push(...page.items);
    pageToken = str(page.nextPageToken);
  } while (pageToken);
  return items;
}

const collator = new Intl.Collator("fr", { sensitivity: "base" });

export async function fetchCalendars(): Promise<Calendar[]> {
  const items = await paged(`${CALENDAR}/users/me/calendarList`, {});
  return items
    .map(obj)
    .filter((c) => str(c.id))
    .map((c) => ({
      id: c.id as string,
      name: str(c.summaryOverride) ?? str(c.summary) ?? (c.id as string),
      color: str(c.backgroundColor) ?? "",
      primary: c.primary === true,
      writable: c.accessRole === "owner" || c.accessRole === "writer",
    }))
    .sort((a, b) => Number(b.primary) - Number(a.primary) || collator.compare(a.name, b.name));
}

export async function fetchEvents(calendarId: string, start: Date, end: Date): Promise<AgendaEvent[]> {
  const items = await paged(`${CALENDAR}/calendars/${encodeURIComponent(calendarId)}/events`, {
    timeMin: start.toISOString(),
    timeMax: end.toISOString(),
    singleEvents: "true",
    orderBy: "startTime",
    maxResults: "2500",
  });
  return items.map((i) => parseEvent(i, calendarId)).filter((e): e is AgendaEvent => e !== null);
}

export async function fetchTaskLists(): Promise<TaskList[]> {
  const items = await paged(`${TASKS}/users/@me/lists`, { maxResults: "100" });
  return items
    .map(obj)
    .filter((l) => str(l.id))
    .map((l) => ({ id: l.id as string, name: str(l.title) ?? "Tâches" }));
}

/** Tâches non faites, plus celles terminées depuis `completedMin`. */
export async function fetchTasks(listId: string, completedMin: Date): Promise<Task[]> {
  const base = `${TASKS}/lists/${encodeURIComponent(listId)}/tasks`;
  const open = await paged(base, { showCompleted: "false", maxResults: "100" });
  const done = await paged(base, {
    showCompleted: "true",
    showHidden: "true",
    completedMin: completedMin.toISOString(),
    maxResults: "100",
  });
  const parse = (items: unknown[]) => items.map((i) => parseTask(i, listId)).filter((t): t is Task => t !== null);
  return [...parse(open).filter((t) => !t.done), ...parse(done).filter((t) => t.done)];
}

export async function setTaskDone(task: Task, done: boolean): Promise<void> {
  await request(`${TASKS}/lists/${encodeURIComponent(task.listId)}/tasks/${encodeURIComponent(task.id)}`, {
    method: "PATCH",
    body: JSON.stringify(done ? { status: "completed" } : { status: "needsAction", completed: null }),
  });
}

const eventsUrl = (calendarId: string) => `${CALENDAR}/calendars/${encodeURIComponent(calendarId)}/events`;
const tasksUrl = (listId: string) => `${TASKS}/lists/${encodeURIComponent(listId)}/tasks`;
const unreadable = () => new AgendaError("http", "Réponse de Google illisible");

/** Suppression : déjà supprimé chez Google (404, 410) compte comme un succès. */
async function remove(url: string): Promise<void> {
  try {
    await request(url, { method: "DELETE" });
  } catch (e) {
    if (e instanceof AgendaError && e.kind === "http" && (e.status === 404 || e.status === 410)) return;
    throw e;
  }
}

async function writeEvent(url: string, method: "POST" | "PATCH", calendarId: string, body: EventBody): Promise<AgendaEvent> {
  const event = parseEvent(await request(url, { method, body: JSON.stringify(body) }), calendarId);
  if (!event) throw unreadable();
  return event;
}

async function writeTask(url: string, method: "POST" | "PATCH", listId: string, body: TaskBody): Promise<Task> {
  const task = parseTask(await request(url, { method, body: JSON.stringify(body) }), listId);
  if (!task) throw unreadable();
  return task;
}

export function createEvent(calendarId: string, body: EventBody): Promise<AgendaEvent> {
  return writeEvent(eventsUrl(calendarId), "POST", calendarId, body);
}

export function updateEvent(calendarId: string, eventId: string, body: EventBody): Promise<AgendaEvent> {
  return writeEvent(`${eventsUrl(calendarId)}/${encodeURIComponent(eventId)}`, "PATCH", calendarId, body);
}

export function deleteEvent(calendarId: string, eventId: string): Promise<void> {
  return remove(`${eventsUrl(calendarId)}/${encodeURIComponent(eventId)}`);
}

export function createTask(listId: string, body: TaskBody): Promise<Task> {
  return writeTask(tasksUrl(listId), "POST", listId, body);
}

export function updateTask(task: Task, body: TaskBody): Promise<Task> {
  return writeTask(`${tasksUrl(task.listId)}/${encodeURIComponent(task.id)}`, "PATCH", task.listId, body);
}

export function deleteTask(task: Task): Promise<void> {
  return remove(`${tasksUrl(task.listId)}/${encodeURIComponent(task.id)}`);
}

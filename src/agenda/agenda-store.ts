import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { useAuth } from "../account/auth-store";
import { addMonths, fromYmd, shift, windowMonths, windowRange, ymd, type View } from "./dates";
import { eventBody, taskBody, type EventDraft, type TaskDraft } from "./drafts";
import {
  AgendaError,
  createEvent,
  createTask,
  deleteEvent,
  deleteTask,
  updateEvent,
  updateTask,
  fetchCalendars,
  fetchEvents,
  fetchTaskLists,
  fetchTasks,
  setTaskDone,
  type AgendaEvent,
  type Calendar,
  type Task,
  type TaskList,
} from "./google";

/** Mois gardés en cache au plus. */
const MAX_MONTHS = 12;

/** Fiche ouverte au-dessus de l'agenda : lecture ou formulaire. */
export type Card =
  | { kind: "event"; event: AgendaEvent }
  | { kind: "event-form"; draft: EventDraft; existing?: AgendaEvent }
  | { kind: "task"; task: Task }
  | { kind: "task-form"; draft: TaskDraft; existing?: Task };

export interface AgendaState {
  view: View;
  /** Jour de référence de la période affichée (`AAAA-MM-JJ`). */
  anchor: string;
  /** `none` : Google non connecté ; `lost` : accès perdu. */
  access: "ok" | "none" | "lost";
  loading: boolean;
  offline: boolean;
  /** Refus de Google (API désactivée, quota…) : son message, jusqu'au prochain succès. */
  error: string | null;
  updatedAt: number | null;
  /** Compte auquel appartient le cache. */
  uid: string | null;
  calendars: Calendar[];
  taskLists: TaskList[];
  tasks: Task[];
  /** Événements par mois (`AAAA-MM`) ; un événement de plusieurs mois est dans chacun. */
  events: Record<string, AgendaEvent[]>;
  /** Mois en cache, du plus récemment chargé au plus ancien. */
  recent: string[];
  /** Coches en cours d'envoi, par id de tâche. */
  pending: Record<string, boolean>;
  message: string | null;
  card: Card | null;
  /** Dernier agenda et dernière liste choisis à la création (cette machine). */
  lastCalendarId: string | null;
  lastListId: string | null;

  setView(v: View): void;
  move(dir: -1 | 1): void;
  goToday(): void;
  goTo(day: Date, view: View): void;
  refresh(): Promise<void>;
  toggleTask(task: Task): Promise<void>;
  resetFor(uid: string | null): void;
  clearMessage(): void;
  openCard(card: Card): void;
  closeCard(): void;
  defaultCalendarId(): string | null;
  defaultListId(): string | null;
  /** Écritures : attendent Google ; succès → cache à jour puis rafraîchissement ; échec → rien ne change. */
  saveEvent(draft: EventDraft, existing?: AgendaEvent): Promise<AgendaEvent>;
  deleteEvent(e: AgendaEvent): Promise<void>;
  saveTask(draft: TaskDraft, existing?: Task): Promise<Task>;
  deleteTask(t: Task): Promise<void>;
}

const EMPTY_CACHE = { calendars: [], taskLists: [], tasks: [], events: {}, recent: [], updatedAt: null };

let inflight: Promise<void> | null = null;
/** Horloge des coches : une coche postérieure au début d'un rafraîchissement l'emporte sur sa réponse. */
let clock = 0;
const touched = new Map<string, number>();
const taskKey = (t: Task) => `${t.listId}/${t.id}`;
const eventKey = (e: AgendaEvent) => `${e.calendarId}/${e.id}`;
const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

function monthBounds(key: string): [Date, Date] {
  const start = fromYmd(`${key}-01`);
  return [start, addMonths(start, 1)];
}

function overlaps(e: AgendaEvent, [start, end]: [Date, Date]): boolean {
  return e.start < end && (e.end > start || (e.end.getTime() === e.start.getTime() && e.start >= start));
}

/** Retire `old` et `saved` de tous les mois en cache, puis ajoute `saved` aux mois qu'il recouvre. */
function placeEvent(
  events: Record<string, AgendaEvent[]>,
  saved: AgendaEvent | null,
  old?: AgendaEvent,
): Record<string, AgendaEvent[]> {
  const drop = new Set([old, saved].filter((e): e is AgendaEvent => !!e).map(eventKey));
  return Object.fromEntries(
    Object.entries(events).map(([m, list]) => {
      const kept = list.filter((e) => !drop.has(eventKey(e)));
      return [m, saved && overlaps(saved, monthBounds(m)) ? [...kept, saved] : kept];
    }),
  );
}

export const useAgenda = create<AgendaState>()(
  persist(
    (set, get) => {
      /** Recharge si la période affichée sort des mois en cache. */
      const ensureWindow = () => {
        const { view, anchor, events } = get();
        if (windowMonths(view, fromYmd(anchor)).some((m) => !(m in events))) void get().refresh();
      };

      async function load(): Promise<void> {
        const { user, googleConnected, settings } = useAuth.getState();
        if (!user || !googleConnected) {
          set({ access: "none" });
          return;
        }
        const { view, anchor } = get();
        const months = windowMonths(view, fromYmd(anchor));
        const range = windowRange(months);
        const startedAt = clock;
        const owner = get().uid;
        // Compte changé pendant le chargement : la réponse appartient à l'ancien compte.
        const stale = () => get().uid !== owner;
        set({ loading: true });
        try {
          const [calendars, taskLists] = await Promise.all([fetchCalendars(), fetchTaskLists()]);
          const shownCals = calendars.filter((c) => !settings.hiddenCalendars.includes(c.id));
          const shownLists = taskLists.filter((l) => !settings.hiddenTaskLists.includes(l.id));
          const [eventLists, taskGroups] = await Promise.all([
            Promise.all(shownCals.map((c) => fetchEvents(c.id, range.start, range.end))),
            Promise.all(shownLists.map((l) => fetchTasks(l.id, range.start))),
          ]);

          if (stale()) return;
          const all = eventLists.flat();
          const local = new Map(get().tasks.map((t) => [taskKey(t), t]));
          const tasks = taskGroups.flat().map((t) => {
            const mine = local.get(taskKey(t));
            const changed = get().pending[t.id] || (touched.get(taskKey(t)) ?? 0) > startedAt;
            return mine && changed ? mine : t;
          });

          const events = { ...get().events };
          for (const m of months) {
            const bounds = monthBounds(m);
            events[m] = all.filter((e) => overlaps(e, bounds));
          }
          const recent = [...months, ...get().recent.filter((m) => !months.includes(m))];
          for (const m of recent.slice(MAX_MONTHS)) delete events[m];

          set({
            calendars,
            taskLists,
            tasks,
            events,
            recent: recent.slice(0, MAX_MONTHS),
            access: "ok",
            offline: false,
            error: null,
            updatedAt: Date.now(),
          });
        } catch (e) {
          if (stale()) return;
          console.error("Agenda non mis à jour :", e);
          if (e instanceof AgendaError && e.kind === "reconnect") set({ access: "lost" });
          else if (e instanceof AgendaError && e.kind === "http") set({ error: e.message, offline: false });
          else set({ offline: true });
        } finally {
          set({ loading: false });
        }
      }

      /** Accès perdu pendant une écriture : écran « Accès Google perdu ». L'erreur est relayée. */
      async function guard<T>(p: Promise<T>): Promise<T> {
        try {
          return await p;
        } catch (e) {
          if (e instanceof AgendaError && e.kind === "reconnect") set({ access: "lost" });
          throw e;
        }
      }

      return {
        view: "month",
        card: null,
        lastCalendarId: null,
        lastListId: null,
        anchor: ymd(new Date()),
        access: "ok",
        loading: false,
        offline: false,
        error: null,
        uid: null,
        pending: {},
        message: null,
        ...EMPTY_CACHE,

        setView(view) {
          set({ view });
          ensureWindow();
        },
        move(dir) {
          set({ anchor: ymd(shift(get().view, fromYmd(get().anchor), dir)) });
          ensureWindow();
        },
        goToday() {
          set({ anchor: ymd(new Date()) });
          ensureWindow();
        },
        goTo(day, view) {
          set({ anchor: ymd(day), view });
          ensureWindow();
        },

        refresh() {
          if (!inflight) {
            const mine: Promise<void> = load().finally(() => {
              if (inflight === mine) inflight = null;
            });
            inflight = mine;
          }
          return inflight;
        },

        async toggleTask(task) {
          const key = taskKey(task);
          const done = !task.done;
          const apply = (value: boolean) =>
            set({ tasks: get().tasks.map((t) => (taskKey(t) === key ? { ...t, done: value } : t)) });
          touched.set(key, ++clock);
          apply(done);
          set({ pending: { ...get().pending, [task.id]: true } });
          try {
            await setTaskDone(task, done);
          } catch (e) {
            apply(task.done);
            if (e instanceof AgendaError && e.kind === "reconnect") set({ access: "lost" });
            set({
              message:
                e instanceof AgendaError && e.kind === "network"
                  ? "Tâche non enregistrée : hors ligne"
                  : "Tâche non enregistrée",
            });
          } finally {
            const { [task.id]: _, ...pending } = get().pending;
            set({ pending });
          }
        },

        resetFor(uid) {
          if (uid === get().uid) return;
          inflight = null;
          set({ uid, ...EMPTY_CACHE, access: "ok", offline: false, error: null, loading: false });
        },

        clearMessage() {
          set({ message: null });
        },

        openCard(card) {
          set({ card });
        },
        closeCard() {
          set({ card: null });
        },

        defaultCalendarId() {
          const { calendars, lastCalendarId } = get();
          const writable = calendars.filter((c) => c.writable);
          return (writable.find((c) => c.id === lastCalendarId) ?? writable.find((c) => c.primary) ?? writable[0])?.id ?? null;
        },
        defaultListId() {
          const { taskLists, lastListId } = get();
          return (taskLists.find((l) => l.id === lastListId) ?? taskLists[0])?.id ?? null;
        },

        async saveEvent(draft, existing) {
          const body = eventBody(draft, timeZone());
          const saved = await guard(
            existing ? updateEvent(existing.calendarId, existing.id, body) : createEvent(draft.calendarId, body),
          );
          set({ events: placeEvent(get().events, saved, existing), ...(existing ? {} : { lastCalendarId: draft.calendarId }) });
          void get().refresh();
          return saved;
        },
        async deleteEvent(e) {
          await guard(deleteEvent(e.calendarId, e.id));
          set({ events: placeEvent(get().events, null, e) });
          void get().refresh();
        },
        async saveTask(draft, existing) {
          const body = taskBody(draft);
          const saved = await guard(existing ? updateTask(existing, body) : createTask(draft.listId, body));
          const others = get().tasks.filter((t) => taskKey(t) !== taskKey(saved));
          const tasks = existing ? get().tasks.map((t) => (taskKey(t) === taskKey(saved) ? saved : t)) : [...others, saved];
          set({ tasks, ...(existing ? {} : { lastListId: draft.listId }) });
          void get().refresh();
          return saved;
        },
        async deleteTask(t) {
          await guard(deleteTask(t));
          set({ tasks: get().tasks.filter((x) => taskKey(x) !== taskKey(t)) });
          void get().refresh();
        },
      };
    },
    {
      name: "quartz.agenda",
      // Les dates des événements sont relues en `Date`.
      storage: createJSONStorage(() => localStorage, {
        reviver: (key, value) => ((key === "start" || key === "end") && typeof value === "string" ? new Date(value) : value),
      }),
      partialize: (s) => ({
        view: s.view,
        uid: s.uid,
        updatedAt: s.updatedAt,
        calendars: s.calendars,
        taskLists: s.taskLists,
        tasks: s.tasks,
        events: s.events,
        recent: s.recent,
        lastCalendarId: s.lastCalendarId,
        lastListId: s.lastListId,
      }),
    },
  ),
);

type Window = Pick<AgendaState, "view" | "anchor" | "events">;

/** Événements de la fenêtre affichée, sans doublons ni agendas masqués. */
export function visibleEvents(s: Window, hiddenCalendars: string[]): AgendaEvent[] {
  const seen = new Set<string>();
  const out: AgendaEvent[] = [];
  for (const m of windowMonths(s.view, fromYmd(s.anchor))) {
    for (const e of s.events[m] ?? []) {
      const key = `${e.calendarId}/${e.id}`;
      if (seen.has(key) || hiddenCalendars.includes(e.calendarId)) continue;
      seen.add(key);
      out.push(e);
    }
  }
  return out;
}

export function visibleTasks(s: Pick<AgendaState, "tasks">, hiddenTaskLists: string[]): Task[] {
  return s.tasks.filter((t) => !hiddenTaskLists.includes(t.listId));
}

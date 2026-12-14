import { CalendarPlus } from "lucide-react";
import { useAgenda } from "../../agenda/agenda-store";
import { eventDraftFrom, newEventDraft, newTaskDraft, type EventDraft, type TaskDraft } from "../../agenda/drafts";
import { writeError } from "../../agenda/form-ui";
import { loadChrono, parseEntry, type Entry } from "../../agenda/parse-entry";
import { fromYmd } from "../../agenda/dates";
import { useShell } from "../../app/shell-store";
import { PaletteError } from "../execute";
import { usePalette } from "../palette-store";
import type { PaletteAction, Provider, ScoredItem } from "../types";

const AMETHYST = "#A98BE0";
const DAY = new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", month: "short" });
const TIME = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });

type Form = { kind: "event-form"; draft: EventDraft } | { kind: "task-form"; draft: TaskDraft };

function line(title: string, primary: PaletteAction, secondary?: PaletteAction[]): ScoredItem {
  return { id: "entry:preview", title, icon: CalendarPlus, color: AMETHYST, volatile: true, score: 1, positions: [], primary, secondary };
}

const info = (title: string, feedback: string) => line(title, { label: "Indisponible", keepQuery: true, feedback, run: () => {} });

const openForm = (form: Form) => () => {
  useShell.getState().setSection("agenda");
  useAgenda.getState().openCard(form);
};

function eventForm(entry: Extract<Entry, { kind: "event" }>, calendarId: string): Form {
  if (!entry.start || !entry.end) {
    return { kind: "event-form", draft: { ...newEventDraft(new Date(), calendarId), title: entry.title, location: entry.location } };
  }
  const draft = eventDraftFrom({
    id: "",
    calendarId,
    title: entry.title,
    allDay: entry.allDay,
    start: entry.start,
    end: entry.end,
    location: entry.location,
    recurring: false,
  });
  return { kind: "event-form", draft };
}

/** Crée, puis confirme ; un refus devient « Non créé : … » et garde la saisie. */
const create = (save: () => Promise<unknown>, done: string) => async () => {
  try {
    await save();
  } catch (e) {
    throw new PaletteError(`Non créé : ${writeError(e)}`);
  }
  usePalette.getState().showFlash(done);
};

function preview(entry: Entry): ScoredItem {
  const agenda = useAgenda.getState();
  if (entry.kind === "task") {
    const listId = agenda.defaultListId();
    if (!listId) return info("Aucune liste de tâches", "Aucune liste de tâches");
    const list = agenda.taskLists.find((l) => l.id === listId)!.name;
    const draft: TaskDraft = { ...newTaskDraft(entry.due, listId), title: entry.title };
    const form: Form = { kind: "task-form", draft };
    return line(
      `Tâche : ${entry.title} · ${entry.due ? DAY.format(fromYmd(entry.due)) : "Sans date"} · ${list}`,
      { label: "Créer", run: create(() => useAgenda.getState().saveTask(draft), "Tâche créée") },
      [{ label: "Compléter", run: openForm(form) }],
    );
  }

  const calendarId = agenda.defaultCalendarId();
  if (!calendarId) return info("Aucun agenda modifiable · écrire « e tâche … »", "Aucun agenda modifiable");
  const form = eventForm(entry, calendarId);
  const complete = { label: "Compléter", run: openForm(form) };
  if (!entry.start || !entry.end) {
    return line(`${entry.title} · Date non comprise · Entrée pour compléter`, complete, [complete]);
  }
  const calendar = agenda.calendars.find((c) => c.id === calendarId)!.name;
  const when = entry.allDay ? "Toute la journée" : `${TIME.format(entry.start)} – ${TIME.format(entry.end)}`;
  const parts = [entry.title, DAY.format(entry.start), when, entry.location, calendar].filter(Boolean);
  return line(
    parts.join(" · "),
    { label: "Créer", run: create(() => useAgenda.getState().saveEvent(form.draft as EventDraft), "Événement créé") },
    [complete],
  );
}

/** `e …` : un événement ou une tâche en langage naturel, avec aperçu. */
export const entryProvider: Provider = {
  id: "entry",
  group: "Agenda",
  prefix: "e",
  pinned: true,
  search(text, ctx, forced) {
    if (!forced || text.trim() === "") return [];
    if (!ctx.auth.googleConnected) {
      return [line("Agenda Google non connecté", { label: "Connecter", run: () => useShell.getState().openSettings("comptes") })];
    }
    return loadChrono().then((chrono) => [preview(parseEntry(text, new Date(), chrono))]);
  },
};

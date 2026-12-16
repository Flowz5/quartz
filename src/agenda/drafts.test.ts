import { expect, test } from "vitest";
import {
  eventBody,
  eventDraftFrom,
  newEventDraft,
  newTaskDraft,
  taskBody,
  taskDraftFrom,
  validateEvent,
  validateTask,
} from "./drafts";
import type { AgendaEvent } from "./google";

const ev = (o: Partial<AgendaEvent>): AgendaEvent => ({
  id: "e",
  calendarId: "a",
  title: "E",
  allDay: false,
  start: new Date(2026, 11, 7, 9),
  end: new Date(2026, 11, 7, 10),
  recurring: false,
  ...o,
});

test("journée entière de trois jours : fin incluse à l'écran, exclusive chez Google", () => {
  const e = ev({ allDay: true, start: new Date(2026, 11, 7), end: new Date(2026, 11, 10) });
  const d = eventDraftFrom(e);
  expect([d.startDate, d.endDate]).toEqual(["2026-12-07", "2026-12-09"]);
  expect(eventBody(d, "Europe/Paris")).toMatchObject({ start: { date: "2026-12-07" }, end: { date: "2026-12-10" } });
});

test("horaire : instants locaux et fuseau", () => {
  const d = { ...newEventDraft(new Date(2026, 11, 7), "a", 14 * 60 + 40), title: " Maths " };
  expect([d.startTime, d.endTime, d.endDate]).toEqual(["14:30", "15:30", "2026-12-07"]);
  const b = eventBody(d, "Europe/Paris") as { summary: string; start: { dateTime: string; timeZone: string } };
  expect(b.summary).toBe("Maths");
  expect(new Date(b.start.dateTime).getTime()).toBe(new Date(2026, 11, 7, 14, 30).getTime());
  expect(b.start.timeZone).toBe("Europe/Paris");
});

test("clic à 23:40 : fin le lendemain à 00:30", () => {
  const d = newEventDraft(new Date(2026, 11, 7), "a", 23 * 60 + 40);
  expect([d.startTime, d.endDate, d.endTime]).toEqual(["23:30", "2026-12-08", "00:30"]);
});

test("clic sur un jour du mois : journée entière", () =>
  expect(newEventDraft(new Date(2026, 11, 7), "a")).toMatchObject({
    allDay: true,
    startDate: "2026-12-07",
    endDate: "2026-12-07",
    calendarId: "a",
    title: "",
  }));

test("validation", () => {
  const d = newEventDraft(new Date(2026, 11, 7), "a", 600);
  expect(validateEvent({ ...d, title: "  " })).toBe("Titre requis");
  expect(validateEvent({ ...d, title: "X", endTime: "10:00" })).toBe("La fin doit être après le début");
  expect(validateEvent({ ...d, title: "X", allDay: true, endDate: "2026-12-06" })).toBe("La fin doit être après le début");
  expect(validateEvent({ ...d, title: "X", allDay: true })).toBeNull();
  expect(validateEvent({ ...d, title: "X" })).toBeNull();
});

test("lieu et description nettoyés", () => {
  const d = { ...newEventDraft(new Date(2026, 11, 7), "a", 600), title: "X", location: " B12 ", description: "Notes" };
  expect(eventBody(d, "UTC")).toMatchObject({ location: "B12", description: "Notes" });
});

test("tâche : échéance envoyée à minuit UTC, effaçable", () => {
  expect(taskBody({ title: "Rendu", due: "2026-12-18", listId: "l", notes: "" })).toEqual({
    title: "Rendu",
    notes: "",
    due: "2026-12-18T00:00:00.000Z",
  });
  expect(taskBody({ title: " Rendu ", due: null, listId: "l", notes: "x" })).toEqual({ title: "Rendu", notes: "x", due: null });
  expect(validateTask(newTaskDraft(null, "l"))).toBe("Titre requis");
  expect(validateTask({ ...newTaskDraft(null, "l"), title: "X" })).toBeNull();
});

test("brouillon d'une tâche existante", () =>
  expect(taskDraftFrom({ id: "t", listId: "l", title: "X", due: "2026-12-18", done: false, notes: "n" })).toEqual({
    title: "X",
    due: "2026-12-18",
    listId: "l",
    notes: "n",
  }));

test("brouillon d'un événement horaire existant", () =>
  expect(eventDraftFrom(ev({ start: new Date(2026, 11, 7, 22), end: new Date(2026, 11, 8, 2), location: "B12" }))).toMatchObject({
    allDay: false,
    startDate: "2026-12-07",
    startTime: "22:00",
    endDate: "2026-12-08",
    endTime: "02:00",
    location: "B12",
    description: "",
    calendarId: "a",
  }));

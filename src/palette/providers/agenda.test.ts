import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { useAgenda } from "../../agenda/agenda-store";
import { AgendaError } from "../../agenda/google";
import { useShell } from "../../app/shell-store";
import { search } from "../engine";
import { executeItem } from "../execute";
import { usePalette } from "../palette-store";
import type { PaletteContext, ScoredItem } from "../types";
import { PROVIDERS } from ".";
import { entryProvider } from "./agenda";

vi.mock("../../app/overlay", () => ({ hideOverlay: vi.fn(), quitApp: vi.fn() }));

const ctx = (googleConnected = true): PaletteContext => ({
  auth: { status: "ready", user: null, googleConnected },
  machine: null,
  notes: { status: "ready", paths: [] },
  projects: [],
  bookmarks: [],
});
const saveEvent = vi.fn();
const saveTask = vi.fn();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 14, 12));
  vi.clearAllMocks();
  saveEvent.mockResolvedValue({});
  saveTask.mockResolvedValue({});
  useShell.setState({ section: "home", query: "" });
  usePalette.setState({ flash: null });
  useAgenda.setState({
    calendars: [
      { id: "f", name: "Fériés", color: "#16a765", primary: false, writable: false },
      { id: "c", name: "Fac", color: "#9a9cff", primary: true, writable: true },
    ],
    taskLists: [{ id: "l", name: "Mes tâches" }],
    lastCalendarId: null,
    lastListId: null,
    card: null,
    saveEvent,
    saveTask,
  });
});
afterEach(() => vi.useRealTimers());

const one = async (text: string, c = ctx()) => {
  const r = (await entryProvider.search!(text, c, true)) as ScoredItem[];
  expect(r).toHaveLength(1);
  return r[0];
};

test("sans préfixe : rien ; e vide : rien", async () => {
  expect(await entryProvider.search!("maths demain", ctx(), false)).toEqual([]);
  expect(await entryProvider.search!("", ctx(), true)).toEqual([]);
  expect(entryProvider).toMatchObject({ id: "entry", group: "Agenda", prefix: "e", pinned: true });
});

test("aperçu d'un événement", async () =>
  expect((await one("maths demain 14h-16h salle B12")).title).toBe("Maths · mar. 15 déc. · 14:00 – 16:00 · salle B12 · Fac"));

test("aperçu d'une journée entière", async () =>
  expect((await one("révisions vendredi")).title).toBe("Révisions · ven. 18 déc. · Toute la journée · Fac"));

test("aperçu d'une tâche", async () => {
  expect((await one("tâche rendu TP vendredi")).title).toBe("Tâche : Rendu TP · ven. 18 déc. · Mes tâches");
  expect((await one("tâche acheter câble")).title).toBe("Tâche : Acheter câble · Sans date · Mes tâches");
});

test("Entrée crée l'événement et confirme", async () => {
  const item = await one("maths demain 14h-16h salle B12");
  useShell.setState({ query: "e maths demain 14h-16h salle B12" });
  await executeItem(item, item.primary);
  expect(saveEvent).toHaveBeenCalledWith(
    expect.objectContaining({
      title: "Maths",
      allDay: false,
      startDate: "2026-12-15",
      startTime: "14:00",
      endDate: "2026-12-15",
      endTime: "16:00",
      location: "salle B12",
      calendarId: "c",
    }),
  );
  expect(usePalette.getState().flash).toBe("Événement créé");
  expect(useShell.getState().query).toBe("");
});

test("Entrée crée la tâche", async () => {
  const item = await one("tâche rendu TP vendredi");
  await executeItem(item, item.primary);
  expect(saveTask).toHaveBeenCalledWith({ title: "Rendu TP", due: "2026-12-18", listId: "l", notes: "" });
  expect(usePalette.getState().flash).toBe("Tâche créée");
});

test("échec : Non créé : <raison>, saisie gardée", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  saveEvent.mockRejectedValue(new AgendaError("http", "Quota dépassé", 403));
  const item = await one("maths demain 14h");
  useShell.setState({ query: "e maths demain 14h" });
  await executeItem(item, item.primary);
  expect(usePalette.getState().flash).toBe("Non créé : Quota dépassé");
  expect(useShell.getState().query).toBe("e maths demain 14h");
});

test("Tab ouvre le formulaire rempli dans la section Agenda", async () => {
  const item = await one("maths demain 14h-16h salle B12");
  await executeItem(item, item.secondary![0]);
  expect(useShell.getState().section).toBe("agenda");
  expect(useAgenda.getState().card).toMatchObject({
    kind: "event-form",
    draft: { title: "Maths", startDate: "2026-12-15", startTime: "14:00", endTime: "16:00", location: "salle B12" },
  });
  expect(saveEvent).not.toHaveBeenCalled();
});

test("Tab sur une tâche : formulaire de tâche", async () => {
  const item = await one("tâche rendu TP vendredi");
  await executeItem(item, item.secondary![0]);
  expect(useAgenda.getState().card).toEqual({ kind: "task-form", draft: { title: "Rendu TP", due: "2026-12-18", listId: "l", notes: "" } });
});

test("sans date : Entrée ouvre le formulaire", async () => {
  const item = await one("appeler maman");
  expect(item.title).toBe("Appeler maman · Date non comprise · Entrée pour compléter");
  await executeItem(item, item.primary);
  expect(saveEvent).not.toHaveBeenCalled();
  expect(useAgenda.getState().card).toMatchObject({ kind: "event-form", draft: { title: "Appeler maman" } });
});

test("sans Google : Agenda Google non connecté", async () => {
  const item = await one("maths demain", ctx(false));
  expect(item.title).toBe("Agenda Google non connecté");
  await executeItem(item, item.primary);
  expect(useShell.getState()).toMatchObject({ section: "settings", settingsTarget: "comptes" });
});

test("aucun agenda modifiable : ligne d'explication", async () => {
  useAgenda.setState({ calendars: [] });
  const item = await one("maths demain 14h");
  expect(item.title).toBe("Aucun agenda modifiable · écrire « e tâche … »");
  await executeItem(item, item.primary);
  expect(saveEvent).not.toHaveBeenCalled();
});

test("« e maths demain » passe par le préfixe e seulement", async () => {
  const r = search("e maths demain", PROVIDERS, ctx(), {}, 0);
  expect(r.groups).toEqual([]);
  expect((await Promise.all(r.pending)).map((g) => g.providerId)).toEqual(["entry"]);
});

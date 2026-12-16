import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { DEFAULT_ACCOUNT_SETTINGS } from "../account/account-settings";
import { useAuth } from "../account/auth-store";
import { useAgenda, visibleEvents, visibleTasks } from "./agenda-store";
import * as google from "./google";
import { AgendaError, type AgendaEvent, type Task } from "./google";
import { eventDraftFrom, newEventDraft, newTaskDraft } from "./drafts";

vi.mock("../account/auth-store", async () => {
  const { create } = await import("zustand");
  return { useAuth: create(() => ({})), googleAccessToken: vi.fn() };
});
vi.mock("./google", async (orig) => ({
  ...(await orig<typeof import("./google")>()),
  fetchCalendars: vi.fn(),
  fetchEvents: vi.fn(),
  fetchTaskLists: vi.fn(),
  fetchTasks: vi.fn(),
  setTaskDone: vi.fn(),
  createEvent: vi.fn(),
  updateEvent: vi.fn(),
  deleteEvent: vi.fn(),
  createTask: vi.fn(),
  updateTask: vi.fn(),
  deleteTask: vi.fn(),
}));

const CALS = [
  { id: "a", name: "A", color: "#9a9cff", primary: true, writable: true },
  { id: "b", name: "B", color: "#16a765", primary: false, writable: true },
];
const ev = (id: string, start: Date, end: Date, calendarId = "a"): AgendaEvent => ({
  id,
  calendarId,
  title: id,
  allDay: false,
  start,
  end,
  recurring: false,
});
const task = (id: string, done = false): Task => ({ id, listId: "l", title: id, due: "2026-12-07", done });
const deferred = <T,>() => {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((a, b) => ((resolve = a), (reject = b)));
  return { promise, resolve, reject };
};
const auth = (o: { hiddenCalendars?: string[]; googleConnected?: boolean; user?: boolean } = {}) =>
  useAuth.setState({
    user: o.user === false ? null : { uid: "u1" },
    googleConnected: o.googleConnected ?? true,
    settings: { ...DEFAULT_ACCOUNT_SETTINGS, hiddenCalendars: o.hiddenCalendars ?? [] },
  } as never);
const state = () => useAgenda.getState();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 14, 12));
  vi.mocked(google.fetchCalendars).mockReset().mockResolvedValue(CALS);
  vi.mocked(google.fetchEvents).mockReset().mockResolvedValue([]);
  vi.mocked(google.fetchTaskLists).mockReset().mockResolvedValue([{ id: "l", name: "Tâches" }]);
  vi.mocked(google.fetchTasks).mockReset().mockResolvedValue([]);
  vi.mocked(google.setTaskDone).mockReset().mockResolvedValue();
  auth();
  useAgenda.setState({
    view: "month",
    anchor: "2026-12-14",
    access: "ok",
    loading: false,
    offline: false,
    updatedAt: null,
    uid: "u1",
    calendars: [],
    taskLists: [],
    tasks: [],
    events: {},
    recent: [],
    pending: {},
    message: null,
    error: null,
  });
});
afterEach(() => vi.useRealTimers());

test("sans Google : access none, aucun appel", async () => {
  auth({ googleConnected: false });
  await state().refresh();
  expect(state().access).toBe("none");
  expect(google.fetchCalendars).not.toHaveBeenCalled();
});

test("refresh charge la fenêtre : agendas non masqués seulement", async () => {
  auth({ hiddenCalendars: ["b"] });
  await state().refresh();
  expect(google.fetchEvents).toHaveBeenCalledTimes(1);
  expect(google.fetchEvents).toHaveBeenCalledWith("a", new Date(2026, 10, 1), new Date(2027, 1, 1));
  expect(google.fetchTasks).toHaveBeenCalledWith("l", new Date(2026, 10, 1));
  expect(state()).toMatchObject({ access: "ok", offline: false, loading: false, calendars: CALS });
  expect(state().updatedAt).toBe(Date.now());
  expect(Object.keys(state().events).sort()).toEqual(["2026-11", "2026-12", "2027-01"]);
});

test("un événement de deux mois va dans les deux", async () => {
  const e = ev("x", new Date(2026, 10, 30, 10), new Date(2026, 11, 2, 10));
  vi.mocked(google.fetchEvents).mockImplementation(async (id) => (id === "a" ? [e] : []));
  await state().refresh();
  expect(state().events["2026-11"].map((x) => x.id)).toEqual(["x"]);
  expect(state().events["2026-12"].map((x) => x.id)).toEqual(["x"]);
  expect(state().events["2027-01"]).toEqual([]);
  expect(visibleEvents(state(), []).map((x) => x.id)).toEqual(["x"]);
});

test("masquer un agenda le retire de l'affichage sans appel", async () => {
  vi.mocked(google.fetchEvents).mockResolvedValue([ev("x", new Date(2026, 11, 7, 9), new Date(2026, 11, 7, 10))]);
  await state().refresh();
  vi.mocked(google.fetchEvents).mockClear();
  expect(visibleEvents(state(), ["a"])).toEqual([]);
  expect(google.fetchEvents).not.toHaveBeenCalled();
});

test("listes de tâches masquées : ni chargées ni affichées", async () => {
  vi.mocked(google.fetchTaskLists).mockResolvedValue([
    { id: "l", name: "L" },
    { id: "m", name: "M" },
  ]);
  useAuth.setState({ settings: { ...DEFAULT_ACCOUNT_SETTINGS, hiddenTaskLists: ["m"] } } as never);
  await state().refresh();
  expect(google.fetchTasks).toHaveBeenCalledTimes(1);
  useAgenda.setState({ tasks: [task("t"), { ...task("u"), listId: "m" }] });
  expect(visibleTasks(state(), ["m"]).map((t) => t.id)).toEqual(["t"]);
});

test("refresh en double : un seul chargement", async () => {
  await Promise.all([state().refresh(), state().refresh()]);
  expect(google.fetchCalendars).toHaveBeenCalledTimes(1);
});

test("réseau coupé : offline, cache gardé", async () => {
  useAgenda.setState({ events: { "2026-12": [ev("x", new Date(2026, 11, 7, 9), new Date(2026, 11, 7, 10))] } });
  vi.mocked(google.fetchCalendars).mockRejectedValue(new AgendaError("network", "x"));
  await state().refresh();
  expect(state()).toMatchObject({ offline: true, loading: false, access: "ok" });
  expect(state().events["2026-12"]).toHaveLength(1);
});

test("accès perdu : access lost", async () => {
  vi.mocked(google.fetchCalendars).mockRejectedValue(new AgendaError("reconnect", "x"));
  await state().refresh();
  expect(state().access).toBe("lost");
});

test("accès perdu au milieu du chargement : rien n'est remplacé", async () => {
  const old = { "2026-12": [ev("old", new Date(2026, 11, 7, 9), new Date(2026, 11, 7, 10))] };
  useAgenda.setState({ events: old });
  vi.mocked(google.fetchEvents).mockResolvedValue([ev("new", new Date(2026, 11, 8, 9), new Date(2026, 11, 8, 10))]);
  vi.mocked(google.fetchTasks).mockRejectedValue(new AgendaError("reconnect", "x"));
  await state().refresh();
  expect(state().access).toBe("lost");
  expect(state().events).toEqual(old);
});

test("changer de période dans la fenêtre : pas de rechargement ; au-delà : rechargement", async () => {
  await state().refresh();
  vi.mocked(google.fetchCalendars).mockClear();
  state().goTo(new Date(2026, 11, 9), "week");
  await Promise.resolve();
  expect(google.fetchCalendars).not.toHaveBeenCalled();
  expect(state()).toMatchObject({ view: "week", anchor: "2026-12-09" });
  state().setView("month");
  state().move(1);
  expect(state().anchor).toBe("2027-01-01");
  await vi.waitFor(() => expect(google.fetchCalendars).toHaveBeenCalledTimes(1));
});

test("aujourd'hui", () => {
  useAgenda.setState({ anchor: "2025-01-01", events: { "2024-12": [], "2025-01": [], "2025-02": [] } });
  state().goToday();
  expect(state().anchor).toBe("2026-12-14");
});

test("au plus 12 mois en cache", async () => {
  for (let i = 0; i < 13; i++) {
    useAgenda.setState({ anchor: `20${String(20 + i)}-06-15` });
    await state().refresh();
  }
  const keys = Object.keys(state().events);
  expect(keys.length).toBeLessThanOrEqual(12);
  expect(keys).not.toContain("2020-05");
  expect(keys).toContain("2032-07");
  expect(state().recent.slice(0, 3)).toEqual(["2032-05", "2032-06", "2032-07"]);
});

test("autre compte : cache vidé", () => {
  useAgenda.setState({ uid: "u1", events: { "2026-12": [] }, tasks: [task("t")], updatedAt: 5 });
  state().resetFor("u1");
  expect(state().tasks).toHaveLength(1);
  state().resetFor("u2");
  expect(state()).toMatchObject({ uid: "u2", events: {}, tasks: [], updatedAt: null, calendars: [] });
});

test("coche : immédiate puis envoyée", async () => {
  const d = deferred<void>();
  vi.mocked(google.setTaskDone).mockReturnValue(d.promise);
  useAgenda.setState({ tasks: [task("t")] });
  const p = state().toggleTask(task("t"));
  expect(state().tasks[0].done).toBe(true);
  expect(state().pending.t).toBe(true);
  d.resolve();
  await p;
  expect(google.setTaskDone).toHaveBeenCalledWith(task("t"), true);
  expect(state().pending.t).toBeUndefined();
  expect(state().tasks[0].done).toBe(true);
});

test("coche refusée : retour arrière et message", async () => {
  vi.mocked(google.setTaskDone).mockRejectedValue(new AgendaError("network", "x"));
  useAgenda.setState({ tasks: [task("t")] });
  await state().toggleTask(task("t"));
  expect(state().tasks[0].done).toBe(false);
  expect(state().message).toBe("Tâche non enregistrée : hors ligne");
  vi.mocked(google.setTaskDone).mockRejectedValue(new AgendaError("http", "x", 500));
  await state().toggleTask(task("t"));
  expect(state().message).toBe("Tâche non enregistrée");
  state().clearMessage();
  expect(state().message).toBeNull();
});

test("coche pendant un rafraîchissement : gardée", async () => {
  const tasks = deferred<Task[]>();
  vi.mocked(google.fetchTasks).mockReturnValue(tasks.promise);
  useAgenda.setState({ tasks: [task("t")] });
  const r = state().refresh();
  await state().toggleTask(task("t"));
  tasks.resolve([task("t"), task("u")]);
  await r;
  expect(state().tasks.find((t) => t.id === "t")!.done).toBe(true);
  expect(state().tasks.map((t) => t.id)).toEqual(["t", "u"]);
});

test("cache relu : dates restaurées", async () => {
  await useAgenda.persist.rehydrate();
  useAgenda.setState({ events: { "2026-12": [ev("x", new Date(2026, 11, 7, 9), new Date(2026, 11, 7, 10))] } });
  const raw = localStorage.getItem("quartz.agenda")!;
  useAgenda.setState({ events: {} });
  localStorage.setItem("quartz.agenda", raw);
  await useAgenda.persist.rehydrate();
  expect(state().events["2026-12"][0].start).toBeInstanceOf(Date);
  expect(state().events["2026-12"][0].start.getHours()).toBe(9);
});

test("changement de compte pendant un chargement : la réponse est ignorée", async () => {
  const cals = deferred<typeof CALS>();
  vi.mocked(google.fetchCalendars).mockReturnValueOnce(cals.promise);
  const r = state().refresh();
  state().resetFor("u2");
  cals.resolve(CALS);
  await r;
  expect(state()).toMatchObject({ uid: "u2", calendars: [], events: {}, updatedAt: null });
});

test("erreur de Google : message gardé, pas « hors ligne », effacé au succès suivant", async () => {
  vi.mocked(google.fetchTaskLists).mockRejectedValueOnce(new AgendaError("http", "API désactivée", 403));
  await state().refresh();
  expect(state()).toMatchObject({ offline: false, error: "API désactivée" });
  await state().refresh();
  expect(state().error).toBeNull();
});

describe("écritures", () => {
  const E = ev("x", new Date(2026, 11, 7, 9), new Date(2026, 11, 7, 10));
  beforeEach(() => {
    useAgenda.setState({
      calendars: CALS,
      taskLists: [{ id: "l", name: "L" }, { id: "m", name: "M" }],
      events: { "2026-11": [], "2026-12": [E], "2027-01": [] },
      tasks: [task("t")],
      lastCalendarId: null,
      lastListId: null,
      refresh: vi.fn(() => Promise.resolve()),
    });
  });

  test("créer un événement : ajouté au mois en cache, dernier agenda retenu", async () => {
    const created = ev("n", new Date(2026, 11, 8, 9), new Date(2026, 11, 8, 10), "b");
    vi.mocked(google.createEvent).mockResolvedValue(created);
    const draft = { ...newEventDraft(new Date(2026, 11, 8), "b", 540), title: "N" };
    await expect(state().saveEvent(draft)).resolves.toBe(created);
    expect(google.createEvent).toHaveBeenCalledWith("b", expect.objectContaining({ summary: "N" }));
    expect(state().events["2026-12"].map((e) => e.id)).toEqual(["x", "n"]);
    expect(state().lastCalendarId).toBe("b");
    expect(state().refresh).toHaveBeenCalled();
  });

  test("modifier : l'ancien est remplacé, y compris s'il change de mois", async () => {
    const moved = { ...E, start: new Date(2027, 0, 5, 9), end: new Date(2027, 0, 5, 10) };
    vi.mocked(google.updateEvent).mockResolvedValue(moved);
    await state().saveEvent(eventDraftFrom(E), E);
    expect(google.updateEvent).toHaveBeenCalledWith("a", "x", expect.any(Object));
    expect(state().events["2026-12"]).toEqual([]);
    expect(state().events["2027-01"]).toEqual([moved]);
    expect(state().lastCalendarId).toBeNull();
  });

  test("événement sur deux mois : présent dans les deux", async () => {
    const long = ev("n", new Date(2026, 10, 30, 22), new Date(2026, 11, 1, 2));
    vi.mocked(google.createEvent).mockResolvedValue(long);
    await state().saveEvent(newEventDraft(new Date(2026, 10, 30), "a", 1320));
    expect(state().events["2026-11"].map((e) => e.id)).toEqual(["n"]);
    expect(state().events["2026-12"].map((e) => e.id)).toEqual(["x", "n"]);
  });

  test("supprimer : retiré de tous les mois", async () => {
    vi.mocked(google.deleteEvent).mockResolvedValue();
    await state().deleteEvent(E);
    expect(google.deleteEvent).toHaveBeenCalledWith("a", "x");
    expect(state().events["2026-12"]).toEqual([]);
  });

  test("échec : cache inchangé et erreur relayée", async () => {
    const before = state().events;
    vi.mocked(google.updateEvent).mockRejectedValue(new AgendaError("http", "Refusé", 403));
    await expect(state().saveEvent(eventDraftFrom(E), E)).rejects.toMatchObject({ message: "Refusé" });
    expect(state().events).toBe(before);
    expect(state().refresh).not.toHaveBeenCalled();
  });

  test("accès perdu pendant l'écriture : access lost", async () => {
    vi.mocked(google.deleteEvent).mockRejectedValue(new AgendaError("reconnect", "x"));
    await expect(state().deleteEvent(E)).rejects.toBeInstanceOf(AgendaError);
    expect(state().access).toBe("lost");
  });

  test("tâche : création, modification, suppression dans le cache", async () => {
    vi.mocked(google.createTask).mockResolvedValue({ ...task("u"), listId: "m" });
    await state().saveTask({ ...newTaskDraft(null, "m"), title: "U" });
    expect(google.createTask).toHaveBeenCalledWith("m", { title: "U", notes: "", due: null });
    expect(state().tasks.map((t) => t.id)).toEqual(["t", "u"]);
    expect(state().lastListId).toBe("m");

    vi.mocked(google.updateTask).mockResolvedValue({ ...task("t"), title: "T2" });
    await state().saveTask({ ...newTaskDraft(null, "l"), title: "T2" }, task("t"));
    expect(state().tasks.find((t) => t.id === "t")!.title).toBe("T2");

    vi.mocked(google.deleteTask).mockResolvedValue();
    await state().deleteTask(task("t"));
    expect(state().tasks.map((t) => t.id)).toEqual(["u"]);
  });

  test("agenda par défaut : dernier choisi s'il reste modifiable, sinon le principal, sinon le premier modifiable, sinon null", () => {
    useAgenda.setState({ lastCalendarId: "b" });
    expect(state().defaultCalendarId()).toBe("b");
    useAgenda.setState({ lastCalendarId: "gone" });
    expect(state().defaultCalendarId()).toBe("a");
    useAgenda.setState({ calendars: [{ ...CALS[0], writable: false }, CALS[1]] });
    expect(state().defaultCalendarId()).toBe("b");
    useAgenda.setState({ calendars: CALS.map((c) => ({ ...c, writable: false })) });
    expect(state().defaultCalendarId()).toBeNull();
  });

  test("liste par défaut : dernière choisie sinon la première", () => {
    expect(state().defaultListId()).toBe("l");
    useAgenda.setState({ lastListId: "m" });
    expect(state().defaultListId()).toBe("m");
    useAgenda.setState({ taskLists: [] });
    expect(state().defaultListId()).toBeNull();
  });

  test("openCard / closeCard", () => {
    state().openCard({ kind: "event", event: E });
    expect(state().card).toEqual({ kind: "event", event: E });
    state().closeCard();
    expect(state().card).toBeNull();
  });
});

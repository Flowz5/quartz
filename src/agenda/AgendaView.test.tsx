import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { DEFAULT_ACCOUNT_SETTINGS } from "../account/account-settings";
import { useAuth } from "../account/auth-store";
import { useShell } from "../app/shell-store";
import { useAgenda } from "./agenda-store";
import { AgendaView } from "./AgendaView";
import type { AgendaEvent, Task } from "./google";

vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn() }));
vi.mock("../account/auth-store", async () => {
  const { create } = await import("zustand");
  return { useAuth: create(() => ({})), googleAccessToken: vi.fn() };
});

const actions = {
  move: vi.fn(),
  setView: vi.fn(),
  goToday: vi.fn(),
  goTo: vi.fn(),
  refresh: vi.fn(() => Promise.resolve()),
  toggleTask: vi.fn(() => Promise.resolve()),
  clearMessage: vi.fn(),
};
const CALS = [
  { id: "a", name: "Perso", color: "#9a9cff", primary: true, writable: true },
  { id: "b", name: "Cours", color: "#16a765", primary: false, writable: true },
];
const ev = (id: string, day: number, hour: number, calendarId = "a"): AgendaEvent => ({
  id,
  calendarId,
  title: id,
  allDay: false,
  start: new Date(2026, 11, day, hour),
  end: new Date(2026, 11, day, hour + 1),
  recurring: false,
});
const task = (id: string, due: string | null, o: Partial<Task> = {}): Task => ({
  id,
  listId: "l",
  title: id,
  due,
  done: false,
  ...o,
});
const auth = (o: { googleConnected?: boolean; hidden?: string[] } = {}) =>
  useAuth.setState({
    status: "ready",
    user: { uid: "u1" },
    googleConnected: o.googleConnected ?? true,
    settings: { ...DEFAULT_ACCOUNT_SETTINGS, hiddenCalendars: o.hidden ?? [] },
  } as never);
const agenda = (o: Partial<ReturnType<typeof useAgenda.getState>> = {}) =>
  useAgenda.setState({
    view: "month",
    anchor: "2026-12-14",
    access: "ok",
    loading: false,
    offline: false,
    updatedAt: Date.now(),
    calendars: CALS,
    taskLists: [{ id: "l", name: "Tâches" }],
    tasks: [],
    events: { "2026-11": [], "2026-12": [], "2027-01": [] },
    pending: {},
    message: null,
    card: null,
    lastCalendarId: null,
    lastListId: null,
    ...actions,
    ...o,
  });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 14, 12));
  vi.clearAllMocks();
  auth();
  agenda();
  useShell.setState({ section: "agenda", query: "" });
});
afterEach(() => vi.useRealTimers());

test("titre du mois et navigation", async () => {
  const user = userEvent.setup();
  render(<AgendaView />);
  expect(screen.getByRole("heading", { name: "Décembre 2026" })).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Période suivante" }));
  expect(actions.move).toHaveBeenCalledWith(1);
  await user.click(screen.getByRole("button", { name: "Période précédente" }));
  expect(actions.move).toHaveBeenCalledWith(-1);
  await user.click(screen.getByRole("button", { name: "Aujourd'hui" }));
  expect(actions.goToday).toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Semaine" }));
  expect(actions.setView).toHaveBeenCalledWith("week");
  expect(screen.getByRole("button", { name: "Mois" })).toHaveAttribute("aria-pressed", "true");
});

test("raccourcis clavier dans la section, pas dans un champ", () => {
  render(
    <>
      <input aria-label="Palette" />
      <AgendaView />
    </>,
  );
  const section = screen.getByRole("region", { name: "Agenda" });
  fireEvent.keyDown(section, { key: "ArrowRight" });
  expect(actions.move).toHaveBeenCalledWith(1);
  fireEvent.keyDown(section, { key: "ArrowLeft" });
  expect(actions.move).toHaveBeenCalledWith(-1);
  fireEvent.keyDown(section, { key: "s" });
  expect(actions.setView).toHaveBeenCalledWith("week");
  fireEvent.keyDown(section, { key: "m" });
  expect(actions.setView).toHaveBeenCalledWith("month");
  fireEvent.keyDown(section, { key: "t" });
  expect(actions.goToday).toHaveBeenCalledOnce();
  fireEvent.keyDown(section, { key: "t", ctrlKey: true });
  expect(actions.goToday).toHaveBeenCalledOnce();
  fireEvent.keyDown(screen.getByRole("textbox", { name: "Palette" }), { key: "ArrowRight" });
  expect(actions.move).toHaveBeenCalledTimes(2);
});

test("aujourd'hui mis en avant", () => {
  render(<AgendaView />);
  expect(screen.getByRole("gridcell", { name: "lundi 14 décembre 2026" })).toHaveAttribute("aria-current", "date");
  expect(screen.getByRole("gridcell", { name: "mardi 15 décembre 2026" })).not.toHaveAttribute("aria-current");
  expect(screen.getAllByRole("gridcell")).toHaveLength(42);
});

test("événements et tâches du jour, +N au-delà de 3", async () => {
  const user = userEvent.setup();
  agenda({
    events: { "2026-11": [], "2026-12": [ev("E1", 7, 9), ev("E2", 7, 10), ev("E3", 7, 11), ev("E4", 7, 12)], "2027-01": [] },
    tasks: [task("T1", "2026-12-07")],
  });
  render(<AgendaView />);
  const cell = screen.getByRole("gridcell", { name: "lundi 7 décembre 2026" });
  expect(within(cell).getByText("E1")).toBeInTheDocument();
  expect(within(cell).getByText("09:00")).toBeInTheDocument();
  expect(within(cell).queryByText("E4")).toBeNull();
  await user.click(within(cell).getByRole("button", { name: "+2" }));
  expect(actions.goTo).toHaveBeenCalledWith(new Date(2026, 11, 7), "week");
});

test("agenda masqué : ses événements disparaissent", () => {
  agenda({ events: { "2026-11": [], "2026-12": [ev("Maths", 8, 9, "b"), ev("Ciné", 8, 20, "a")], "2027-01": [] } });
  auth({ hidden: ["b"] });
  render(<AgendaView />);
  expect(screen.queryByText("Maths")).toBeNull();
  expect(screen.getByText("Ciné")).toBeInTheDocument();
});

test("colonne Tâches : en retard et sans date", () => {
  agenda({
    tasks: [task("Rendu TP", "2026-12-07"), task("Acheter câble", null), task("Plus tard", "2026-12-20"), task("Fini", "2026-12-01", { done: true })],
  });
  render(<AgendaView />);
  const col = screen.getByRole("complementary", { name: "Tâches" });
  expect(within(col).getByText("En retard")).toBeInTheDocument();
  expect(within(col).getByRole("checkbox", { name: "Rendu TP" })).toBeInTheDocument();
  expect(within(col).getByText("lun. 7 déc.")).toBeInTheDocument();
  expect(within(col).getByText("Sans date")).toBeInTheDocument();
  expect(within(col).getByRole("checkbox", { name: "Acheter câble" })).toBeInTheDocument();
  expect(within(col).queryByRole("checkbox", { name: "Plus tard" })).toBeNull();
  expect(within(col).queryByRole("checkbox", { name: "Fini" })).toBeNull();
});

test("colonne Tâches vide : Rien en retard", () => {
  render(<AgendaView />);
  expect(within(screen.getByRole("complementary", { name: "Tâches" })).getByText("Rien en retard.")).toBeInTheDocument();
});

test("nom de la liste affiché s'il y a plusieurs listes", () => {
  agenda({
    taskLists: [
      { id: "l", name: "Perso" },
      { id: "m", name: "Fac" },
    ],
    tasks: [task("A", null), task("B", null, { listId: "m" })],
  });
  render(<AgendaView />);
  expect(within(screen.getByRole("complementary", { name: "Tâches" })).getByText("Fac")).toBeInTheDocument();
});

test("cocher une tâche appelle toggleTask ; case désactivée pendant l'envoi", async () => {
  const user = userEvent.setup();
  const t = task("Rendu", "2026-12-14");
  agenda({ tasks: [t, task("Autre", null)], pending: { Autre: true } });
  render(<AgendaView />);
  await user.click(screen.getByRole("checkbox", { name: "Rendu" }));
  expect(actions.toggleTask).toHaveBeenCalledWith(t);
  expect(screen.getByRole("checkbox", { name: "Autre" })).toBeDisabled();
});

test("tâche faite : cochée", () => {
  agenda({ tasks: [task("Fait", "2026-12-10", { done: true })] });
  render(<AgendaView />);
  expect(screen.getByRole("checkbox", { name: "Fait" })).toHaveAttribute("aria-checked", "true");
});

test("sans Google : écran de connexion qui ouvre les Paramètres", async () => {
  const user = userEvent.setup();
  auth({ googleConnected: false });
  render(<AgendaView />);
  expect(screen.getByRole("heading", { name: "Agenda Google non connecté" })).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Connecter Google" }));
  expect(useShell.getState()).toMatchObject({ section: "settings", settingsTarget: "comptes" });
});

test("accès perdu : Reconnecter Google", () => {
  auth({ googleConnected: false });
  agenda({ access: "lost" });
  render(<AgendaView />);
  expect(screen.getByRole("heading", { name: "Accès Google perdu" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Reconnecter Google" })).toBeInTheDocument();
  expect(screen.queryByRole("grid")).toBeNull();
});

test("premier chargement : Chargement…", () => {
  agenda({ loading: true, events: {}, calendars: [] });
  render(<AgendaView />);
  expect(screen.getByText("Chargement…")).toBeInTheDocument();
});

test("hors ligne : statut avec l'ancienneté", () => {
  agenda({ offline: true, updatedAt: Date.now() - 2 * 3_600_000 });
  render(<AgendaView />);
  expect(screen.getByRole("status")).toHaveTextContent("Hors ligne · mis à jour il y a 2 h");
});

test("message de coche refusée affiché puis effacé", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 14, 12));
  agenda({ message: "Tâche non enregistrée : hors ligne" });
  render(<AgendaView />);
  expect(screen.getByRole("status")).toHaveTextContent("Tâche non enregistrée : hors ligne");
  act(() => vi.advanceTimersByTime(4000));
  expect(actions.clearMessage).toHaveBeenCalled();
});

test("vue semaine", () => {
  agenda({ view: "week", anchor: "2026-12-09" });
  render(<AgendaView />);
  expect(screen.getByRole("grid", { name: "Semaine" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "7 – 13 déc. 2026" })).toBeInTheDocument();
});

test("clic sur un événement du mois : fiche, puis fermeture", async () => {
  const user = userEvent.setup();
  agenda({ events: { "2026-11": [], "2026-12": [ev("Ciné", 8, 20)], "2027-01": [] } });
  render(<AgendaView />);
  await user.click(screen.getByRole("button", { name: /Ciné/ }));
  expect(screen.getByRole("dialog", { name: "Ciné" })).toHaveTextContent("Perso");
  await user.click(screen.getByRole("button", { name: "Fermer" }));
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("compte en cours de chargement : la copie locale s'affiche, pas l'écran de connexion", () => {
  useAuth.setState({ status: "loading", user: null, googleConnected: false } as never);
  agenda({ uid: "u1" });
  const { unmount } = render(<AgendaView />);
  expect(screen.queryByRole("heading", { name: "Agenda Google non connecté" })).toBeNull();
  expect(screen.getByRole("heading", { name: "Décembre 2026" })).toBeInTheDocument();
  unmount();
  agenda({ uid: null });
  render(<AgendaView />);
  expect(screen.queryByRole("heading", { name: "Agenda Google non connecté" })).toBeNull();
  expect(screen.getByText("Chargement…")).toBeInTheDocument();
});

test("erreur de Google : message affiché", () => {
  agenda({ error: "Google Tasks API has not been used in project 123 before or it is disabled." });
  render(<AgendaView />);
  expect(screen.getByRole("status")).toHaveTextContent("Google : Google Tasks API has not been used");
});

test("clic sur un jour du mois : formulaire en journée entière ce jour-là", async () => {
  const user = userEvent.setup();
  render(<AgendaView />);
  await user.click(screen.getByRole("gridcell", { name: "lundi 7 décembre 2026" }));
  expect(useAgenda.getState().card).toMatchObject({ kind: "event-form", draft: { allDay: true, startDate: "2026-12-07", calendarId: "a" } });
  expect(screen.getByRole("textbox", { name: "Titre" })).toBeInTheDocument();
});

test("clic sur un événement : la fiche, pas un formulaire", async () => {
  const user = userEvent.setup();
  agenda({ events: { "2026-11": [], "2026-12": [ev("Ciné", 8, 20)], "2027-01": [] } });
  render(<AgendaView />);
  await user.click(screen.getByRole("button", { name: /Ciné/ }));
  expect(useAgenda.getState().card).toMatchObject({ kind: "event" });
});

test("aucun agenda modifiable ni liste : le clic ne fait rien", async () => {
  const user = userEvent.setup();
  agenda({ calendars: CALS.map((c) => ({ ...c, writable: false })), taskLists: [] });
  render(<AgendaView />);
  await user.click(screen.getByRole("gridcell", { name: "lundi 7 décembre 2026" }));
  expect(useAgenda.getState().card).toBeNull();
});

test("aucun agenda modifiable mais une liste : formulaire de tâche", async () => {
  const user = userEvent.setup();
  agenda({ calendars: CALS.map((c) => ({ ...c, writable: false })) });
  render(<AgendaView />);
  await user.click(screen.getByRole("gridcell", { name: "lundi 7 décembre 2026" }));
  expect(useAgenda.getState().card).toMatchObject({ kind: "task-form", draft: { due: "2026-12-07", listId: "l" } });
});

test("clic sur le titre d'une tâche : sa fiche ; clic sur le rond : cochée", async () => {
  const user = userEvent.setup();
  const t = task("Rendu", null);
  agenda({ tasks: [t] });
  render(<AgendaView />);
  await user.click(screen.getByRole("checkbox", { name: "Rendu" }));
  expect(actions.toggleTask).toHaveBeenCalledWith(t);
  expect(useAgenda.getState().card).toBeNull();
  await user.click(screen.getByRole("button", { name: "Rendu" }));
  expect(useAgenda.getState().card).toEqual({ kind: "task", task: t });
  expect(screen.getByRole("dialog", { name: "Rendu" })).toBeInTheDocument();
});

test("Nouvelle tâche : formulaire sans date", async () => {
  const user = userEvent.setup();
  render(<AgendaView />);
  await user.click(screen.getByRole("button", { name: "Nouvelle tâche" }));
  expect(useAgenda.getState().card).toEqual({ kind: "task-form", draft: { title: "", due: null, listId: "l", notes: "" } });
  expect(screen.getByRole("textbox", { name: "Titre" })).toBeInTheDocument();
});

test("pas de liste : pas de Nouvelle tâche", () => {
  agenda({ taskLists: [] });
  render(<AgendaView />);
  expect(screen.queryByRole("button", { name: "Nouvelle tâche" })).toBeNull();
});

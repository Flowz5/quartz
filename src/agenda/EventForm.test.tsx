import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { hideOverlay } from "../app/overlay";
import { Shell } from "../app/Shell";
import { useShell } from "../app/shell-store";
import { useAgenda } from "./agenda-store";
import { eventDraftFrom, newEventDraft } from "./drafts";
import { EventForm } from "./EventForm";
import { AgendaError, type AgendaEvent } from "./google";

vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn() }));
vi.mock("../app/overlay", () => ({
  hideOverlay: vi.fn(() => Promise.resolve()),
  quitApp: vi.fn(() => Promise.resolve()),
  onOverlayShown: vi.fn(() => Promise.resolve(() => {})),
  onOpenSection: vi.fn(() => Promise.resolve(() => {})),
}));
vi.mock("../settings/api", () => ({ getMachineSettings: vi.fn(() => new Promise(() => {})) }));

const CALS = [
  { id: "a", name: "Perso", color: "#9a9cff", primary: true, writable: true },
  { id: "b", name: "Fériés", color: "#16a765", primary: false, writable: false },
  { id: "c", name: "Fac", color: "#fad165", primary: false, writable: true },
];
const E: AgendaEvent = {
  id: "x",
  calendarId: "c",
  title: "TP",
  allDay: false,
  start: new Date(2026, 11, 7, 14),
  end: new Date(2026, 11, 7, 16),
  location: "B12",
  recurring: false,
};
const saveEvent = vi.fn();
const closeCard = vi.fn();
const openCard = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  saveEvent.mockResolvedValue(E);
  useAgenda.setState({ calendars: CALS, taskLists: [{ id: "l", name: "Mes tâches" }], saveEvent, closeCard, openCard, lastListId: null });
});

const draft = () => newEventDraft(new Date(2026, 11, 7), "a", 14 * 60);

test("titre focalisé ; seuls les agendas modifiables proposés", () => {
  render(<EventForm draft={draft()} />);
  expect(screen.getByRole("textbox", { name: "Titre" })).toHaveFocus();
  const options = Array.from((screen.getByRole("combobox", { name: "Agenda" }) as HTMLSelectElement).options).map((o) => o.text);
  expect(options).toEqual(["Perso", "Fac"]);
});

test("Enregistrer : saveEvent avec le brouillon, fiche fermée", async () => {
  const user = userEvent.setup();
  render(<EventForm draft={draft()} />);
  await user.type(screen.getByRole("textbox", { name: "Titre" }), "Maths");
  await user.type(screen.getByRole("textbox", { name: "Lieu" }), "B12");
  await user.selectOptions(screen.getByRole("combobox", { name: "Agenda" }), "c");
  await user.click(screen.getByRole("button", { name: "Enregistrer" }));
  expect(saveEvent).toHaveBeenCalledWith(
    expect.objectContaining({ title: "Maths", location: "B12", calendarId: "c", startTime: "14:00", endTime: "15:00" }),
    undefined,
  );
  expect(closeCard).toHaveBeenCalled();
});

test("titre vide : Titre requis, rien n'est envoyé", async () => {
  const user = userEvent.setup();
  render(<EventForm draft={draft()} />);
  await user.click(screen.getByRole("button", { name: "Enregistrer" }));
  expect(screen.getByRole("alert")).toHaveTextContent("Titre requis");
  expect(saveEvent).not.toHaveBeenCalled();
});

test("refus de Google : message affiché, saisie gardée", async () => {
  const user = userEvent.setup();
  saveEvent.mockRejectedValue(new AgendaError("http", "Quota dépassé", 403));
  render(<EventForm draft={draft()} />);
  await user.type(screen.getByRole("textbox", { name: "Titre" }), "Maths");
  await user.click(screen.getByRole("button", { name: "Enregistrer" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Quota dépassé");
  expect(screen.getByRole("textbox", { name: "Titre" })).toHaveValue("Maths");
  expect(closeCard).not.toHaveBeenCalled();
  saveEvent.mockRejectedValue(new AgendaError("network", "x"));
  await user.click(screen.getByRole("button", { name: "Enregistrer" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Hors ligne");
});

test("pendant l'envoi : Enregistrement… et champs désactivés", async () => {
  const user = userEvent.setup();
  saveEvent.mockReturnValue(new Promise(() => {}));
  render(<EventForm draft={{ ...draft(), title: "X" }} />);
  await user.click(screen.getByRole("button", { name: "Enregistrer" }));
  expect(screen.getByRole("button", { name: "Enregistrement…" })).toBeDisabled();
  expect(screen.getByRole("textbox", { name: "Titre" })).toBeDisabled();
});

test("Toute la journée masque les heures", async () => {
  const user = userEvent.setup();
  render(<EventForm draft={draft()} />);
  expect(screen.getByLabelText("Heure de début")).toBeInTheDocument();
  await user.click(screen.getByRole("checkbox", { name: "Toute la journée" }));
  expect(screen.queryByLabelText("Heure de début")).toBeNull();
  expect(screen.getByLabelText("Date de fin")).toBeInTheDocument();
});

test("Ctrl+Entrée enregistre ; Échap ferme sans masquer Quartz", async () => {
  const user = userEvent.setup();
  useShell.setState({ section: "projects", query: "" });
  render(
    <>
      <Shell />
      <EventForm draft={{ ...draft(), title: "X" }} />
    </>,
  );
  act(() => screen.getByRole("textbox", { name: "Titre" }).focus());
  await user.keyboard("{Control>}{Enter}{/Control}");
  expect(saveEvent).toHaveBeenCalled();
  await user.keyboard("{Escape}");
  expect(closeCard).toHaveBeenCalled();
  expect(hideOverlay).not.toHaveBeenCalled();
});

test("Modifier : formulaire rempli, agenda affiché sans choix, pas de bascule Tâche", async () => {
  const user = userEvent.setup();
  render(<EventForm draft={eventDraftFrom(E)} existing={E} />);
  expect(screen.getByRole("textbox", { name: "Titre" })).toHaveValue("TP");
  expect(screen.queryByRole("combobox", { name: "Agenda" })).toBeNull();
  expect(screen.getByText("Fac")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Tâche" })).toBeNull();
  await user.click(screen.getByRole("button", { name: "Enregistrer" }));
  expect(saveEvent).toHaveBeenCalledWith(expect.objectContaining({ title: "TP" }), E);
});

test("bascule Tâche à la création : formulaire de tâche avec le titre et l'échéance du jour", async () => {
  const user = userEvent.setup();
  render(<EventForm draft={{ ...draft(), title: "Rendu" }} />);
  await user.click(screen.getByRole("button", { name: "Tâche" }));
  expect(openCard).toHaveBeenCalledWith({ kind: "task-form", draft: { title: "Rendu", due: "2026-12-07", listId: "l", notes: "" } });
});

test("taper t, m, s ou une flèche dans le titre n'agit pas sur l'agenda", async () => {
  const { AgendaView } = await import("./AgendaView");
  const { useAuth } = await import("../account/auth-store");
  useAuth.setState({ status: "ready", user: { uid: "u", email: null, displayName: null, providers: [] }, googleConnected: true });
  const move = vi.fn();
  const setView = vi.fn();
  const goToday = vi.fn();
  useAgenda.setState({ access: "ok", move, setView, goToday, card: { kind: "event-form", draft: draft() }, events: { "2026-12": [] } });
  render(<AgendaView />);
  const title = screen.getByRole("textbox", { name: "Titre" });
  for (const key of ["t", "m", "s", "ArrowRight"]) fireEvent.keyDown(title, { key });
  expect([move, setView, goToday].every((f) => f.mock.calls.length === 0)).toBe(true);
});

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { DEFAULT_ACCOUNT_SETTINGS, updateAccountSettings } from "../account/account-settings";
import { useAuth } from "../account/auth-store";
import { hideOverlay } from "../app/overlay";
import { Shell } from "../app/Shell";
import { useShell } from "../app/shell-store";
import { useAgenda } from "./agenda-store";
import { AgendaView } from "./AgendaView";
import { CalendarPicker } from "./CalendarPicker";

vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn() }));
vi.mock("../account/account-settings", async (orig) => ({
  ...(await orig<typeof import("../account/account-settings")>()),
  updateAccountSettings: vi.fn(() => Promise.resolve()),
}));
vi.mock("../app/overlay", () => ({
  hideOverlay: vi.fn(() => Promise.resolve()),
  quitApp: vi.fn(() => Promise.resolve()),
  onOverlayShown: vi.fn(() => Promise.resolve(() => {})),
  onOpenSection: vi.fn(() => Promise.resolve(() => {})),
}));
vi.mock("../settings/api", () => ({ getMachineSettings: vi.fn(() => new Promise(() => {})) }));

const settings = (o: Partial<typeof DEFAULT_ACCOUNT_SETTINGS> = {}) =>
  useAuth.setState({
    status: "ready",
    user: { uid: "u1", email: null, displayName: null, providers: ["google.com"] },
    googleConnected: true,
    settings: { ...DEFAULT_ACCOUNT_SETTINGS, ...o },
  });

beforeEach(() => {
  vi.clearAllMocks();
  settings();
  useAgenda.setState({
    calendars: [
      { id: "a", name: "Perso", color: "#9a9cff", primary: true, writable: true },
      { id: "b", name: "Cours", color: "#16a765", primary: false, writable: true },
    ],
    taskLists: [{ id: "l", name: "Mes tâches" }],
    events: { "2026-11": [], "2026-12": [], "2027-01": [] },
    access: "ok",
    refresh: vi.fn(() => Promise.resolve()),
  });
});

test("décocher un agenda l'ajoute aux masqués", async () => {
  const user = userEvent.setup();
  settings({ hiddenCalendars: ["x"] });
  render(<CalendarPicker />);
  expect(screen.getByRole("checkbox", { name: "Perso" })).toHaveAttribute("aria-checked", "true");
  await user.click(screen.getByRole("checkbox", { name: "Perso" }));
  expect(updateAccountSettings).toHaveBeenCalledWith("u1", { hiddenCalendars: ["x", "a"] });
});

test("cocher un agenda masqué le retire", async () => {
  const user = userEvent.setup();
  settings({ hiddenCalendars: ["b"] });
  render(<CalendarPicker />);
  expect(screen.getByRole("checkbox", { name: "Cours" })).toHaveAttribute("aria-checked", "false");
  await user.click(screen.getByRole("checkbox", { name: "Cours" }));
  expect(updateAccountSettings).toHaveBeenCalledWith("u1", { hiddenCalendars: [] });
});

test("idem pour les listes de tâches", async () => {
  const user = userEvent.setup();
  render(<CalendarPicker />);
  await user.click(screen.getByRole("checkbox", { name: "Mes tâches" }));
  expect(updateAccountSettings).toHaveBeenCalledWith("u1", { hiddenTaskLists: ["l"] });
});

test("jamais chargé : invitation à ouvrir l'agenda", () => {
  useAgenda.setState({ calendars: [], taskLists: [] });
  render(<CalendarPicker />);
  expect(screen.getByText("Ouvrez l'agenda pour charger vos agendas.")).toBeInTheDocument();
});

test("menu Agendas : s'ouvre, Échap le ferme sans masquer Quartz", async () => {
  const user = userEvent.setup();
  useShell.setState({ section: "projects", query: "" });
  render(
    <>
      <Shell />
      <AgendaView />
    </>,
  );
  await user.click(screen.getByRole("button", { name: "Agendas" }));
  expect(screen.getByRole("checkbox", { name: "Perso" })).toBeInTheDocument();
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("checkbox", { name: "Perso" })).toBeNull();
  expect(hideOverlay).not.toHaveBeenCalled();
});

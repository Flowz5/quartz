import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { hideOverlay } from "../app/overlay";
import { Shell } from "../app/Shell";
import { useShell } from "../app/shell-store";
import * as api from "./api";
import { useMachineSettings } from "./machine-store";
import { SettingsView } from "./SettingsView";
import { useUpdate } from "../update/update-store";

vi.mock("../app/overlay", () => ({
  hideOverlay: vi.fn(() => Promise.resolve()),
  quitApp: vi.fn(() => Promise.resolve()),
  onOverlayShown: vi.fn(() => Promise.resolve(() => {})),
  onOpenSection: vi.fn(() => Promise.resolve(() => {})),
}));

vi.mock("./api", () => ({
  getMachineSettings: vi.fn(),
  getSessionInfo: vi.fn(),
  setShortcut: vi.fn(),
  setAutostart: vi.fn(),
  setHideOnBlur: vi.fn(),
  setPaths: vi.fn(),
  pickFolder: vi.fn(),
}));

const UPDATE = useUpdate.getState();
const check = vi.fn(async (_manual: boolean) => {});

const SETTINGS: api.MachineSettings = {
  shortcut: null, autostart: true, hideOnBlur: true, vaultPath: "/home/moi/vault", projectsDir: null, projectPaths: {},
};
const X11: api.SessionInfo = { wayland: false, compositor: "other", defaultShortcut: "Ctrl+Super+Space" };

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  useShell.setState({ section: "settings", query: "" });
  useMachineSettings.setState({ settings: null });
  vi.mocked(api.getMachineSettings).mockResolvedValue(SETTINGS);
  vi.mocked(api.getSessionInfo).mockResolvedValue(X11);
  useUpdate.setState({ ...UPDATE, check, current: "0.1.0", kind: "appimage" }, true);
});

test("affiche les réglages chargés", async () => {
  render(<SettingsView />);
  expect(await screen.findByRole("switch", { name: "Démarrer avec la session" })).toHaveAttribute("aria-checked", "true");
  expect(screen.getByRole("switch", { name: "Masquer quand Quartz perd le focus" })).toHaveAttribute("aria-checked", "true");
  expect(screen.getByText("Ctrl + Super + Space")).toBeInTheDocument();
  expect(screen.getByText("/home/moi/vault")).toBeInTheDocument();
  expect(screen.getByText("Non défini")).toBeInTheDocument();
});

test("basculer le masquage appelle setHideOnBlur(false)", async () => {
  vi.mocked(api.setHideOnBlur).mockResolvedValue({ ...SETTINGS, hideOnBlur: false });
  const user = userEvent.setup();
  render(<SettingsView />);
  const sw = await screen.findByRole("switch", { name: "Masquer quand Quartz perd le focus" });
  await user.click(sw);
  expect(api.setHideOnBlur).toHaveBeenCalledWith(false);
  expect(sw).toHaveAttribute("aria-checked", "false");
});

test("capture : Ctrl+Alt+K enregistre Ctrl+Alt+KeyK", async () => {
  vi.mocked(api.setShortcut).mockResolvedValue({ ...SETTINGS, shortcut: "Ctrl+Alt+KeyK" });
  const user = userEvent.setup();
  render(<SettingsView />);
  await user.click(await screen.findByRole("button", { name: "Modifier" }));
  await user.keyboard("{Control>}{Alt>}k{/Alt}{/Control}");
  expect(api.setShortcut).toHaveBeenCalledWith("Ctrl+Alt+KeyK");
  expect(await screen.findByText("Ctrl + Alt + K")).toBeInTheDocument();
});

test("capture : Échap annule sans masquer l'overlay", async () => {
  const user = userEvent.setup();
  render(<Shell />);
  await user.click(await screen.findByRole("button", { name: "Modifier" }));
  await user.keyboard("{Escape}");
  expect(hideOverlay).not.toHaveBeenCalled();
  expect(api.setShortcut).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Modifier" })).toBeInTheDocument();
});

test("erreur de setShortcut affichée, ancien raccourci conservé", async () => {
  vi.mocked(api.setShortcut).mockRejectedValue("Raccourci indisponible : déjà utilisé");
  const user = userEvent.setup();
  render(<SettingsView />);
  await user.click(await screen.findByRole("button", { name: "Modifier" }));
  await user.keyboard("{Control>}{Alt>}k{/Alt}{/Control}");
  expect(await screen.findByRole("alert")).toHaveTextContent("Raccourci indisponible : déjà utilisé");
  expect(screen.getByText("Ctrl + Super + Space")).toBeInTheDocument();
});

test("sous Wayland : aide affichée à la place du champ", async () => {
  vi.mocked(api.getSessionInfo).mockResolvedValue({ ...X11, wayland: true, compositor: "hyprland" });
  render(<SettingsView />);
  expect((await screen.findAllByText(/quartz --toggle/)).length).toBeGreaterThan(0);
  expect(screen.queryByRole("button", { name: "Modifier" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Copier" })).toBeInTheDocument();
});

test("capture : annulée quand la fenêtre perd le focus", async () => {
  const user = userEvent.setup();
  render(<SettingsView />);
  await user.click(await screen.findByRole("button", { name: "Modifier" }));
  fireEvent.blur(window);
  expect(await screen.findByRole("button", { name: "Modifier" })).toBeInTheDocument();
  await user.keyboard("{Control>}k{/Control}");
  expect(api.setShortcut).not.toHaveBeenCalled();
});

test("une cible fait défiler jusqu'au groupe puis s'efface", async () => {
  const scroll = vi.fn();
  Element.prototype.scrollIntoView = scroll;
  useShell.setState({ settingsTarget: "chemins" });
  render(<SettingsView />);
  await waitFor(() => expect(scroll).toHaveBeenCalled());
  expect(scroll.mock.contexts[0]).toHaveAttribute("id", "settings-chemins");
  expect(useShell.getState().settingsTarget).toBeNull();
});

test("les réglages chargés et modifiés sont partagés avec la palette", async () => {
  vi.mocked(api.setHideOnBlur).mockResolvedValue({ ...SETTINGS, hideOnBlur: false });
  const user = userEvent.setup();
  render(<SettingsView />);
  await user.click(await screen.findByRole("switch", { name: "Masquer quand Quartz perd le focus" }));
  expect(useMachineSettings.getState().settings).toEqual({ ...SETTINGS, hideOnBlur: false });
});

test("pendant une recherche, le défilement attend que l'onglet soit de nouveau visible", async () => {
  const scroll = vi.fn();
  Element.prototype.scrollIntoView = scroll;
  useShell.setState({ query: "comptes" });
  render(<SettingsView />);
  await screen.findByRole("switch", { name: "Démarrer avec la session" });
  act(() => useShell.setState({ settingsTarget: "comptes" }));
  expect(scroll).not.toHaveBeenCalled();
  expect(useShell.getState().settingsTarget).toBe("comptes");
  act(() => useShell.setState({ query: "" }));
  await waitFor(() => expect(scroll).toHaveBeenCalled());
  expect(scroll.mock.contexts[0]).toHaveAttribute("id", "settings-comptes");
});

test("version et recherche de mise à jour", async () => {
  render(<SettingsView />);
  expect(await screen.findByText("Version 0.1.0")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Rechercher une mise à jour" }));
  expect(check).toHaveBeenCalledWith(true);
  act(() => useUpdate.setState({ manual: "uptodate" }));
  expect(screen.getByText("Quartz est à jour")).toBeInTheDocument();
  act(() => useUpdate.setState({ manual: "failed" }));
  expect(screen.getByText("Vérification impossible")).toBeInTheDocument();
  act(() => useUpdate.setState({ manual: null, available: "0.2.0" }));
  expect(screen.getByText("Quartz 0.2.0 est disponible")).toBeInTheDocument();
});

test("binaire de développement : pas de recherche", async () => {
  useUpdate.setState({ kind: "dev" });
  render(<SettingsView />);
  expect(await screen.findByText("Version 0.1.0 (développement)")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Rechercher une mise à jour" })).toBeNull();
});

import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, expect, test, vi } from "vitest";
import { calcProvider } from "../palette/calc/provider";
import { useAuth } from "../account/auth-store";
import { usePaletteHistory } from "../palette/history";
import { usePalette } from "../palette/palette-store";
import { hideOverlay } from "./overlay";
import { Shell } from "./Shell";
import { useShell } from "./shell-store";

const mocks = vi.hoisted(() => ({
  shownCallback: () => {},
  openSectionCallback: (_id: string) => {},
}));

vi.mock("./overlay", () => ({
  hideOverlay: vi.fn(() => Promise.resolve()),
  quitApp: vi.fn(() => Promise.resolve()),
  onOverlayShown: vi.fn((cb: () => void) => {
    mocks.shownCallback = cb;
    return Promise.resolve(() => {});
  }),
  onOpenSection: vi.fn((cb: (id: string) => void) => {
    mocks.openSectionCallback = cb;
    return Promise.resolve(() => {});
  }),
}));

vi.mock("../browser/api", () => ({
  supported: vi.fn(() => Promise.resolve(true)),
  show: vi.fn(() => Promise.resolve()),
  hide: vi.fn(() => Promise.resolve()),
  navigate: vi.fn(() => Promise.resolve()),
  reload: vi.fn(() => Promise.resolve()),
  focusPage: vi.fn(() => Promise.resolve()),
  onBrowserEvent: vi.fn(() => Promise.resolve(() => {})),
}));

vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    disconnect() {}
  },
);

vi.mock("../settings/api", () => ({
  getMachineSettings: vi.fn(() => new Promise(() => {})),
  getSessionInfo: vi.fn(() => new Promise(() => {})),
}));

// mathjs se charge à la première saisie d'un calcul : on le charge une fois avant les tests, sinon
// l'attente dépasse les délais quand toute la suite tourne en parallèle.
beforeAll(async () => {
  await calcProvider.search!("1+1", { auth: { status: "ready", user: null, googleConnected: false }, machine: null, notes: { status: "ready", paths: [] }, projects: [], bookmarks: [] }, false);
}, 20_000);

beforeEach(() => {
  localStorage.clear();
  useShell.setState({ section: "home", query: "", settingsTarget: null });
  useAuth.setState({ status: "ready", user: null, googleConnected: false });
  usePaletteHistory.setState({ entries: {} });
  usePalette.setState({ selectedId: null, secondary: null, flash: null });
  vi.clearAllMocks();
});

test("la palette a le focus dès le montage (événement overlay-shown émis avant le chargement)", () => {
  render(<Shell />);
  expect(screen.getByRole("searchbox")).toHaveFocus();
});

test("Échap vide d'abord la saisie, puis masque", async () => {
  const user = userEvent.setup();
  render(<Shell />);
  const input = screen.getByRole("searchbox");
  await user.type(input, "echo");
  await user.keyboard("{Escape}");
  expect(input).toHaveValue("");
  expect(hideOverlay).not.toHaveBeenCalled();
  await user.keyboard("{Escape}");
  expect(hideOverlay).toHaveBeenCalledOnce();
});

test("cliquer sur une icône change de section", async () => {
  const user = userEvent.setup();
  render(<Shell />);
  await user.click(screen.getByRole("button", { name: "Navigateur" }));
  expect(screen.getByRole("textbox", { name: "Adresse" })).toBeInTheDocument();
});

test("Ctrl+K remet le focus dans la palette", async () => {
  const user = userEvent.setup();
  render(<Shell />);
  await user.click(screen.getByRole("button", { name: "Notes" }));
  await user.keyboard("{Control>}k{/Control}");
  expect(screen.getByRole("searchbox")).toHaveFocus();
});

test("overlay-shown donne le focus à la palette", async () => {
  const user = userEvent.setup();
  render(<Shell />);
  await user.click(screen.getByRole("button", { name: "Notes" }));
  await act(async () => mocks.shownCallback());
  expect(screen.getByRole("searchbox")).toHaveFocus();
});

test("open-section change de section", async () => {
  render(<Shell />);
  await act(async () => mocks.openSectionCallback("settings"));
  expect(screen.getByRole("heading", { name: "Paramètres" })).toBeInTheDocument();
});

test("taper affiche les résultats à la place de la section, vider la saisie la rend", async () => {
  const user = userEvent.setup();
  useShell.setState({ section: "browser" });
  render(<Shell />);
  await user.type(screen.getByRole("searchbox"), "navig");
  expect(screen.queryByRole("textbox", { name: "Adresse" })).toBeNull();
  expect(screen.getByRole("option", { name: /Navigateur/ })).toHaveAttribute("aria-selected", "true");
  await user.keyboard("{Escape}");
  expect(screen.getByRole("textbox", { name: "Adresse" })).toBeVisible();
  expect(screen.queryByRole("listbox")).toBeNull();
});

test("une saisie faite d'espaces garde la section", async () => {
  const user = userEvent.setup();
  useShell.setState({ section: "browser" });
  render(<Shell />);
  await user.type(screen.getByRole("searchbox"), "   ");
  expect(screen.getByRole("textbox", { name: "Adresse" })).toBeVisible();
});

test("Accueil, saisie vide : Récents puis Sections", () => {
  usePaletteHistory.setState({ entries: { "section:agenda": { count: 1, last: Date.now() } } });
  render(<Shell />);
  const groups = screen.getAllByRole("group").map((g) => g.getAttribute("aria-label"));
  expect(groups).toEqual(["Récents", "Sections"]);
});

test("Accueil sans historique : seulement les sections, la première sélectionnée", () => {
  render(<Shell />);
  expect(screen.getAllByRole("group").map((g) => g.getAttribute("aria-label"))).toEqual(["Sections"]);
  expect(screen.getAllByRole("option")[0]).toHaveAttribute("aria-selected", "true");
});

test("Entrée ouvre la section, vide la saisie et enregistre l'usage", async () => {
  const user = userEvent.setup();
  render(<Shell />);
  await user.type(screen.getByRole("searchbox"), "agen{Enter}");
  expect(useShell.getState()).toMatchObject({ section: "agenda", query: "" });
  expect(usePaletteHistory.getState().entries["section:agenda"].count).toBe(1);
});

test("un clic lance l'action principale", async () => {
  const user = userEvent.setup();
  render(<Shell />);
  await user.type(screen.getByRole("searchbox"), "notes");
  await user.click(screen.getByRole("option", { name: /Notes/ }));
  expect(useShell.getState().section).toBe("notes");
});

test("↑ et ↓ bouclent", async () => {
  const user = userEvent.setup();
  render(<Shell />);
  await user.type(screen.getByRole("searchbox"), "a");
  const options = () => screen.getAllByRole("option");
  expect(options().length).toBeGreaterThan(1);
  await user.keyboard("{ArrowUp}");
  expect(options()[options().length - 1]).toHaveAttribute("aria-selected", "true");
  await user.keyboard("{ArrowDown}");
  expect(options()[0]).toHaveAttribute("aria-selected", "true");
  await user.keyboard("{ArrowDown}");
  expect(options()[1]).toHaveAttribute("aria-selected", "true");
});

test("Échap en trois temps : actions secondaires, saisie, masquage", async () => {
  const user = userEvent.setup();
  render(<Shell />);
  await user.type(screen.getByRole("searchbox"), "=12*3");
  await screen.findByRole("option", { name: /= 36/ });
  await user.keyboard("{Tab}");
  expect(screen.getByText("Copier avec un point")).toBeVisible();
  await user.keyboard("{Escape}");
  expect(screen.queryByText("Copier avec un point")).toBeNull();
  expect(screen.getByRole("searchbox")).toHaveValue("=12*3");
  await user.keyboard("{Escape}");
  expect(screen.getByRole("searchbox")).toHaveValue("");
  await user.keyboard("{Escape}");
  expect(hideOverlay).toHaveBeenCalledOnce();
});

test("Entrée sur un calcul copie, garde la saisie et affiche Copié", async () => {
  const user = userEvent.setup();
  const writeText = vi.spyOn(navigator.clipboard, "writeText");
  render(<Shell />);
  await user.type(screen.getByRole("searchbox"), "12*4,5+3");
  await screen.findByRole("option", { name: /= 57/ });
  await user.keyboard("{Enter}");
  expect(writeText).toHaveBeenCalledWith("57");
  expect(await screen.findByRole("status")).toHaveTextContent("Copié");
  expect(screen.getByRole("searchbox")).toHaveValue("12*4,5+3");
});

test("Tab puis Entrée lance l'action secondaire", async () => {
  const user = userEvent.setup();
  const writeText = vi.spyOn(navigator.clipboard, "writeText");
  render(<Shell />);
  await user.type(screen.getByRole("searchbox"), "1000/3");
  await screen.findByRole("option", { name: /= 333/ });
  await user.keyboard("{Tab}{Enter}");
  expect(writeText).toHaveBeenCalledWith("333.333333333");
});

test("Entrée sur un texte sans résultat local : recherche sur le web", async () => {
  const user = userEvent.setup();
  render(<Shell />);
  await user.type(screen.getByRole("searchbox"), "zzzzqq");
  expect(screen.getByText("Rechercher sur le web : zzzzqq")).toBeVisible();
  await user.keyboard("{Enter}");
  expect(useShell.getState().section).toBe("browser");
});

test("la confirmation reste visible après avoir vidé la saisie", async () => {
  const { usePalette } = await import("../palette/palette-store");
  useShell.setState({ section: "projects" });
  render(<Shell />);
  act(() => usePalette.getState().showFlash("Ajouté à Inbox"));
  expect(screen.getByRole("status")).toHaveTextContent("Ajouté à Inbox");
});

test("focus de palette demandé (raccourci relayé par le navigateur)", async () => {
  const user = userEvent.setup();
  render(<Shell />);
  await user.click(screen.getByRole("button", { name: "Notes" }));
  act(() => useShell.getState().focusPalette());
  expect(screen.getByRole("searchbox")).toHaveFocus();
});

test("Navigateur affiché : l'indication brève n'est pas dessinée par-dessus la page", async () => {
  useShell.setState({ section: "browser" });
  render(<Shell />);
  act(() => usePalette.setState({ flash: "Copié" }));
  expect(screen.queryByRole("status", { name: "Indication" })).toBeNull();
});

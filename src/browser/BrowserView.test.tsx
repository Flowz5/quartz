import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { usePalette } from "../palette/palette-store";
import * as api from "./api";
import { BrowserView } from "./BrowserView";
import { useBookmarks } from "./bookmarks-store";
import { useBrowser } from "./browser-store";

vi.mock("./api", () => ({
  supported: vi.fn(() => Promise.resolve(true)),
  show: vi.fn(() => Promise.resolve()),
  hide: vi.fn(() => Promise.resolve()),
  navigate: vi.fn(() => Promise.resolve()),
  reload: vi.fn(() => Promise.resolve()),
  focusPage: vi.fn(() => Promise.resolve()),
  onBrowserEvent: vi.fn(() => Promise.resolve(() => {})),
}));
vi.mock("./bookmarks-firestore", () => ({}));
vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn(() => Promise.resolve()) }));

let resize: (w: number, h: number) => void = () => {};
class FakeResizeObserver {
  constructor(private cb: () => void) {}
  observe(el: HTMLElement) {
    resize = (w, h) => {
      el.getBoundingClientRect = () => ({ left: 10, top: 20, width: w, height: h }) as DOMRect;
      this.cb();
    };
  }
  disconnect() {}
}

const INITIAL = useBrowser.getState();
const open = vi.fn(async (_input: string) => {});
const reload = vi.fn(async () => {});

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  useBrowser.setState({ ...INITIAL, supported: true, open, reload }, true);
  usePalette.setState({ flash: null });
  useBookmarks.setState({ uid: "u1", loaded: true, bookmarks: [], add, rename, remove });
});

const add = vi.fn((_url: string, _title: string): string | null => "b1");
const rename = vi.fn((_id: string, _title: string) => {});
const remove = vi.fn((_id: string) => {});
const PAGE = { url: "https://a/", title: "Page A", canBack: true, canForward: false };

test("Accueil : page masquée, accueil affiché ; précédent actif, étoile cachée", async () => {
  localStorage.setItem("quartz.browser.last", "https://a/");
  useBrowser.setState({ created: true, page: PAGE });
  render(<BrowserView />);
  act(() => resize(800, 500));
  await userEvent.click(screen.getByRole("button", { name: "Accueil" }));
  expect(api.hide).toHaveBeenCalled();
  expect(screen.getByRole("textbox", { name: "Rechercher ou saisir une adresse" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Précédent" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Suivant" })).toBeDisabled();
  expect(screen.queryByRole("button", { name: "Ajouter aux favoris" })).toBeNull();
  expect(screen.getByRole("textbox", { name: "Adresse" })).toHaveValue("");
});

test("étoile sans compte : message de connexion", async () => {
  useBookmarks.setState({ uid: null });
  useBrowser.setState({ created: true, page: PAGE });
  render(<BrowserView />);
  await userEvent.click(screen.getByRole("button", { name: "Ajouter aux favoris" }));
  expect(add).not.toHaveBeenCalled();
  expect(usePalette.getState().flash).toBe("Connectez-vous pour enregistrer des favoris");
});

test("étoile : ajout puis titre modifiable dans la barre", async () => {
  useBrowser.setState({ created: true, page: PAGE });
  render(<BrowserView />);
  await userEvent.click(screen.getByRole("button", { name: "Ajouter aux favoris" }));
  expect(add).toHaveBeenCalledWith("https://a/", "Page A");
  const field = screen.getByRole("textbox", { name: "Titre" });
  expect(field).toHaveValue("Page A");
  await userEvent.clear(field);
  await userEvent.type(field, "Mon titre{Enter}");
  expect(rename).toHaveBeenCalledWith("b1", "Mon titre");
  expect(screen.getByRole("textbox", { name: "Adresse" })).toBeInTheDocument();
});

test("titre vidé puis Entrée : l'ancien titre est gardé", async () => {
  useBrowser.setState({ created: true, page: PAGE });
  render(<BrowserView />);
  await userEvent.click(screen.getByRole("button", { name: "Ajouter aux favoris" }));
  await userEvent.clear(screen.getByRole("textbox", { name: "Titre" }));
  await userEvent.keyboard("{Enter}");
  expect(rename).not.toHaveBeenCalled();
});

test("page déjà favorite : étoile pleine, clic → retrait et indication", async () => {
  useBookmarks.setState({ bookmarks: [{ id: "b9", title: "A", url: "https://a", createdAt: 1 }] });
  useBrowser.setState({ created: true, page: PAGE });
  render(<BrowserView />);
  await userEvent.click(screen.getByRole("button", { name: "Retirer des favoris" }));
  expect(remove).toHaveBeenCalledWith("b9");
  expect(usePalette.getState().flash).toBe("Retiré des favoris");
});

test("sans page intégrée : pas d'étoile", () => {
  useBrowser.setState({ supported: false, created: true, page: PAGE });
  render(<BrowserView />);
  expect(screen.queryByRole("button", { name: "Ajouter aux favoris" })).toBeNull();
});

test("Entrée dans l'adresse ouvre la saisie", async () => {
  render(<BrowserView />);
  await userEvent.type(screen.getByRole("textbox", { name: "Adresse" }), "doc.rust-lang.org{Enter}");
  expect(open).toHaveBeenCalledWith("doc.rust-lang.org");
});

test("aucun état reçu : précédent et suivant désactivés", () => {
  render(<BrowserView />);
  expect(screen.getByRole("button", { name: "Précédent" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Suivant" })).toBeDisabled();
});

test("état de la page : adresse affichée, boutons selon l'historique de la page", () => {
  useBrowser.setState({ created: true, page: { url: "https://a/", title: "A", canBack: true, canForward: false } });
  render(<BrowserView />);
  expect(screen.getByRole("textbox", { name: "Adresse" })).toHaveValue("https://a/");
  expect(screen.getByRole("button", { name: "Précédent" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Suivant" })).toBeDisabled();
});

test("saisie en cours : un changement d'adresse de la page ne l'écrase pas", async () => {
  useBrowser.setState({ created: true, page: { url: "https://a/", title: null, canBack: false, canForward: false } });
  render(<BrowserView />);
  const field = screen.getByRole("textbox", { name: "Adresse" });
  await userEvent.clear(field);
  await userEvent.type(field, "abc");
  act(() => useBrowser.setState({ page: { url: "https://b/", title: null, canBack: true, canForward: false } }));
  expect(field).toHaveValue("abc");
});

test("plantage : message et Recharger", async () => {
  useBrowser.setState({ crashed: true });
  render(<BrowserView />);
  expect(screen.getByText("La page a planté.")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Recharger la page" }));
  expect(reload).toHaveBeenCalled();
});

test("média coupé : ligne d'explication", () => {
  useBrowser.setState({ mediaOff: true });
  render(<BrowserView />);
  expect(screen.getByText(/Média désactivé après un plantage/)).toBeInTheDocument();
});

test("indication brève dans la bande d'état", () => {
  usePalette.setState({ flash: "Téléchargé : a.pdf" });
  render(<BrowserView />);
  expect(screen.getByText("Téléchargé : a.pdf")).toBeInTheDocument();
});

test("zone mesurée : affichée, masquée à taille nulle et au démontage", () => {
  localStorage.setItem("quartz.browser.last", "https://a/");
  const { unmount } = render(<BrowserView />);
  act(() => resize(800, 500));
  expect(api.show).toHaveBeenLastCalledWith("https://a/", { x: 10, y: 20, w: 800, h: 500 });
  act(() => resize(800, 500));
  expect(api.show).toHaveBeenLastCalledWith(null, { x: 10, y: 20, w: 800, h: 500 });
  act(() => resize(0, 0));
  expect(api.hide).toHaveBeenCalledTimes(1);
  unmount();
  expect(api.hide).toHaveBeenCalledTimes(2);
});

test("sans page intégrée : jamais affichée", () => {
  useBrowser.setState({ supported: false });
  localStorage.setItem("quartz.browser.last", "https://a/");
  render(<BrowserView />);
  act(() => resize(800, 500));
  expect(api.show).not.toHaveBeenCalled();
});

test("adresse en attente : la page est créée avec elle", () => {
  render(<BrowserView />);
  act(() => resize(800, 500));
  expect(api.show).not.toHaveBeenCalled();
  act(() => useBrowser.setState({ pending: "https://x.fr" }));
  expect(api.show).toHaveBeenCalledWith("https://x.fr", { x: 10, y: 20, w: 800, h: 500 });
  expect(useBrowser.getState()).toMatchObject({ created: true, pending: null });
});

test("disponibilité connue après le montage : la dernière page s'ouvre quand même", () => {
  useBrowser.setState({ supported: null });
  localStorage.setItem("quartz.browser.last", "https://a/");
  render(<BrowserView />);
  act(() => resize(800, 500));
  expect(api.show).not.toHaveBeenCalled();
  act(() => useBrowser.setState({ supported: true }));
  expect(api.show).toHaveBeenCalledWith("https://a/", { x: 10, y: 20, w: 800, h: 500 });
});

test("quitter l'accueil par Précédent : la page est remise en place", async () => {
  localStorage.setItem("quartz.browser.last", "https://a/");
  useBrowser.setState({ created: true, page: PAGE });
  render(<BrowserView />);
  act(() => resize(800, 500));
  await userEvent.click(screen.getByRole("button", { name: "Accueil" }));
  expect(api.hide).toHaveBeenCalled();
  vi.mocked(api.show).mockClear();
  await userEvent.click(screen.getByRole("button", { name: "Précédent" }));
  expect(api.show).toHaveBeenLastCalledWith(null, { x: 10, y: 20, w: 800, h: 500 });
});

test("quitter l'accueil par une ouverture : la page est remise en place", async () => {
  localStorage.setItem("quartz.browser.last", "https://a/");
  useBrowser.setState({ ...INITIAL, supported: true, created: true, page: PAGE }, true);
  render(<BrowserView />);
  act(() => resize(800, 500));
  await userEvent.click(screen.getByRole("button", { name: "Accueil" }));
  vi.mocked(api.show).mockClear();
  await userEvent.type(screen.getByRole("textbox", { name: "Rechercher ou saisir une adresse" }), "x.fr{Enter}");
  expect(api.show).toHaveBeenCalledWith(null, { x: 10, y: 20, w: 800, h: 500 });
});

test("favoris pas encore chargés : étoile désactivée", () => {
  useBookmarks.setState({ loaded: false });
  useBrowser.setState({ created: true, page: PAGE });
  render(<BrowserView />);
  expect(screen.getByRole("button", { name: "Ajouter aux favoris" })).toBeDisabled();
});

test("titre de page fait d'espaces : le favori prend le nom du site", async () => {
  useBrowser.setState({ created: true, page: { ...PAGE, title: "   " } });
  render(<BrowserView />);
  await userEvent.click(screen.getByRole("button", { name: "Ajouter aux favoris" }));
  expect(add).toHaveBeenCalledWith("https://a/", "a");
});

test("double clic sur l'étoile : le favori tout juste ajouté n'est pas retiré", async () => {
  useBrowser.setState({ created: true, page: PAGE });
  add.mockImplementationOnce((url: string, title: string) => {
    useBookmarks.setState({ bookmarks: [{ id: "b1", title, url, createdAt: 0 }] });
    return "b1";
  });
  render(<BrowserView />);
  const star = screen.getByRole("button", { name: "Ajouter aux favoris" });
  await userEvent.click(star);
  // Le champ « Titre » perd le focus avant le second clic, comme dans une vraie fenêtre.
  act(() => screen.getByRole("textbox", { name: "Titre" }).blur());
  await userEvent.click(screen.getByRole("button", { name: "Retirer des favoris" }));
  expect(remove).not.toHaveBeenCalled();
});

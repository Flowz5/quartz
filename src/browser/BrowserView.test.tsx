import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { usePalette } from "../palette/palette-store";
import * as api from "./api";
import { BrowserView } from "./BrowserView";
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
  useBrowser.setState({ page: { url: "https://a/", title: "A", canBack: true, canForward: false } });
  render(<BrowserView />);
  expect(screen.getByRole("textbox", { name: "Adresse" })).toHaveValue("https://a/");
  expect(screen.getByRole("button", { name: "Précédent" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Suivant" })).toBeDisabled();
});

test("saisie en cours : un changement d'adresse de la page ne l'écrase pas", async () => {
  useBrowser.setState({ page: { url: "https://a/", title: null, canBack: false, canForward: false } });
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

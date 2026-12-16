import { openUrl } from "@tauri-apps/plugin-opener";
import { beforeEach, expect, test, vi } from "vitest";
import { useAuth } from "../account/auth-store";
import { hideOverlay } from "../app/overlay";
import { useShell } from "../app/shell-store";
import { usePalette } from "../palette/palette-store";
import * as api from "./api";
import { useBrowser } from "./browser-store";
import { useBookmarks } from "./bookmarks-store";
import { initBrowser } from "./init";
import { searchUrl } from "./model";

vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn(() => Promise.resolve()) }));
vi.mock("./bookmarks-firestore", () => ({
  subscribeBookmarks: vi.fn(() => () => {}),
  newBookmark: vi.fn(() => "id"),
  renameBookmark: vi.fn(() => Promise.resolve()),
  deleteBookmark: vi.fn(() => Promise.resolve()),
}));
vi.mock("../app/overlay", () => ({ hideOverlay: vi.fn(() => Promise.resolve()) }));
const listeners = new Map<string, (payload: unknown) => void>();
vi.mock("./api", () => ({
  supported: vi.fn(() => Promise.resolve(true)),
  show: vi.fn(() => Promise.resolve()),
  hide: vi.fn(() => Promise.resolve()),
  navigate: vi.fn(() => Promise.resolve()),
  reload: vi.fn(() => Promise.resolve()),
  focusPage: vi.fn(() => Promise.resolve()),
  back: vi.fn(() => Promise.resolve()),
  forward: vi.fn(() => Promise.resolve()),
  onBrowserEvent: vi.fn((name: string, cb: (p: unknown) => void) => {
    listeners.set(name, cb);
    return Promise.resolve(() => listeners.delete(name));
  }),
}));

const INITIAL = useBrowser.getState();
const emit = (name: string, payload: unknown) => listeners.get(name)!(payload);

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  listeners.clear();
  useBrowser.setState({ ...INITIAL, supported: true, created: true }, true);
});

test("ouvrir une adresse : navigation et dernière page enregistrée", async () => {
  await useBrowser.getState().open("doc.rust-lang.org");
  expect(api.navigate).toHaveBeenCalledWith("https://doc.rust-lang.org");
  expect(localStorage.getItem("quartz.browser.last")).toBe("https://doc.rust-lang.org");
});

test("ouvrir une recherche : page DuckDuckGo", async () => {
  await useBrowser.getState().open("tauri webview");
  expect(api.navigate).toHaveBeenCalledWith(searchUrl("tauri webview"));
});

test("sans page intégrée : navigateur système", async () => {
  useBrowser.setState({ supported: false });
  await useBrowser.getState().open("x.fr");
  expect(openUrl).toHaveBeenCalledWith("https://x.fr");
  expect(api.navigate).not.toHaveBeenCalled();
});

test("précédent et suivant passent par l'historique de la page, s'ils sont possibles", async () => {
  useBrowser.getState().setPage({ url: "https://a/", title: "A", canBack: true, canForward: false });
  await useBrowser.getState().back();
  expect(api.back).toHaveBeenCalled();
  await useBrowser.getState().forward();
  expect(api.forward).not.toHaveBeenCalled();
});

test("fin de chargement : dernière page enregistrée", () => {
  useBrowser.getState().setLoading(true, "https://a/");
  expect(useBrowser.getState().loading).toBe(true);
  expect(localStorage.getItem("quartz.browser.last")).toBeNull();
  useBrowser.getState().setLoading(false, "https://a/");
  expect(useBrowser.getState().loading).toBe(false);
  expect(localStorage.getItem("quartz.browser.last")).toBe("https://a/");
});

test("ouvrir dans le navigateur : adresse courante", async () => {
  useBrowser.getState().setPage({ url: "https://a/", title: null, canBack: false, canForward: false });
  await useBrowser.getState().external();
  expect(openUrl).toHaveBeenCalledWith("https://a/");
});

test("recharger après un plantage", async () => {
  useBrowser.getState().setCrashed();
  await useBrowser.getState().reload();
  expect(useBrowser.getState().crashed).toBe(false);
  expect(api.reload).toHaveBeenCalled();
});

test("événements de la page", async () => {
  const stop = initBrowser();
  await vi.waitFor(() => expect(listeners.size).toBeGreaterThan(5));
  emit("loading", { loading: true, url: "https://a/" });
  expect(useBrowser.getState().loading).toBe(true);
  emit("history", { url: "https://a/", title: "A", canBack: true, canForward: false });
  expect(useBrowser.getState().page).toEqual({ url: "https://a/", title: "A", canBack: true, canForward: false });
  emit("loading", { loading: false, url: "https://a/" });
  expect(useBrowser.getState().loading).toBe(false);
  emit("key", "hide");
  expect(hideOverlay).toHaveBeenCalled();
  emit("key", "palette");
  expect(useShell.getState().paletteFocus).toBe(1);
  emit("key", "address");
  expect(useBrowser.getState().addressFocus).toBe(1);
  emit("download", { name: "a.pdf", ok: true });
  expect(usePalette.getState().flash).toBe("Téléchargé : a.pdf");
  emit("download", { name: "b.zip", ok: false });
  expect(usePalette.getState().flash).toBe("Téléchargement échoué : b.zip");
  emit("media-off", null);
  expect(useBrowser.getState().mediaOff).toBe(true);
  emit("crashed", null);
  expect(useBrowser.getState().crashed).toBe(true);
  stop();
});

test("aucune page encore créée : adresse en attente pour la vue", async () => {
  useBrowser.setState({ created: false });
  await useBrowser.getState().open("x.fr");
  expect(api.navigate).not.toHaveBeenCalled();
  expect(useBrowser.getState().pending).toBe("https://x.fr");
});

test("recherche explicite, même pour un texte qui ressemble à une adresse", async () => {
  await useBrowser.getState().searchWeb("doc.rust-lang.org");
  expect(api.navigate).toHaveBeenCalledWith(searchUrl("doc.rust-lang.org"));
});

test("précédent après un plantage : le message disparaît", async () => {
  useBrowser.getState().setPage({ url: "https://a/", title: null, canBack: true, canForward: true });
  useBrowser.getState().setCrashed();
  await useBrowser.getState().back();
  expect(useBrowser.getState().crashed).toBe(false);
  useBrowser.getState().setCrashed();
  await useBrowser.getState().forward();
  expect(useBrowser.getState().crashed).toBe(false);
});

test("favoris suivis pour le compte connecté", () => {
  useAuth.setState({ user: null });
  const stop = initBrowser();
  expect(useBookmarks.getState().uid).toBeNull();
  useAuth.setState({ user: { uid: "u1", email: null, displayName: null, providers: [] } });
  expect(useBookmarks.getState().uid).toBe("u1");
  useAuth.setState({ user: null });
  expect(useBookmarks.getState().uid).toBeNull();
  stop();
});

test("accueil : affiché, quitté par précédent sans toucher l'historique de la page, ou par une ouverture", async () => {
  useBrowser.getState().setPage({ url: "https://a/", title: null, canBack: true, canForward: false });
  useBrowser.getState().goHome();
  expect(useBrowser.getState().home).toBe(true);
  await useBrowser.getState().back();
  expect(useBrowser.getState().home).toBe(false);
  expect(api.back).not.toHaveBeenCalled();
  useBrowser.getState().goHome();
  await useBrowser.getState().open("x.fr");
  expect(useBrowser.getState().home).toBe(false);
});

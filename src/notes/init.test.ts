import { beforeEach, expect, test, vi } from "vitest";
import { useShell } from "../app/shell-store";
import { useMachineSettings } from "../settings/machine-store";
import { initNotes } from "./init";
import { useNotes } from "./notes-store";

const mocks = vi.hoisted(() => ({ vaultChanged: (_p: string[]) => {}, shown: () => {}, quit: () => {} }));

vi.mock("./api", async (orig) => ({
  ...(await orig<typeof import("./api")>()),
  onVaultChanged: vi.fn((cb: (p: string[]) => void) => {
    mocks.vaultChanged = cb;
    return Promise.resolve(() => {});
  }),
  onQuitRequested: vi.fn((cb: () => void) => {
    mocks.quit = cb;
    return Promise.resolve(() => {});
  }),
}));
vi.mock("../app/overlay", () => ({
  quitApp: vi.fn(() => Promise.resolve()),
  onOverlayShown: vi.fn((cb: () => void) => {
    mocks.shown = cb;
    return Promise.resolve(() => {});
  }),
}));

const SETTINGS = { shortcut: null, autostart: true, hideOnBlur: true, vaultPath: "/v", projectsDir: null, projectPaths: {} };
const actions = {
  refresh: vi.fn(() => Promise.resolve()),
  flush: vi.fn(() => Promise.resolve()),
  diskChanged: vi.fn(() => Promise.resolve()),
  open: vi.fn(() => Promise.resolve()),
};

let dispose: () => void = () => {};
beforeEach(() => {
  dispose();
  vi.clearAllMocks();
  useMachineSettings.setState({ settings: null });
  useShell.setState({ section: "home", query: "" });
  useNotes.setState({ status: "loading", entries: [], note: null, lastPath: null, ...actions });
  dispose = initNotes();
});

test("refresh quand les réglages arrivent ou que la vault change", () => {
  useMachineSettings.setState({ settings: SETTINGS });
  expect(actions.refresh).toHaveBeenCalledTimes(1);
  useMachineSettings.setState({ settings: { ...SETTINGS, autostart: false } });
  expect(actions.refresh).toHaveBeenCalledTimes(1);
  useMachineSettings.setState({ settings: { ...SETTINGS, vaultPath: "/autre" } });
  expect(actions.refresh).toHaveBeenCalledTimes(2);
});

test("les changements de la vault sont transmis", async () => {
  await Promise.resolve();
  mocks.vaultChanged(["a.md"]);
  expect(actions.diskChanged).toHaveBeenCalledWith(["a.md"]);
});

test("perte du focus de la fenêtre : enregistrement", () => {
  window.dispatchEvent(new Event("blur"));
  expect(actions.flush).toHaveBeenCalled();
});

test("quitter la section Notes : enregistrement", () => {
  useShell.setState({ section: "notes" });
  expect(actions.flush).not.toHaveBeenCalled();
  useShell.setState({ section: "agenda" });
  expect(actions.flush).toHaveBeenCalledOnce();
});

test("vault introuvable : nouvel essai à l'affichage de l'overlay", async () => {
  await Promise.resolve();
  useNotes.setState({ status: "missing" });
  mocks.shown();
  expect(actions.refresh).toHaveBeenCalled();
});

test("première fois prête : rouvre la dernière note si elle existe", () => {
  useNotes.setState({ lastPath: "a.md" });
  useNotes.setState({ status: "ready", entries: [{ path: "a.md", dir: false }] });
  expect(actions.open).toHaveBeenCalledWith("a.md");
  useNotes.setState({ status: "missing" });
  useNotes.setState({ status: "ready" });
  expect(actions.open).toHaveBeenCalledOnce();
});

test("dernière note disparue : pas d'ouverture", () => {
  useNotes.setState({ lastPath: "gone.md" });
  useNotes.setState({ status: "ready", entries: [{ path: "a.md", dir: false }] });
  expect(actions.open).not.toHaveBeenCalled();
});

test("Quitter depuis l'icône : enregistre puis quitte", async () => {
  const { quitApp } = await import("../app/overlay");
  await Promise.resolve();
  mocks.quit();
  await vi.waitFor(() => expect(quitApp).toHaveBeenCalled());
  expect(actions.flush.mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(quitApp).mock.invocationCallOrder[0]);
});

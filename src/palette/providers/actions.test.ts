import { beforeEach, expect, test, vi } from "vitest";
import * as authApi from "../../account/auth-api";
import { useAuth } from "../../account/auth-store";
import { hideOverlay, quitApp } from "../../app/overlay";
import { useShell } from "../../app/shell-store";
import * as api from "../../settings/api";
import { useMachineSettings } from "../../settings/machine-store";
import { useNotes } from "../../notes/notes-store";
import type { PaletteContext } from "../types";
import { PROVIDERS } from ".";
import { actionsProvider } from "./actions";

vi.mock("../../app/overlay", () => ({ hideOverlay: vi.fn(() => Promise.resolve()), quitApp: vi.fn(() => Promise.resolve()) }));
vi.mock("../../settings/api", () => ({
  getMachineSettings: vi.fn(),
  pickFolder: vi.fn(),
  setPaths: vi.fn(),
}));

const SETTINGS: api.MachineSettings = {
  shortcut: null, autostart: true, hideOnBlur: true, vaultPath: "/home/moi/vault", projectsDir: "/home/moi/dev", projectPaths: {},
};

function ctx(
  o: {
    status?: PaletteContext["auth"]["status"];
    user?: PaletteContext["auth"]["user"];
    vaultPath?: string | null;
    notes?: PaletteContext["notes"]["status"];
  } = {},
): PaletteContext {
  return {
    auth: { status: o.status ?? "ready", user: o.user ?? null, googleConnected: false },
    machine: { ...SETTINGS, vaultPath: o.vaultPath === undefined ? SETTINGS.vaultPath : o.vaultPath },
    notes: { status: o.notes ?? "ready", paths: [] },
    projects: [],
    bookmarks: [],
  };
}
const ids = (c: PaletteContext) => actionsProvider.items!(c).map((i) => i.id);
const item = (id: string, c = ctx()) => actionsProvider.items!(c).find((i) => i.id === id)!;
const emailUser = { uid: "u", email: "a@b.c", displayName: null, providers: ["password" as const] };
const googleUser = { uid: "u", email: null, displayName: null, providers: ["google.com" as const] };

const run = vi.fn(() => Promise.resolve());
beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  useShell.setState({ section: "home", query: "", settingsTarget: null });
  useAuth.setState({ run });
  useMachineSettings.setState({ settings: SETTINGS });
});

test("déconnecté : connexion Google, pas de déconnexion", () => {
  expect(ids(ctx())).toContain("action:google-sign-in");
  expect(ids(ctx())).not.toContain("action:sign-out");
});

test("comptes non configurés ou en chargement : aucune action de compte", () => {
  for (const status of ["unconfigured", "loading"] as const) {
    expect(ids(ctx({ status })).filter((id) => /google|sign/.test(id))).toEqual([]);
  }
});

test("compte email sans Google : lier et se déconnecter, pas se connecter", () => {
  const c = ctx({ user: emailUser });
  expect(ids(c)).toEqual(expect.arrayContaining(["action:google-link", "action:sign-out"]));
  expect(ids(c)).not.toContain("action:google-sign-in");
});

test("compte Google : ni lier ni se connecter", () => {
  const c = ctx({ user: googleUser });
  expect(ids(c)).not.toContain("action:google-link");
  expect(ids(c)).not.toContain("action:google-sign-in");
});

test("copier la vault seulement si elle est définie", () => {
  expect(ids(ctx({ vaultPath: null }))).not.toContain("action:copy-vault");
  expect(ids(ctx())).toContain("action:copy-vault");
  expect(item("action:copy-vault").primary).toMatchObject({ keepQuery: true, feedback: "Copié" });
});

test("choisir la vault, masquer et quitter toujours présents", () => {
  expect(ids(ctx({ vaultPath: null }))).toEqual(
    expect.arrayContaining(["action:pick-vault", "action:hide", "action:quit"]),
  );
});

test("se connecter ouvre Paramètres › Comptes et lance la connexion", async () => {
  await item("action:google-sign-in").primary.run();
  expect(useShell.getState()).toMatchObject({ section: "settings", settingsTarget: "comptes" });
  expect(run).toHaveBeenCalledWith("google", authApi.signInWithGoogle);
});

test("lier Google ouvre Comptes et lance la liaison", async () => {
  await item("action:google-link", ctx({ user: emailUser })).primary.run();
  expect(useShell.getState().settingsTarget).toBe("comptes");
  expect(run).toHaveBeenCalledWith("google", authApi.linkGoogle);
});

test("se déconnecter passe par run", async () => {
  await item("action:sign-out", ctx({ user: emailUser })).primary.run();
  expect(run).toHaveBeenCalledWith("email", authApi.signOut);
});

test("copier la vault copie son chemin", async () => {
  const writeText = vi.fn(() => Promise.resolve());
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  await item("action:copy-vault").primary.run();
  expect(writeText).toHaveBeenCalledWith("/home/moi/vault");
});

test("choisir la vault : rien si on annule le sélecteur", async () => {
  vi.mocked(api.pickFolder).mockResolvedValue(null);
  await item("action:pick-vault").primary.run();
  expect(api.setPaths).not.toHaveBeenCalled();
});

test("choisir la vault enregistre le dossier sans toucher aux projets", async () => {
  vi.mocked(api.pickFolder).mockResolvedValue("/home/moi/notes");
  const next = { ...SETTINGS, vaultPath: "/home/moi/notes" };
  vi.mocked(api.setPaths).mockResolvedValue(next);
  await item("action:pick-vault").primary.run();
  expect(api.setPaths).toHaveBeenCalledWith({ vaultPath: "/home/moi/notes", projectsDir: "/home/moi/dev" });
  expect(useMachineSettings.getState().settings).toEqual(next);
});

test("masquer et quitter", async () => {
  await item("action:hide").primary.run();
  expect(hideOverlay).toHaveBeenCalledOnce();
  await item("action:quit").primary.run();
  expect(quitApp).toHaveBeenCalledOnce();
});

test("les actions sont dans le registre", () => {
  expect(PROVIDERS.map((p) => p.id)).toContain("actions");
});

test("Nouvelle note seulement si la vault est prête", () => {
  expect(ids(ctx({ notes: "missing" }))).not.toContain("action:new-note");
  expect(ids(ctx())).toContain("action:new-note");
});

test("Nouvelle note ouvre Notes et lance la création à la racine", async () => {
  await item("action:new-note").primary.run();
  expect(useShell.getState().section).toBe("notes");
  expect(useNotes.getState().creating).toEqual({ parent: "", kind: "note" });
});

test("Quitter enregistre la note avant de quitter", async () => {
  const flush = vi.fn(() => Promise.resolve());
  useNotes.setState({ flush });
  await item("action:quit").primary.run();
  expect(flush.mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(quitApp).mock.invocationCallOrder[0]);
});

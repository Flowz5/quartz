import { beforeEach, expect, test, vi } from "vitest";
import { useShell } from "../../app/shell-store";
import * as notesApi from "../../notes/api";
import { useNotes } from "../../notes/notes-store";
import { search } from "../engine";
import { usePalette } from "../palette-store";
import type { PaletteContext, ScoredItem } from "../types";
import { PROVIDERS } from ".";
import { inboxProvider, notesProvider } from "./notes";

vi.mock("../../notes/api", async (orig) => ({ ...(await orig<typeof import("../../notes/api")>()), appendInbox: vi.fn() }));
vi.mock("../../app/overlay", () => ({ hideOverlay: vi.fn(), quitApp: vi.fn() }));

const PATHS = ["Cours/Maths/Intégrales.md", "Inbox.md"];
const ctx = (status: PaletteContext["notes"]["status"] = "ready"): PaletteContext => ({
  auth: { status: "ready", user: null, googleConnected: false },
  machine: { shortcut: null, autostart: true, hideOnBlur: true, vaultPath: "/v", projectsDir: null, projectPaths: {} },
  notes: { status, paths: PATHS },
  projects: [],
  bookmarks: [],
});

const open = vi.fn(() => Promise.resolve());
beforeEach(() => {
  vi.clearAllMocks();
  useShell.setState({ section: "home", query: "" });
  useNotes.setState({ open });
  usePalette.setState({ flash: null });
});

test("une ligne par note, dossier en sous-titre", () => {
  const items = notesProvider.items!(ctx());
  expect(items.map((i) => [i.id, i.title, i.subtitle])).toEqual([
    ["note:Cours/Maths/Intégrales.md", "Intégrales", "Cours/Maths"],
    ["note:Inbox.md", "Inbox", undefined],
  ]);
  expect(notesProvider).toMatchObject({ id: "notes", group: "Notes", prefix: "n" });
});

test("rien si la vault n'est pas prête", () => {
  expect(notesProvider.items!(ctx("missing"))).toEqual([]);
});

test("n intégr : seul le groupe Notes répond", () => {
  expect(search("n intégr", PROVIDERS, ctx(), {}, 0).groups.map((g) => g.providerId)).toEqual(["notes"]);
});

test("Ouvrir ouvre la section et la note", async () => {
  await notesProvider.items!(ctx())[0].primary.run();
  expect(useShell.getState().section).toBe("notes");
  expect(open).toHaveBeenCalledWith("Cours/Maths/Intégrales.md");
});

test("Copier le chemin copie le chemin absolu", async () => {
  const writeText = vi.fn(() => Promise.resolve());
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  const action = notesProvider.items!(ctx())[0].secondary![0];
  expect(action).toMatchObject({ label: "Copier le chemin", keepQuery: true, feedback: "Copié" });
  await action.run();
  expect(writeText).toHaveBeenCalledWith("/v/Cours/Maths/Intégrales.md");
});

test("n+ texte : une ligne, Entrée ajoute à Inbox et confirme", async () => {
  const [item] = (await inboxProvider.search!("penser à X", ctx(), true)) as ScoredItem[];
  expect(item).toMatchObject({ title: "Ajouter à Inbox : penser à X", volatile: true });
  await item.primary.run();
  expect(notesApi.appendInbox).toHaveBeenCalledWith("penser à X");
  expect(usePalette.getState().flash).toBe("Ajouté à Inbox");
});

test("n+ vide ou sans préfixe : rien", async () => {
  expect(await inboxProvider.search!("", ctx(), true)).toEqual([]);
  expect(await inboxProvider.search!("penser", ctx(), false)).toEqual([]);
});

test("n+ sans vault : Vault introuvable, sans effet", async () => {
  const [item] = (await inboxProvider.search!("x", ctx("missing"), true)) as ScoredItem[];
  expect(item.title).toBe("Vault introuvable");
  await item.primary.run();
  expect(notesApi.appendInbox).not.toHaveBeenCalled();
});

test("« n+ x » ne déclenche pas le préfixe n", () => {
  expect(search("n+ x", PROVIDERS, ctx(), {}, 0).groups.map((g) => g.providerId)).toEqual(["inbox"]);
});

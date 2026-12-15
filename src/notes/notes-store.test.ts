import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { useMachineSettings } from "../settings/machine-store";
import * as api from "./api";
import { isDirty, useNotes } from "./notes-store";

vi.mock("./api", async (orig) => {
  const real = await orig<typeof import("./api")>();
  return {
    ...real,
    listVault: vi.fn(),
    readNote: vi.fn(),
    writeNote: vi.fn(),
    createNote: vi.fn(),
    createDir: vi.fn(),
    trashPath: vi.fn(),
  };
});

const SETTINGS = { shortcut: null, autostart: true, hideOnBlur: true, vaultPath: "/v", projectsDir: null, projectPaths: {} };
const note = (text: string, hash: string) => ({ text, hash, crlf: false, bom: false });
const state = () => useNotes.getState();
const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms);

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function openN(text = "a", hash = "h1") {
  vi.mocked(api.readNote).mockResolvedValueOnce(note(text, hash));
  await state().open("n.md");
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  localStorage.clear();
  useMachineSettings.setState({ settings: SETTINGS });
  useNotes.setState({ status: "loading", entries: [], note: null, lastPath: null, creating: null });
  vi.mocked(api.writeNote).mockResolvedValue("h2");
});

afterEach(() => {
  vi.useRealTimers();
});

test("refresh : ready, missing, unset", async () => {
  vi.mocked(api.listVault).mockResolvedValueOnce([{ path: "n.md", dir: false }]);
  await state().refresh();
  expect(state()).toMatchObject({ status: "ready", entries: [{ path: "n.md", dir: false }] });

  vi.mocked(api.listVault).mockRejectedValueOnce({ code: "vault-missing", message: "Vault introuvable : /v" });
  await state().refresh();
  expect(state().status).toBe("missing");

  useMachineSettings.setState({ settings: { ...SETTINGS, vaultPath: null } });
  vi.mocked(api.listVault).mockClear();
  await state().refresh();
  expect(state().status).toBe("unset");
  expect(api.listVault).not.toHaveBeenCalled();
});

test("refresh attend que les réglages soient chargés", async () => {
  useMachineSettings.setState({ settings: null });
  await state().refresh();
  expect(state().status).toBe("loading");
  expect(api.listVault).not.toHaveBeenCalled();
});

test("ouvrir lit la note et mémorise lastPath", async () => {
  await openN("Bonjour");
  expect(state().note).toMatchObject({ path: "n.md", text: "Bonjour", savedText: "Bonjour", hash: "h1" });
  expect(JSON.parse(localStorage.getItem("quartz.notes")!).state).toEqual({ lastPath: "n.md" });
});

test("ouvrir une note disparue l'oublie", async () => {
  useNotes.setState({ lastPath: "vieux.md" });
  vi.mocked(api.readNote).mockRejectedValueOnce({ code: "not-found", message: "x" });
  await state().open("vieux.md");
  expect(state()).toMatchObject({ note: null, lastPath: null });
});

test("enregistrement 500 ms après la dernière frappe", async () => {
  await openN();
  state().edit("a1");
  await advance(300);
  state().edit("a12");
  await advance(300);
  expect(api.writeNote).not.toHaveBeenCalled();
  await advance(200);
  expect(api.writeNote).toHaveBeenCalledWith("n.md", "a12", "h1", false, false);
  expect(state().note).toMatchObject({ savedText: "a12", hash: "h2" });
  expect(isDirty(state().note!)).toBe(false);
});

test("changer de note enregistre tout de suite", async () => {
  await openN();
  state().edit("a1");
  vi.mocked(api.readNote).mockResolvedValueOnce(note("autre", "h7"));
  await state().open("autre.md");
  expect(api.writeNote).toHaveBeenCalledWith("n.md", "a1", "h1", false, false);
  expect(vi.mocked(api.writeNote).mock.invocationCallOrder[0]).toBeLessThan(
    vi.mocked(api.readNote).mock.invocationCallOrder[1],
  );
  expect(state().note?.path).toBe("autre.md");
});

test("frappe pendant l'enregistrement : rien de perdu", async () => {
  await openN();
  const pending = deferred<string>();
  vi.mocked(api.writeNote).mockReturnValueOnce(pending.promise);
  state().edit("ab");
  await advance(500);
  state().edit("abc");
  pending.resolve("h2");
  await advance(0);
  expect(state().note).toMatchObject({ savedText: "ab", text: "abc", hash: "h2" });
  vi.mocked(api.writeNote).mockResolvedValueOnce("h3");
  await advance(500);
  expect(api.writeNote).toHaveBeenLastCalledWith("n.md", "abc", "h2", false, false);
  expect(state().note).toMatchObject({ savedText: "abc", hash: "h3" });
});

test("conflit à l'enregistrement", async () => {
  await openN();
  vi.mocked(api.writeNote).mockRejectedValueOnce({ code: "conflict", message: "x" });
  state().edit("ab");
  await advance(500);
  expect(state().note?.conflict).toBe(true);
  state().edit("abc");
  await advance(1000);
  expect(api.writeNote).toHaveBeenCalledOnce();
});

test("échec d'écriture : texte gardé, erreur affichée", async () => {
  await openN();
  vi.mocked(api.writeNote).mockRejectedValueOnce({ code: "io", message: "Disque retiré" });
  state().edit("ab");
  await advance(500);
  expect(state().note).toMatchObject({ error: "Disque retiré", text: "ab" });
  expect(isDirty(state().note!)).toBe(true);
});

test("changement disque sans modification en attente : rechargement", async () => {
  await openN();
  vi.mocked(api.listVault).mockResolvedValue([{ path: "n.md", dir: false }]);
  vi.mocked(api.readNote).mockResolvedValueOnce(note("x", "h9"));
  await state().diskChanged(["n.md"]);
  expect(state().note).toMatchObject({ text: "x", savedText: "x", hash: "h9", conflict: false });
});

test("changement disque avec modification en attente : conflit", async () => {
  await openN();
  state().edit("ab");
  vi.mocked(api.listVault).mockResolvedValue([]);
  vi.mocked(api.readNote).mockResolvedValueOnce(note("x", "h9"));
  await state().diskChanged(["n.md"]);
  expect(state().note).toMatchObject({ conflict: true, text: "ab" });
  await advance(1000);
  expect(api.writeNote).not.toHaveBeenCalled();
});

test("un changement d'une autre note ne relit pas la note ouverte", async () => {
  await openN();
  vi.mocked(api.listVault).mockResolvedValue([]);
  await state().diskChanged(["autre.md"]);
  expect(api.readNote).toHaveBeenCalledOnce();
});

test("nos propres écritures sont ignorées", async () => {
  await openN();
  state().edit("ab");
  await advance(500);
  vi.mocked(api.listVault).mockResolvedValue([]);
  vi.mocked(api.readNote).mockResolvedValueOnce(note("ab", "h2"));
  await state().diskChanged(["n.md"]);
  expect(state().note).toMatchObject({ text: "ab", hash: "h2", conflict: false });
});

test("keepMine réécrit avec l'empreinte du disque", async () => {
  await openN();
  state().edit("mien");
  vi.mocked(api.listVault).mockResolvedValue([]);
  vi.mocked(api.readNote).mockResolvedValueOnce(note("disque", "h5"));
  await state().diskChanged(["n.md"]);
  vi.mocked(api.readNote).mockResolvedValueOnce(note("disque", "h5"));
  vi.mocked(api.writeNote).mockResolvedValueOnce("h6");
  await state().keepMine();
  expect(api.writeNote).toHaveBeenLastCalledWith("n.md", "mien", "h5", false, false);
  expect(state().note).toMatchObject({ conflict: false, savedText: "mien", hash: "h6" });
});

test("keepDisk remplace par la version du disque", async () => {
  await openN();
  state().edit("mien");
  vi.mocked(api.listVault).mockResolvedValue([]);
  vi.mocked(api.readNote).mockResolvedValueOnce(note("disque", "h5"));
  await state().diskChanged(["n.md"]);
  vi.mocked(api.readNote).mockResolvedValueOnce(note("disque", "h5"));
  await state().keepDisk();
  expect(state().note).toMatchObject({ conflict: false, text: "disque", savedText: "disque", hash: "h5" });
});

test("supprimée ailleurs puis recréée", async () => {
  await openN();
  vi.mocked(api.listVault).mockResolvedValue([]);
  vi.mocked(api.readNote).mockRejectedValueOnce({ code: "not-found", message: "x" });
  await state().diskChanged(["n.md"]);
  expect(state().note?.deleted).toBe(true);
  vi.mocked(api.readNote).mockResolvedValueOnce(note("revenu", "h8"));
  await state().diskChanged(["n.md"]);
  expect(state().note).toMatchObject({ deleted: false, text: "revenu", hash: "h8" });
});

test("Recréer après une suppression", async () => {
  await openN("contenu");
  vi.mocked(api.listVault).mockResolvedValue([]);
  vi.mocked(api.readNote).mockRejectedValueOnce({ code: "not-found", message: "x" });
  await state().diskChanged(["n.md"]);
  vi.mocked(api.createNote).mockResolvedValueOnce(note("contenu", "h4"));
  await state().recreate();
  expect(api.createNote).toHaveBeenCalledWith("n.md", "contenu");
  expect(state().note).toMatchObject({ deleted: false, hash: "h4" });
});

test("supprimer un dossier ferme la note qu'il contient", async () => {
  vi.mocked(api.readNote).mockResolvedValueOnce(note("a", "h1"));
  await state().open("Cours/a.md");
  vi.mocked(api.trashPath).mockResolvedValueOnce();
  vi.mocked(api.listVault).mockResolvedValue([]);
  await state().trash("Cours");
  expect(api.trashPath).toHaveBeenCalledWith("Cours");
  expect(state().note).toBeNull();
});

test("créer une note l'ouvre", async () => {
  vi.mocked(api.createNote).mockResolvedValueOnce(note("", "h0"));
  vi.mocked(api.listVault).mockResolvedValue([]);
  state().startCreate("", "note");
  await state().createNote("Idée.md");
  expect(api.createNote).toHaveBeenCalledWith("Idée.md", "");
  expect(state()).toMatchObject({ creating: null, note: { path: "Idée.md", hash: "h0" } });
});

test("fichier non UTF-8 : lecture seule", async () => {
  vi.mocked(api.readNote).mockRejectedValueOnce({ code: "not-utf8", message: "Pas en UTF-8" });
  await state().open("bin.md");
  expect(state().note).toMatchObject({ readOnly: true, text: "", error: "Pas en UTF-8" });
  state().edit("x");
  expect(state().note?.text).toBe("");
});

test("un changement signalé pendant notre propre enregistrement n'est pas un conflit", async () => {
  await openN();
  const pending = deferred<string>();
  vi.mocked(api.writeNote).mockReturnValueOnce(pending.promise);
  state().edit("ab");
  await advance(500);
  vi.mocked(api.listVault).mockResolvedValue([]);
  vi.mocked(api.readNote).mockResolvedValueOnce(note("ab", "h2"));
  await state().diskChanged(["n.md"]);
  pending.resolve("h2");
  await advance(0);
  expect(state().note).toMatchObject({ conflict: false, savedText: "ab", hash: "h2" });
});

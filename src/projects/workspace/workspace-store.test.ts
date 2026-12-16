import { afterEach, beforeEach, expect, test, vi } from "vitest";
import * as api from "../files-api";
import { useGit } from "../git-store";
import { useWorkspace } from "./workspace-store";

vi.mock("../git-store", async () => {
  const { create } = await import("zustand");
  return { useGit: create(() => ({ projectId: "p1", refresh: vi.fn(() => Promise.resolve()) })) };
});
vi.mock("../files-api", () => ({
  listDir: vi.fn(() => Promise.resolve([])),
  listFiles: vi.fn(),
  readFile: vi.fn(),
  writeFile: vi.fn(),
  statFiles: vi.fn(),
  openExternally: vi.fn(),
}));

const KEY = "quartz.project.p1";
const INITIAL = useWorkspace.getState();
const content = (text: string, hash = `h-${text}`) => ({ text, hash, crlf: false, bom: false });
const tab = (path: string) => useWorkspace.getState().tabs.find((t) => t.path === path)!;

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  useWorkspace.setState(INITIAL, true);
  vi.mocked(api.listDir).mockResolvedValue([]);
});
afterEach(() => vi.useRealTimers());

async function opened(path = "a.ts", text = "un") {
  vi.mocked(api.readFile).mockResolvedValueOnce(content(text));
  await useWorkspace.getState().load("p1");
  await useWorkspace.getState().openFile(path);
}

test("ouvrir, modifier, enregistrer", async () => {
  await opened();
  expect(tab("a.ts")).toMatchObject({ state: "ready", draft: null });
  useWorkspace.getState().edit("a.ts", "deux");
  expect(tab("a.ts").draft).toBe("deux");
  useWorkspace.getState().edit("a.ts", "un");
  expect(tab("a.ts").draft).toBeNull();
  useWorkspace.getState().edit("a.ts", "deux");
  vi.mocked(api.writeFile).mockResolvedValueOnce("h2");
  await useWorkspace.getState().save("a.ts");
  expect(api.writeFile).toHaveBeenCalledWith("p1", "a.ts", "deux", "h-un", false, false);
  expect(tab("a.ts")).toMatchObject({ draft: null, saved: true, file: { text: "deux", hash: "h2" } });
  expect(useWorkspace.getState().recent).toEqual(["a.ts"]);
});

test("enregistrement refusé (modifié ailleurs) : conflit, brouillon gardé", async () => {
  await opened();
  useWorkspace.getState().edit("a.ts", "deux");
  vi.mocked(api.writeFile).mockRejectedValueOnce({ code: "conflict", message: "Ce fichier a été modifié ailleurs" });
  await useWorkspace.getState().save("a.ts");
  expect(tab("a.ts")).toMatchObject({ state: "conflict", draft: "deux" });
  expect(api.writeFile).toHaveBeenCalledTimes(1);
});

test("recheck : relu sans brouillon, conflit avec, supprimé", async () => {
  await opened();
  vi.mocked(api.statFiles).mockResolvedValueOnce(["h-autre"]);
  vi.mocked(api.readFile).mockResolvedValueOnce(content("autre"));
  await useWorkspace.getState().recheck();
  expect(tab("a.ts")).toMatchObject({ state: "ready", file: { text: "autre" } });

  useWorkspace.getState().edit("a.ts", "mien");
  vi.mocked(api.statFiles).mockResolvedValueOnce(["h-encore"]);
  await useWorkspace.getState().recheck();
  expect(tab("a.ts")).toMatchObject({ state: "conflict", draft: "mien" });

  vi.mocked(api.statFiles).mockResolvedValueOnce([null]);
  await useWorkspace.getState().recheck();
  expect(tab("a.ts")).toMatchObject({ state: "deleted", draft: "mien" });
});

test("keepMine écrit sur la version actuelle du disque, keepDisk relit", async () => {
  await opened();
  useWorkspace.getState().edit("a.ts", "mien");
  vi.mocked(api.statFiles).mockResolvedValue(["h-disque"]);
  await useWorkspace.getState().recheck();
  vi.mocked(api.writeFile).mockResolvedValueOnce("h-mien");
  await useWorkspace.getState().keepMine("a.ts");
  expect(api.writeFile).toHaveBeenCalledWith("p1", "a.ts", "mien", "h-disque", false, false);
  expect(tab("a.ts")).toMatchObject({ state: "ready", draft: null });

  useWorkspace.getState().edit("a.ts", "encore");
  vi.mocked(api.readFile).mockResolvedValueOnce(content("disque"));
  await useWorkspace.getState().keepDisk("a.ts");
  expect(tab("a.ts")).toMatchObject({ state: "ready", draft: null, file: { text: "disque" } });
});

test("Recréer un fichier supprimé : création sans empreinte", async () => {
  await opened();
  useWorkspace.getState().edit("a.ts", "mien");
  vi.mocked(api.statFiles).mockResolvedValue([null]);
  await useWorkspace.getState().recheck();
  vi.mocked(api.writeFile).mockResolvedValueOnce("h");
  await useWorkspace.getState().keepMine("a.ts");
  expect(api.writeFile).toHaveBeenCalledWith("p1", "a.ts", "mien", null, false, false);
});

test("brouillon persistant après 500 ms, restitué au chargement", async () => {
  vi.useFakeTimers();
  await opened();
  useWorkspace.getState().edit("a.ts", "mien");
  expect(localStorage.getItem(KEY) ?? "").not.toContain("mien");
  await vi.advanceTimersByTimeAsync(500);
  expect(JSON.parse(localStorage.getItem(KEY)!)).toMatchObject({
    tabs: [{ path: "a.ts", draft: { text: "mien", baseHash: "h-un" } }],
    active: "a.ts",
  });

  useWorkspace.setState(INITIAL, true);
  vi.mocked(api.readFile).mockResolvedValueOnce(content("un"));
  await useWorkspace.getState().load("p1");
  expect(tab("a.ts")).toMatchObject({ state: "ready", draft: "mien" });
  expect(useWorkspace.getState().active).toBe("a.ts");

  useWorkspace.setState(INITIAL, true);
  vi.mocked(api.readFile).mockResolvedValueOnce(content("changé"));
  await useWorkspace.getState().load("p1");
  expect(tab("a.ts")).toMatchObject({ state: "conflict", draft: "mien" });
});

test("brouillon de plus de 1 Mo : gardé en mémoire seulement", async () => {
  vi.useFakeTimers();
  await opened();
  const big = "x".repeat(1_048_577);
  useWorkspace.getState().edit("a.ts", big);
  await vi.advanceTimersByTimeAsync(500);
  expect(JSON.parse(localStorage.getItem(KEY)!).tabs[0].draft).toBeUndefined();
  expect(tab("a.ts").draft).toBe(big);
});

test("fermer : confirmation si modifié, puis onglet précédent actif", async () => {
  await opened("a.ts");
  vi.mocked(api.readFile).mockResolvedValueOnce(content("b"));
  await useWorkspace.getState().openFile("b.ts");
  useWorkspace.getState().edit("b.ts", "bb");
  useWorkspace.getState().requestClose("b.ts");
  expect(useWorkspace.getState().closing).toBe("b.ts");
  expect(useWorkspace.getState().tabs).toHaveLength(2);
  useWorkspace.getState().close("b.ts");
  expect(useWorkspace.getState().tabs.map((t) => t.path)).toEqual(["a.ts"]);
  expect(useWorkspace.getState()).toMatchObject({ active: "a.ts", closing: null });
  useWorkspace.getState().requestClose("a.ts");
  expect(useWorkspace.getState()).toMatchObject({ tabs: [], active: null });
});

test("fichier trop gros ou binaire", async () => {
  await useWorkspace.getState().load("p1");
  vi.mocked(api.readFile).mockRejectedValueOnce({ code: "too-large", message: "x" });
  await useWorkspace.getState().openFile("big.bin");
  expect(tab("big.bin").state).toBe("binary");
});

test("dossiers : racine et dossiers retenus listés, toggleDir", async () => {
  localStorage.setItem(KEY, JSON.stringify({ tabs: [], active: null, expanded: ["src"], recent: [] }));
  vi.mocked(api.listDir).mockImplementation(async (_id, dir) => [{ name: dir || "root", path: dir, dir: true }]);
  await useWorkspace.getState().load("p1");
  expect(Object.keys(useWorkspace.getState().dirs).sort()).toEqual(["", "src"]);
  await useWorkspace.getState().toggleDir("src");
  expect(useWorkspace.getState().expanded).toEqual([]);
  vi.mocked(api.listDir).mockRejectedValueOnce({ code: "io", message: "x" });
  await useWorkspace.getState().toggleDir("docs");
  expect(useWorkspace.getState().dirs.docs).toBe("error");
});

test("indexFiles et forget", async () => {
  await useWorkspace.getState().load("p1");
  vi.mocked(api.listFiles).mockResolvedValueOnce({ files: ["a.ts"], truncated: false });
  await useWorkspace.getState().indexFiles();
  expect(useWorkspace.getState()).toMatchObject({ index: { files: ["a.ts"], truncated: false }, indexing: false });
  localStorage.setItem(KEY, "{}");
  useWorkspace.getState().forget("p1");
  expect(localStorage.getItem(KEY)).toBeNull();
});

test("brouillon restauré sur un fichier supprimé : Recréer le réécrit", async () => {
  localStorage.setItem(
    KEY,
    JSON.stringify({ tabs: [{ path: "a.ts", draft: { text: "mien", baseHash: "h", crlf: true, bom: false } }], active: "a.ts", expanded: [], recent: [] }),
  );
  vi.mocked(api.readFile).mockRejectedValueOnce({ code: "not-found", message: "x" });
  await useWorkspace.getState().load("p1");
  expect(tab("a.ts")).toMatchObject({ state: "deleted", draft: "mien" });
  vi.mocked(api.statFiles).mockResolvedValueOnce([null]);
  vi.mocked(api.writeFile).mockResolvedValueOnce("h2");
  await useWorkspace.getState().keepMine("a.ts");
  expect(api.writeFile).toHaveBeenCalledWith("p1", "a.ts", "mien", null, true, false);
  expect(tab("a.ts")).toMatchObject({ state: "ready", draft: null });
});

test("changer de projet juste après une frappe : le brouillon est quand même gardé", async () => {
  vi.useFakeTimers();
  await opened();
  useWorkspace.getState().edit("a.ts", "mien");
  await useWorkspace.getState().load("p2");
  expect(localStorage.getItem(KEY) ?? "").toContain("mien");
});

test("onglets fixes : showNotes, activate(null) revient à l'Aperçu", async () => {
  await opened();
  useWorkspace.getState().showNotes();
  expect(useWorkspace.getState()).toMatchObject({ active: null, fixed: "notes" });
  await useWorkspace.getState().activate("a.ts");
  expect(useWorkspace.getState()).toMatchObject({ active: "a.ts", fixed: "notes" });
  await useWorkspace.getState().activate(null);
  expect(useWorkspace.getState()).toMatchObject({ active: null, fixed: "overview" });
});

test("enregistrement réussi : état Git relu", async () => {
  await opened();
  useWorkspace.getState().edit("a.ts", "deux");
  vi.mocked(api.writeFile).mockResolvedValueOnce("h2");
  await useWorkspace.getState().save("a.ts");
  expect(useGit.getState().refresh).toHaveBeenCalled();
});

test("hasDrafts et persistNow : brouillon écrit tout de suite (mise à jour)", async () => {
  await opened();
  expect(useWorkspace.getState().hasDrafts()).toBe(false);
  useWorkspace.getState().edit("a.ts", "deux");
  expect(useWorkspace.getState().hasDrafts()).toBe(true);
  useWorkspace.getState().persistNow();
  expect(localStorage.getItem("quartz.project.p1")).toContain('"text":"deux"');
});

import { beforeEach, expect, test, vi } from "vitest";
import * as api from "./api";
import { useUpdate } from "./update-store";
import { useNotes } from "../notes/notes-store";
import { useWorkspace } from "../projects/workspace/workspace-store";

vi.mock("./api", () => ({
  RELEASES_URL: "https://github.com/Flowz5/quartz/releases/latest",
  getUpdateInfo: vi.fn(),
  getLatestVersion: vi.fn(),
  checkUpdate: vi.fn(),
  relaunch: vi.fn(() => Promise.resolve()),
}));
vi.mock("../notes/notes-store", () => ({
  useNotes: { getState: vi.fn() },
  isDirty: (n: { text: string; savedText: string }) => n.text !== n.savedText,
}));
vi.mock("../projects/workspace/workspace-store", () => ({ useWorkspace: { getState: vi.fn() } }));

const INITIAL = useUpdate.getState();
const order: string[] = [];
let note: Record<string, unknown> | null = null;
const flush = vi.fn(async () => void order.push("flush"));
const persistNow = vi.fn(() => void order.push("persist"));
const hasDrafts = vi.fn(() => false);

function info(kind: "dev" | "appimage" | "windows" | "package") {
  vi.mocked(api.getUpdateInfo).mockResolvedValue({ version: "0.1.0", kind });
}

function pluginUpdate(version: string, download = vi.fn(async (_cb?: (e: unknown) => void) => void order.push("download"))) {
  const install = vi.fn(async () => void order.push("install"));
  vi.mocked(api.checkUpdate).mockResolvedValue({ version, download, install } as never);
  return download;
}

beforeEach(() => {
  vi.clearAllMocks();
  order.length = 0;
  hasDrafts.mockReturnValue(false);
  useUpdate.setState(INITIAL, true);
  note = null;
  vi.mocked(useNotes.getState).mockImplementation(() => ({ flush, note }) as never);
  vi.mocked(useWorkspace.getState).mockReturnValue({ persistNow, hasDrafts } as never);
});

test("dev : aucune vérification", async () => {
  info("dev");
  await useUpdate.getState().check(false);
  expect(api.checkUpdate).not.toHaveBeenCalled();
  expect(api.getLatestVersion).not.toHaveBeenCalled();
  expect(useUpdate.getState().available).toBeNull();
});

test("appimage : nouvelle version trouvée par le plugin", async () => {
  info("appimage");
  pluginUpdate("0.2.0");
  await useUpdate.getState().check(false);
  expect(useUpdate.getState().available).toBe("0.2.0");
  expect(api.getLatestVersion).not.toHaveBeenCalled();
});

test("paquet : version égale (avec v) → rien", async () => {
  info("package");
  vi.mocked(api.getLatestVersion).mockResolvedValue("v0.1.0");
  await useUpdate.getState().check(false);
  expect(useUpdate.getState().available).toBeNull();
  expect(api.checkUpdate).not.toHaveBeenCalled();
});

test("paquet : nouvelle version", async () => {
  info("package");
  vi.mocked(api.getLatestVersion).mockResolvedValue("0.3.0");
  await useUpdate.getState().check(true);
  expect(useUpdate.getState().available).toBe("0.3.0");
  expect(useUpdate.getState().manual).toBeNull();
});

test("hors ligne, vérification automatique : silencieuse", async () => {
  info("package");
  vi.mocked(api.getLatestVersion).mockRejectedValue("réseau");
  await useUpdate.getState().check(false);
  expect(useUpdate.getState().manual).toBeNull();
  expect(useUpdate.getState().error).toBeNull();
});

test("hors ligne, vérification manuelle : échec signalé", async () => {
  info("windows");
  vi.mocked(api.checkUpdate).mockRejectedValue("réseau");
  await useUpdate.getState().check(true);
  expect(useUpdate.getState().manual).toBe("failed");
  expect(useUpdate.getState().error).toBeNull();
});

test("manuel, déjà à jour", async () => {
  info("windows");
  vi.mocked(api.checkUpdate).mockResolvedValue(null);
  await useUpdate.getState().check(true);
  expect(useUpdate.getState().manual).toBe("uptodate");
});

test("install : notes enregistrées avant le téléchargement, puis relance", async () => {
  info("appimage");
  pluginUpdate("0.2.0");
  await useUpdate.getState().check(false);
  await useUpdate.getState().install();
  expect(order).toEqual(["flush", "persist", "download", "flush", "persist", "install"]);
  expect(api.relaunch).toHaveBeenCalled();
});

test("install : un brouillon de projet demande confirmation", async () => {
  info("appimage");
  const download = pluginUpdate("0.2.0");
  hasDrafts.mockReturnValue(true);
  await useUpdate.getState().check(false);
  await useUpdate.getState().install();
  expect(useUpdate.getState().phase).toBe("confirm");
  expect(useUpdate.getState().confirm).toBe("drafts");
  expect(download).not.toHaveBeenCalled();
  await useUpdate.getState().install(true);
  expect(download).toHaveBeenCalled();
  expect(api.relaunch).toHaveBeenCalled();
});

test("install : progression du téléchargement", async () => {
  info("appimage");
  let seen: number | null = null;
  pluginUpdate(
    "0.2.0",
    vi.fn(async (cb?: (e: unknown) => void) => {
      cb?.({ event: "Started", data: { contentLength: 200 } });
      cb?.({ event: "Progress", data: { chunkLength: 84 } });
      seen = useUpdate.getState().progress;
    }),
  );
  await useUpdate.getState().check(false);
  await useUpdate.getState().install();
  expect(seen).toBe(42);
});

test("install : échec affiché", async () => {
  info("appimage");
  pluginUpdate("0.2.0", vi.fn(() => Promise.reject(new Error("signature invalide"))));
  await useUpdate.getState().check(false);
  await useUpdate.getState().install();
  expect(useUpdate.getState().phase).toBe("error");
  expect(useUpdate.getState().error).toBe("signature invalide");
  expect(api.relaunch).not.toHaveBeenCalled();
});

test("install : note impossible à enregistrer (conflit) → confirmation", async () => {
  info("appimage");
  const download = pluginUpdate("0.2.0");
  note = { text: "b", savedText: "a", saving: false, conflict: true, error: null };
  await useUpdate.getState().check(false);
  await useUpdate.getState().install();
  expect(useUpdate.getState().phase).toBe("confirm");
  expect(useUpdate.getState().confirm).toBe("note");
  expect(download).not.toHaveBeenCalled();
});

test("install : attend la fin d'un enregistrement de note en cours", async () => {
  info("appimage");
  pluginUpdate("0.2.0");
  note = { text: "a", savedText: "a", saving: true, conflict: false, error: null };
  setTimeout(() => (note = { ...note!, saving: false }), 80);
  await useUpdate.getState().check(false);
  await useUpdate.getState().install();
  expect(order.indexOf("download")).toBeGreaterThan(-1);
  expect(useUpdate.getState().phase).not.toBe("confirm");
});

test("install : double clic → un seul téléchargement", async () => {
  info("appimage");
  const download = pluginUpdate("0.2.0");
  await useUpdate.getState().check(false);
  await Promise.all([useUpdate.getState().install(), useUpdate.getState().install()]);
  expect(download).toHaveBeenCalledTimes(1);
});

import { openUrl } from "@tauri-apps/plugin-opener";
import { beforeEach, expect, test, vi } from "vitest";
import { useShell } from "../../app/shell-store";
import { useBrowser } from "../../browser/browser-store";
import { search } from "../engine";
import type { PaletteContext } from "../types";
import { bookmarksProvider } from "./bookmarks";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn(() => Promise.resolve()) }));

const ctx = {
  auth: { status: "ready", user: { uid: "u1", email: null, displayName: null, providers: [] }, googleConnected: false },
  machine: null,
  notes: { status: "ready", paths: [] },
  projects: [],
  bookmarks: [{ id: "b1", title: "Doc Rust", url: "https://doc.rust-lang.org/", createdAt: 1 }],
} as PaletteContext;
const open = vi.fn(async (_input: string) => {});
const writeText = vi.fn(() => Promise.resolve());

beforeEach(() => {
  vi.clearAllMocks();
  useShell.setState({ section: "home", query: "" });
  useBrowser.setState({ open });
  Object.assign(navigator, { clipboard: { writeText } });
});

const found = (q: string) =>
  search(q, [bookmarksProvider], ctx, {}, 0).groups.flatMap((g) => g.items.map((i) => `${g.title}:${i.id}`));

test("trouvé par le titre et par l'adresse, dans le groupe Favoris", () => {
  expect(found("rust")).toEqual(["Favoris:bookmark:b1"]);
  expect(found("doc.rust-lang")).toEqual(["Favoris:bookmark:b1"]);
});

test("ouvrir dans Quartz, dans le navigateur système, copier l'adresse", async () => {
  const [item] = bookmarksProvider.items!(ctx);
  expect(item.subtitle).toBe("doc.rust-lang.org");
  await item.primary.run();
  expect(useShell.getState().section).toBe("browser");
  expect(open).toHaveBeenCalledWith("https://doc.rust-lang.org/");
  await item.secondary![0].run();
  expect(openUrl).toHaveBeenCalledWith("https://doc.rust-lang.org/");
  expect(item.secondary![1]).toMatchObject({ label: "Copier l'adresse", keepQuery: true, feedback: "Copié" });
  await item.secondary![1].run();
  expect(writeText).toHaveBeenCalledWith("https://doc.rust-lang.org/");
});

test("sans favori : rien", () => {
  expect(bookmarksProvider.items!({ ...ctx, bookmarks: [] })).toEqual([]);
});

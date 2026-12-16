import { beforeEach, expect, test, vi } from "vitest";
import { useShell } from "../app/shell-store";
import { executeItem, PaletteError } from "./execute";
import { usePalette } from "./palette-store";
import type { PaletteItem } from "./types";

const item = (run: () => Promise<void>): PaletteItem => ({
  id: "x",
  title: "X",
  icon: (() => null) as never,
  color: "",
  volatile: true,
  primary: { label: "Go", run },
});

beforeEach(() => {
  useShell.setState({ query: "e maths" });
  usePalette.setState({ flash: null });
});

test("executeItem : PaletteError affiche son message et garde la saisie", async () => {
  const it = item(() => Promise.reject(new PaletteError("Non créé : Hors ligne")));
  vi.spyOn(console, "error").mockImplementation(() => {});
  await executeItem(it, it.primary);
  expect(usePalette.getState().flash).toBe("Non créé : Hors ligne");
  expect(useShell.getState().query).toBe("e maths");
});

test("executeItem : autre erreur → Échec de l'action", async () => {
  const it = item(() => Promise.reject(new Error("boum")));
  vi.spyOn(console, "error").mockImplementation(() => {});
  await executeItem(it, it.primary);
  expect(usePalette.getState().flash).toBe("Échec de l'action");
});

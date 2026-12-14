import { expect, test } from "vitest";
import { SECTIONS, getSection } from "./sections";

test("les sections ont l'ordre et les couleurs de la spec", () => {
  expect(SECTIONS.map((s) => s.id)).toEqual(["home", "notes", "agenda", "projects", "browser", "settings"]);
  expect(getSection("home").color).toBe("var(--q-accent)");
  expect(getSection("notes").color).toBe("#E8B75A");
  expect(getSection("agenda").color).toBe("#A98BE0");
  expect(getSection("projects").color).toBe("#E8A3B8");
  expect(getSection("browser").color).toBe("#8FCBA6");
  expect(getSection("settings").placement).toBe("bottom");
});

test("aucun libellé ne contient d'emoji", () => {
  for (const s of SECTIONS) expect(s.label).not.toMatch(/\p{Extended_Pictographic}/u);
});

import { expect, test, vi } from "vitest";
import { applyAccent, DEFAULT_ACCOUNT_SETTINGS, parseAccountSettings } from "./account-settings";

vi.mock("./firebase", () => ({ getFirebase: vi.fn(() => null) }));

test("document absent → défaut", () => expect(parseAccountSettings(undefined)).toEqual(DEFAULT_ACCOUNT_SETTINGS));

test("accent inconnu → défaut", () => expect(parseAccountSettings({ accent: "vert" }).accent).toBe("quartz"));

test("accent valide conservé, champ inconnu ignoré", () =>
  expect(parseAccountSettings({ accent: "citrine", foo: 1 })).toEqual({
    accent: "citrine",
    hiddenCalendars: [],
    hiddenTaskLists: [],
  }));

test("listes masquées : absentes → []", () =>
  expect(parseAccountSettings({ accent: "citrine" })).toEqual({
    accent: "citrine",
    hiddenCalendars: [],
    hiddenTaskLists: [],
  }));

test("listes masquées : invalides nettoyées", () =>
  expect(parseAccountSettings({ hiddenCalendars: ["a", 3, "b"], hiddenTaskLists: "x" })).toMatchObject({
    hiddenCalendars: ["a", "b"],
    hiddenTaskLists: [],
  }));

test("applyAccent pose --q-accent", () => {
  applyAccent("amethyste");
  expect(document.documentElement.style.getPropertyValue("--q-accent")).toBe("#A98BE0");
});

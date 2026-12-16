import { expect, test } from "vitest";
import { useShell } from "./shell-store";

test("la section par défaut est home", () => {
  expect(useShell.getState().section).toBe("home");
});

test("seule la section est persistée", () => {
  useShell.getState().setSection("agenda");
  useShell.getState().setQuery("abc");
  expect(JSON.parse(localStorage.getItem("quartz.shell")!).state).toEqual({ section: "agenda" });
});

test("openSettings ouvre les Paramètres avec une cible non persistée", () => {
  useShell.getState().openSettings("chemins");
  expect(useShell.getState()).toMatchObject({ section: "settings", settingsTarget: "chemins" });
  expect(JSON.parse(localStorage.getItem("quartz.shell")!).state).toEqual({ section: "settings" });
  useShell.getState().clearSettingsTarget();
  expect(useShell.getState().settingsTarget).toBeNull();
});

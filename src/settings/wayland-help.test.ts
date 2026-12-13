import { expect, test } from "vitest";
import { waylandHelp } from "./wayland-help";

test("Hyprland : bind, règle et démarrage", () => {
  const h = waylandHelp("hyprland");
  expect(h.snippet).toContain("quartz --toggle");
  expect(h.snippet).toContain("quartz-overlay");
  expect(h.snippet).toContain("quartz --hidden");
});

test("GNOME : étapes sans snippet", () => {
  const h = waylandHelp("gnome");
  expect(h.snippet).toBeNull();
  expect(h.steps.join(" ")).toContain("quartz --toggle");
});

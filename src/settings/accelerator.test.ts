import { expect, test } from "vitest";
import { formatShortcut, toAccelerator } from "./accelerator";

const ev = (o: Partial<Record<"ctrlKey" | "altKey" | "shiftKey" | "metaKey", boolean>>, code: string) => ({
  ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...o, code, key: "",
});

test("combinaison complète dans l'ordre", () =>
  expect(toAccelerator(ev({ ctrlKey: true, shiftKey: true, metaKey: true }, "Space"))).toBe("Ctrl+Shift+Super+Space"));
test("sans modificateur", () => expect(toAccelerator(ev({}, "KeyK"))).toBeNull());
test("modificateur seul", () => expect(toAccelerator(ev({ ctrlKey: true }, "ControlLeft"))).toBeNull());
test("affichage lisible", () => expect(formatShortcut("Ctrl+Alt+KeyK")).toBe("Ctrl + Alt + K"));

test("AZERTY : la lettre vient de la touche tapée, pas de sa position", () =>
  expect(toAccelerator({ ...ev({ ctrlKey: true, altKey: true }, "KeyQ"), key: "a" })).toBe("Ctrl+Alt+KeyA"));
test("Shift seul ne suffit pas", () => expect(toAccelerator(ev({ shiftKey: true }, "KeyK"))).toBeNull());

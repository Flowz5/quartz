import { expect, test } from "vitest";
import { noteFileName, validateName } from "./names";

test("nom de fichier", () => {
  expect(noteFileName("  Idée  ")).toBe("Idée.md");
  expect(noteFileName("Note.md")).toBe("Note.md");
  expect(noteFileName("Note.MD")).toBe("Note.MD");
});

test("noms refusés", () => {
  for (const n of ["", "   ", "a/b", "a\\b", "a:b", "x?", "a*b", 'a"b', "a<b", "a>b", "a|b", ".cache"]) {
    expect(validateName(n, []), n).not.toBeNull();
  }
  expect(validateName("Idée", ["idée.md"])).toBe("Ce nom existe déjà");
  expect(validateName("Idée", ["Autre.md"])).toBeNull();
});

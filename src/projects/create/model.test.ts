import { expect, test } from "vitest";
import { STEPS, TEMPLATES, gitignoreFor, nameError, readmeFor } from "./model";

test("nameError", () => {
  for (const ok of ["mon-outil", "a.b_c", "Quartz2"]) expect(nameError(ok)).toBeNull();
  for (const bad of ["", "mon outil", "é", ".cache", "a/b", "x".repeat(101)]) expect(nameError(bad)).toBe("Lettres, chiffres, - _ . seulement");
});

test("gitignoreFor", () => {
  const tauri = gitignoreFor("tauri");
  for (const line of ["node_modules/", "src-tauri/target/", ".env", "!.env.example"]) expect(tauri.split("\n")).toContain(line);
  expect(gitignoreFor("none").split("\n")).toContain(".env");
  expect(gitignoreFor("none")).not.toContain("node_modules/");
  expect(gitignoreFor("rust").split("\n")).toContain("target/");
  expect(gitignoreFor("python").split("\n")).toContain("__pycache__/");
  expect(gitignoreFor("node").endsWith("\n")).toBe(true);
});

test("readmeFor", () => {
  expect(readmeFor("x", "")).toBe("# x\n");
  expect(readmeFor("x", " Outil ")).toBe("# x\n\nOutil\n");
});

test("modèles et étapes dans l'ordre", () => {
  expect(TEMPLATES.map((t) => t.label)).toEqual(["Node/TypeScript", "Rust", "Python", "Tauri", "Aucun"]);
  expect(STEPS.map((s) => s.label)).toEqual(["Dossier", "Dépôt Git local", "Dépôt GitHub", "Branches main et develop", "Dossier de notes", "Ajout à la liste"]);
});

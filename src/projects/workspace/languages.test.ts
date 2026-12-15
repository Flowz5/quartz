import { expect, test } from "vitest";
import { languageFor, languageLabel, loadLanguage } from "./languages";

test.each([
  ["src/App.tsx", "tsx"],
  ["a/b.TS", "typescript"],
  ["x.mjs", "javascript"],
  ["y.cjs", "javascript"],
  ["c.jsx", "jsx"],
  ["main.py", "python"],
  ["lib.rs", "rust"],
  ["package.json", "json"],
  ["index.htm", "html"],
  ["theme.css", "css"],
  ["Cargo.toml", "toml"],
  [".github/workflows/ci.yml", "yaml"],
  ["a.yaml", "yaml"],
  ["run.sh", "shell"],
  ["x.zsh", "shell"],
  ["README.md", "markdown"],
  ["Makefile", "text"],
  ["LICENSE", "text"],
  [".gitignore", "text"],
])("languageFor(%s)", (p, id) => expect(languageFor(p)).toBe(id));

test("libellés", () => {
  expect(languageLabel("typescript")).toBe("TypeScript");
  expect(languageLabel("tsx")).toBe("TypeScript (JSX)");
  expect(languageLabel("text")).toBe("Texte");
});

test("chargement à la demande", async () => {
  expect(await loadLanguage("rust")).not.toBeNull();
  expect(await loadLanguage("toml")).not.toBeNull();
  expect(await loadLanguage("text")).toBeNull();
});

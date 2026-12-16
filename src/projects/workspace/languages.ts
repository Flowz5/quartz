import { css } from "@codemirror/lang-css";
import { html } from "@codemirror/lang-html";
import { javascript } from "@codemirror/lang-javascript";
import { markdown } from "@codemirror/lang-markdown";
import { StreamLanguage } from "@codemirror/language";
import type { Extension } from "@codemirror/state";

export type LanguageId =
  | "javascript"
  | "jsx"
  | "typescript"
  | "tsx"
  | "python"
  | "rust"
  | "json"
  | "html"
  | "css"
  | "markdown"
  | "toml"
  | "yaml"
  | "shell"
  | "text";

const BY_EXTENSION: Record<string, LanguageId> = {
  js: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  jsx: "jsx",
  ts: "typescript",
  mts: "typescript",
  cts: "typescript",
  tsx: "tsx",
  py: "python",
  rs: "rust",
  json: "json",
  html: "html",
  htm: "html",
  css: "css",
  md: "markdown",
  toml: "toml",
  yml: "yaml",
  yaml: "yaml",
  sh: "shell",
  bash: "shell",
  zsh: "shell",
};

const LABELS: Record<LanguageId, string> = {
  javascript: "JavaScript",
  jsx: "JavaScript (JSX)",
  typescript: "TypeScript",
  tsx: "TypeScript (JSX)",
  python: "Python",
  rust: "Rust",
  json: "JSON",
  html: "HTML",
  css: "CSS",
  markdown: "Markdown",
  toml: "TOML",
  yaml: "YAML",
  shell: "Shell",
  text: "Texte",
};

/** Langage d'après l'extension du fichier (sans casse) ; `text` sinon. */
export function languageFor(path: string): LanguageId {
  const name = path.slice(path.lastIndexOf("/") + 1);
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return "text";
  return BY_EXTENSION[name.slice(dot + 1).toLowerCase()] ?? "text";
}

export const languageLabel = (id: LanguageId) => LABELS[id];

// Markdown, HTML, CSS et JS sont déjà dans le bundle principal (éditeur de notes) : importés
// directement. Les autres langages sont chargés à la première demande.
async function legacy(mode: "toml" | "yaml" | "shell"): Promise<Extension> {
  if (mode === "toml") return StreamLanguage.define((await import("@codemirror/legacy-modes/mode/toml")).toml);
  if (mode === "yaml") return StreamLanguage.define((await import("@codemirror/legacy-modes/mode/yaml")).yaml);
  return StreamLanguage.define((await import("@codemirror/legacy-modes/mode/shell")).shell);
}

const LOADERS: Record<Exclude<LanguageId, "text">, () => Promise<Extension>> = {
  javascript: async () => javascript(),
  jsx: async () => javascript({ jsx: true }),
  typescript: async () => javascript({ typescript: true }),
  tsx: async () => javascript({ typescript: true, jsx: true }),
  python: async () => (await import("@codemirror/lang-python")).python(),
  rust: async () => (await import("@codemirror/lang-rust")).rust(),
  json: async () => (await import("@codemirror/lang-json")).json(),
  html: async () => html(),
  css: async () => css(),
  markdown: async () => markdown(),
  toml: () => legacy("toml"),
  yaml: () => legacy("yaml"),
  shell: () => legacy("shell"),
};

const cache = new Map<LanguageId, Promise<Extension>>();

/** Extension CodeMirror du langage, chargée à la première demande ; `null` pour du texte brut. */
export async function loadLanguage(id: LanguageId): Promise<Extension | null> {
  if (id === "text") return null;
  let loading = cache.get(id);
  if (!loading) {
    loading = LOADERS[id]();
    cache.set(id, loading);
  }
  return loading;
}

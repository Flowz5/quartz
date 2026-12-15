export type Template = "node" | "rust" | "python" | "tauri" | "none";

export const TEMPLATES: { id: Template; label: string }[] = [
  { id: "node", label: "Node/TypeScript" },
  { id: "rust", label: "Rust" },
  { id: "python", label: "Python" },
  { id: "tauri", label: "Tauri" },
  { id: "none", label: "Aucun" },
];

export type StepId = "dir" | "git" | "github" | "push" | "notes" | "list";

export const STEPS: { id: StepId; label: string }[] = [
  { id: "dir", label: "Dossier" },
  { id: "git", label: "Dépôt Git local" },
  { id: "github", label: "Dépôt GitHub" },
  { id: "push", label: "Branches main et develop" },
  { id: "notes", label: "Dossier de notes" },
  { id: "list", label: "Ajout à la liste" },
];

/** Règles de GitHub pour un nom de dépôt (le dossier porte le même nom). */
export function nameError(name: string): string | null {
  return /^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,99}$/.test(name) ? null : "Lettres, chiffres, - _ . seulement";
}

const COMMON = [".env", ".env.*", "!.env.example", ".DS_Store", "Thumbs.db", ".idea/", ".vscode/", "!.vscode/extensions.json", "*.log"];
const NODE = ["node_modules/", "dist/", "build/", "coverage/", "*.tsbuildinfo", ".vite/"];
const BY_TEMPLATE: Record<Template, string[]> = {
  node: NODE,
  rust: ["target/"],
  python: ["__pycache__/", "*.py[cod]", ".venv/", "venv/", ".pytest_cache/", ".mypy_cache/", "dist/", "build/", "*.egg-info/"],
  tauri: [...NODE, "src-tauri/target/", "src-tauri/gen/schemas/"],
  none: [],
};

/** `.gitignore` du modèle : partie commune puis lignes propres au modèle. */
export function gitignoreFor(template: Template): string {
  const extra = BY_TEMPLATE[template];
  return [...COMMON, ...(extra.length ? ["", ...extra] : [])].join("\n") + "\n";
}

export function readmeFor(name: string, description: string): string {
  const d = description.trim();
  return d ? `# ${name}\n\n${d}\n` : `# ${name}\n`;
}

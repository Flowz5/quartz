import { fuzzyMatch } from "../../palette/fuzzy";

export interface StoredDraft {
  text: string;
  baseHash: string;
  crlf: boolean;
  bom: boolean;
}

export interface StoredTab {
  path: string;
  draft?: StoredDraft;
}

/** État local d'un projet (`localStorage`, clé `quartz.project.<id>`). */
export interface StoredWorkspace {
  tabs: StoredTab[];
  active: string | null;
  expanded: string[];
  recent: string[];
}

const RECENT_MAX = 10;

const baseName = (path: string) => path.slice(path.lastIndexOf("/") + 1);

/** Nom affiché de chaque onglet : le nom du fichier, ou le chemin complet s'il est ambigu. */
export function tabLabels(paths: string[]): Record<string, string> {
  const count = new Map<string, number>();
  for (const p of paths) count.set(baseName(p), (count.get(baseName(p)) ?? 0) + 1);
  return Object.fromEntries(paths.map((p) => [p, (count.get(baseName(p)) ?? 0) > 1 ? p : baseName(p)]));
}

/** Meilleurs chemins pour une saisie (recherche floue) ; à égalité, le plus court d'abord. */
export function searchFiles(query: string, files: string[], limit = 50): { path: string; positions: number[] }[] {
  if (query.trim() === "") return [];
  const scored: { path: string; positions: number[]; score: number }[] = [];
  for (const path of files) {
    const m = fuzzyMatch(query, path);
    if (m) scored.push({ path, positions: m.positions, score: m.score });
  }
  scored.sort((a, b) => b.score - a.score || a.path.length - b.path.length || a.path.localeCompare(b.path));
  return scored.slice(0, limit).map(({ path, positions }) => ({ path, positions }));
}

export function pushRecent(recent: string[], path: string): string[] {
  return [path, ...recent.filter((p) => p !== path)].slice(0, RECENT_MAX);
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

function draftOf(v: unknown): StoredDraft | undefined {
  const d = v as Partial<StoredDraft> | null;
  if (!d || typeof d.text !== "string" || typeof d.baseHash !== "string") return undefined;
  return { text: d.text, baseHash: d.baseHash, crlf: d.crlf === true, bom: d.bom === true };
}

export function parseStoredWorkspace(json: string | null): StoredWorkspace {
  let data: Record<string, unknown> = {};
  try {
    const parsed: unknown = json ? JSON.parse(json) : {};
    if (parsed && typeof parsed === "object") data = parsed as Record<string, unknown>;
  } catch {
    // Illisible : on repart de zéro.
  }
  const tabs = (Array.isArray(data.tabs) ? data.tabs : []).flatMap((t): StoredTab[] => {
    if (!t || typeof t.path !== "string") return [];
    const draft = draftOf(t.draft);
    return [draft ? { path: t.path, draft } : { path: t.path }];
  });
  return {
    tabs,
    active: typeof data.active === "string" ? data.active : null,
    expanded: strings(data.expanded),
    recent: strings(data.recent),
  };
}

/** Fichier que l'éditeur n'ouvre pas : non UTF-8 ou trop gros. */
export function isBinaryError(e: unknown): boolean {
  const code = (e as { code?: unknown } | null)?.code;
  return code === "not-utf8" || code === "too-large";
}

/** Notes Markdown sous le dossier de notes du projet (récursif), triées par chemin. */
export function notesOf(entries: { path: string; dir: boolean }[], notesDir: string): string[] {
  const prefix = `${notesDir.replace(/\/+$/, "")}/`;
  return entries
    .filter((e) => !e.dir && e.path.startsWith(prefix) && e.path.toLowerCase().endsWith(".md"))
    .map((e) => e.path)
    .sort((a, b) => a.localeCompare(b));
}

/** Dossiers (ancêtres) qui contiennent au moins un fichier avec un état Git. */
export function dirsWithChanges(changes: Record<string, unknown>): Set<string> {
  const dirs = new Set<string>();
  for (const path of Object.keys(changes)) {
    let i = path.lastIndexOf("/");
    while (i > 0) {
      const dir = path.slice(0, i);
      if (dirs.has(dir)) break;
      dirs.add(dir);
      i = dir.lastIndexOf("/");
    }
  }
  return dirs;
}

/** Projets : logique pure (dépôts GitHub, clones locaux, documents Firestore). */

export interface Project {
  id: string;
  name: string;
  /** `owner/nom` en minuscules, ou null pour un projet sans dépôt GitHub. */
  repo: string | null;
  /** Dossier de notes, relatif à la vault. */
  notesDir: string;
}

export interface Repo {
  /** `owner/nom` en minuscules : clé de comparaison. */
  fullName: string;
  /** `Owner/Nom` tel que GitHub l'écrit. */
  displayName: string;
  name: string;
  private: boolean;
  archived: boolean;
  cloneUrl: string;
  htmlUrl: string;
}

export interface ScannedRepo {
  path: string;
  remote: string | null;
}

export type RepoStatus =
  | { kind: "added" }
  | { kind: "cloned"; path: string }
  | { kind: "several"; paths: string[] }
  | { kind: "missing" };

const GITHUB_REMOTE = /^(?:https?:\/\/(?:[^@/]+@)?github\.com\/|ssh:\/\/git@github\.com\/|git@github\.com:)([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/i;

/** `owner/nom` en minuscules si l'URL `origin` pointe vers github.com, sinon null. */
export function repoFromRemote(url: string | null): string | null {
  const m = url?.trim().match(GITHUB_REMOTE);
  return m ? `${m[1]}/${m[2]}`.toLowerCase() : null;
}

export const notesDirFor = (name: string) => `Projets/${name}`;

const text = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);

/** Document Firestore → projet ; sans nom, le document est ignoré. */
export function parseProject(id: string, data: unknown): Project | null {
  const d = (typeof data === "object" && data !== null ? data : {}) as Record<string, unknown>;
  const name = text(d.name);
  if (!name) return null;
  const repo = text(d.repo);
  return { id, name, repo: repo ? repo.toLowerCase() : null, notesDir: text(d.notesDir) ?? notesDirFor(name) };
}

/** Réponse de `GET /user/repos`. */
export function parseRepos(json: unknown): Repo[] {
  if (!Array.isArray(json)) return [];
  return json.flatMap((r): Repo[] => {
    const full = text(r?.full_name);
    const name = text(r?.name);
    if (!full || !name) return [];
    return [
      {
        fullName: full.toLowerCase(),
        displayName: full,
        name,
        private: r.private === true,
        archived: r.archived === true,
        cloneUrl: text(r.clone_url) ?? `https://github.com/${full}.git`,
        htmlUrl: text(r.html_url) ?? `https://github.com/${full}`,
      },
    ];
  });
}

/** Dépôt GitHub → chemins des clones trouvés sur la machine. */
export function clonesByRepo(scanned: ScannedRepo[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const s of scanned) {
    const repo = repoFromRemote(s.remote);
    if (repo) map.set(repo, [...(map.get(repo) ?? []), s.path]);
  }
  return map;
}

export function repoStatus(repo: Repo, projects: Project[], clones: Map<string, string[]>): RepoStatus {
  if (projects.some((p) => p.repo === repo.fullName)) return { kind: "added" };
  const paths = clones.get(repo.fullName) ?? [];
  if (paths.length === 1) return { kind: "cloned", path: paths[0] };
  if (paths.length > 1) return { kind: "several", paths };
  return { kind: "missing" };
}

/** Projets sans dossier valide sur cette machine et dont le dépôt a **un seul** clone : id → chemin. */
export function assignMissing(
  projects: Project[],
  paths: Record<string, string>,
  existing: Set<string>,
  clones: Map<string, string[]>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of projects) {
    const current = paths[p.id];
    if (!p.repo || (current && existing.has(current))) continue;
    const found = clones.get(p.repo) ?? [];
    if (found.length === 1) out[p.id] = found[0];
  }
  return out;
}

/** Chemin affiché, avec `~` pour le dossier personnel. */
export function shortPath(path: string, home: string | null): string {
  const h = home?.replace(/[/\\]+$/, "");
  if (!h) return path;
  if (path === h) return "~";
  return path.startsWith(`${h}/`) || path.startsWith(`${h}\\`) ? `~${path.slice(h.length)}` : path;
}

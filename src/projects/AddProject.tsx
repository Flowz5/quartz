import { ChevronLeft, FolderOpen, FolderPlus } from "lucide-react";
import { useMemo, useState } from "react";
import { useShell } from "../app/shell-store";
import { useCardKeys } from "../app/use-card-keys";
import { BUTTON } from "../settings/ShortcutField";
import { useGithub } from "./github-store";
import { notesDirFor, repoStatus, shortPath, type Repo } from "./model";
import { useProjects } from "./projects-store";
import { ROSE, useHome } from "./ui";

const INPUT = "rounded-md border border-q-border bg-q-surface px-2 py-1 text-sm text-q-text outline-none focus:border-q-accent";

/** Projet à confirmer : un dossier déjà là, ou un dépôt à cloner. */
interface Draft {
  path: string | null;
  repo: Repo | null;
  repoName: string | null;
  name: string;
  notesDir: string;
}

function Confirm({ draft, onChange, onCancel }: { draft: Draft; onChange(d: Draft): void; onCancel(): void }) {
  const { confirmAdd, cloneAndAdd } = useProjects.getState();

  function setName(name: string) {
    // Le dossier de notes suit le nom tant qu'il n'a pas été modifié à la main.
    const notesDir = draft.notesDir === notesDirFor(draft.name) ? notesDirFor(name) : draft.notesDir;
    onChange({ ...draft, name, notesDir });
  }

  function submit() {
    if (!draft.name.trim() || !draft.notesDir.trim()) return;
    onCancel();
    if (draft.path) void confirmAdd({ path: draft.path, repo: draft.repoName, name: draft.name, notesDir: draft.notesDir });
    else if (draft.repo) void cloneAndAdd(draft.repo, draft.name, draft.notesDir);
  }

  return (
    <form
      className="flex flex-wrap items-end gap-3 border-b border-q-border bg-q-surface-2/60 px-4 py-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <label className="flex flex-col gap-1 text-xs text-q-text-2">
        Nom
        <input aria-label="Nom" autoFocus className={INPUT} value={draft.name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="flex flex-col gap-1 text-xs text-q-text-2">
        Dossier de notes
        <input
          aria-label="Dossier de notes"
          className={INPUT}
          value={draft.notesDir}
          onChange={(e) => onChange({ ...draft, notesDir: e.target.value })}
        />
      </label>
      <button type="submit" aria-label="Confirmer l'ajout" className={BUTTON}>
        {draft.path ? "Ajouter" : "Cloner et ajouter"}
      </button>
      <button type="button" className={BUTTON} onClick={onCancel}>
        Annuler
      </button>
    </form>
  );
}

function RepoRow({ repo, onPick }: { repo: Repo; onPick(d: Draft): void }) {
  const projects = useProjects((s) => s.projects);
  const clones = useProjects((s) => s.clones);
  const busy = useProjects((s) => s.busy[repo.fullName]);
  const home = useHome();
  const draft = (path: string | null): Draft => ({
    path,
    repo,
    repoName: repo.fullName,
    name: repo.name,
    notesDir: notesDirFor(repo.name),
  });

  let action;
  if (busy) {
    action = <span className="text-xs text-q-text-2">Clonage…</span>;
  } else if (!clones) {
    action = <span className="text-xs text-q-text-2">Recherche des clones…</span>;
  } else {
    const status = repoStatus(repo, projects, clones);
    if (status.kind === "added") action = <span className="text-xs text-q-text-2">déjà dans la liste</span>;
    else if (status.kind === "cloned") {
      action = (
        <>
          <span className="truncate text-xs text-q-text-2">cloné : {shortPath(status.path, home)}</span>
          <button type="button" className={BUTTON} onClick={() => onPick(draft(status.path))}>
            Ajouter
          </button>
        </>
      );
    } else if (status.kind === "several") {
      action = (
        <>
          <span className="text-xs text-q-text-2">plusieurs clones trouvés</span>
          {status.paths.map((path) => (
            <button key={path} type="button" className={BUTTON} onClick={() => onPick(draft(path))}>
              {shortPath(path, home)}
            </button>
          ))}
        </>
      );
    } else {
      action = (
        <>
          <span className="text-xs text-q-text-2">non cloné</span>
          <button type="button" className={BUTTON} onClick={() => onPick(draft(null))}>
            Cloner et ajouter
          </button>
        </>
      );
    }
  }

  return (
    <li className={`flex items-center gap-3 rounded-md px-3 py-1.5 ${repo.archived ? "opacity-50" : ""}`}>
      <span className="min-w-0 flex-1 truncate text-sm text-q-text">{repo.displayName}</span>
      {repo.private && <span className="rounded border border-q-border px-1.5 text-[11px] text-q-text-2">privé</span>}
      <div className="flex shrink-0 items-center gap-2">{action}</div>
    </li>
  );
}

export function AddProject() {
  const repos = useProjects((s) => s.repos);
  const reposError = useProjects((s) => s.reposError);
  const error = useProjects((s) => s.error);
  const connected = useGithub((s) => s.connected);
  const [filter, setFilter] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);

  useCardKeys(() => (draft ? setDraft(null) : useProjects.getState().back()));

  const shown = useMemo(() => {
    const f = filter.trim().toLowerCase();
    return (repos ?? []).filter((r) => r.fullName.includes(f));
  }, [repos, filter]);

  async function fromFolder() {
    const picked = await useProjects.getState().addFromFolder();
    if (picked) setDraft({ path: picked.path, repo: null, repoName: picked.repo, name: picked.name, notesDir: notesDirFor(picked.name) });
  }

  const needsGithub = !connected || reposError === "reconnect";
  let list;
  if (needsGithub) {
    list = (
      <div className="flex flex-col items-start gap-2 p-4 text-sm text-q-text-2">
        Connecte GitHub pour voir tes dépôts
        <button type="button" className={BUTTON} onClick={() => useShell.getState().openSettings("comptes")}>
          Connecter GitHub
        </button>
      </div>
    );
  } else if (reposError) {
    list = <p className="p-4 text-sm text-q-text-2">Dépôts GitHub indisponibles : {reposError}</p>;
  } else if (!repos) {
    list = <p className="p-4 text-sm text-q-text-2">Chargement des dépôts…</p>;
  } else {
    list = (
      <ul className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-auto p-2">
        {shown.map((r) => (
          <RepoRow key={r.fullName} repo={r} onPick={setDraft} />
        ))}
        {shown.length === 0 && <li className="px-3 py-2 text-sm text-q-text-2">Aucun dépôt.</li>}
      </ul>
    );
  }

  return (
    <section aria-label="Ajouter un projet" className="flex min-h-0 flex-1 flex-col">
      <header className="flex items-center gap-2 border-b border-q-border px-4 py-2">
        <button type="button" className={`${BUTTON} flex items-center gap-1`} onClick={() => useProjects.getState().back()}>
          <ChevronLeft size={14} />
          Projets
        </button>
        <h1 className="flex-1 text-base font-semibold" style={{ color: ROSE }}>
          Ajouter un projet
        </h1>
      </header>
      {draft && <Confirm draft={draft} onChange={setDraft} onCancel={() => setDraft(null)} />}
      {error && (
        <p role="alert" className="px-4 pt-2 text-sm" style={{ color: ROSE }}>
          {error}
        </p>
      )}
      {!needsGithub && (
        <div className="px-4 pt-3">
          <input
            type="search"
            aria-label="Filtrer les dépôts"
            placeholder="filtrer…"
            autoFocus
            className={`${INPUT} w-full`}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        </div>
      )}
      {list}
      <div className="flex items-center gap-3 border-t border-q-border px-4 py-2 text-xs text-q-text-2">
        ou
        <button type="button" className={`${BUTTON} flex items-center gap-1.5`} onClick={() => void fromFolder()}>
          <FolderOpen size={14} strokeWidth={1.75} />
          Choisir un dossier…
        </button>
        <button type="button" className={`${BUTTON} flex items-center gap-1.5`} onClick={() => useProjects.getState().openCreate()}>
          <FolderPlus size={14} strokeWidth={1.75} />
          Créer un projet
        </button>
      </div>
    </section>
  );
}

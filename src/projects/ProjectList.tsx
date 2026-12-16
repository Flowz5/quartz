import { openUrl } from "@tauri-apps/plugin-opener";
import { Folder, MoreHorizontal, Plus } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { BUTTON } from "../settings/ShortcutField";
import { useMachineSettings } from "../settings/machine-store";
import { shortPath, type Project } from "./model";
import { useProjects } from "./projects-store";
import { ICON_BUTTON, ROSE, useHome } from "./ui";

const MENU_ITEM = "w-full px-3 py-1.5 text-left text-sm text-q-text hover:bg-q-surface-2";

function ProjectRow({ project, selected }: { project: Project; selected: boolean }) {
  const path = useMachineSettings((s) => s.settings?.projectPaths[project.id] ?? null);
  const existing = useProjects((s) => s.existing);
  const busy = useProjects((s) => s.busy[project.id]);
  const { open, cloneProject, choosePath, rename, remove } = useProjects.getState();
  const home = useHome();
  const [menu, setMenu] = useState(false);
  const [mode, setMode] = useState<"idle" | "rename" | "remove">("idle");
  const [name, setName] = useState(project.name);
  const ref = useRef<HTMLLIElement>(null);

  useEffect(() => {
    if (selected) ref.current?.scrollIntoView?.({ block: "nearest" });
  }, [selected]);

  const found = path !== null && existing.has(path);

  function onRenameKey(e: KeyboardEvent<HTMLInputElement>) {
    e.stopPropagation();
    if (e.key === "Enter") {
      e.preventDefault();
      void rename(project.id, name);
      setMode("idle");
    } else if (e.key === "Escape") {
      e.preventDefault();
      setName(project.name);
      setMode("idle");
    }
  }

  const act = (f: () => void) => () => {
    setMenu(false);
    f();
  };

  return (
    <li
      ref={ref}
      className={`relative flex items-center gap-3 rounded-md px-3 py-2 ${selected ? "bg-q-surface-2" : "hover:bg-q-surface-2/60"}`}
    >
      <Folder size={16} strokeWidth={1.75} style={{ color: ROSE }} className="shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col">
        {mode === "rename" ? (
          <input
            aria-label="Nom du projet"
            autoFocus
            className="rounded border border-q-border bg-q-surface px-2 py-0.5 text-sm text-q-text outline-none"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={onRenameKey}
            onBlur={() => setMode("idle")}
          />
        ) : (
          <h2 className="truncate text-sm font-medium text-q-text">
            <button type="button" className="hover:underline" onClick={() => open(project.id)}>
              {project.name}
            </button>
          </h2>
        )}
        <span className="truncate text-xs text-q-text-2">{project.repo ?? "pas de dépôt GitHub"}</span>
      </div>
      {mode === "remove" ? (
        <div className="flex items-center gap-2 text-xs text-q-text-2">
          <span>Retirer « {project.name} » de la liste ? Les fichiers ne sont pas touchés.</span>
          <button type="button" className={BUTTON} onClick={() => void remove(project.id)}>
            Retirer
          </button>
          <button type="button" className={BUTTON} onClick={() => setMode("idle")}>
            Annuler
          </button>
        </div>
      ) : busy ? (
        <span className="text-xs text-q-text-2">Clonage…</span>
      ) : found ? (
        <span className="truncate text-xs text-q-text-2">{shortPath(path, home)}</span>
      ) : (
        <div className="flex items-center gap-2">
          <span className="text-xs text-q-text-2">introuvable ici</span>
          {project.repo && (
            <button type="button" className={BUTTON} onClick={() => void cloneProject(project.id)}>
              Cloner
            </button>
          )}
          <button type="button" className={BUTTON} onClick={() => void choosePath(project.id)}>
            Choisir…
          </button>
        </div>
      )}
      <button type="button" aria-label="Actions" aria-haspopup="menu" className={ICON_BUTTON} onClick={() => setMenu((m) => !m)}>
        <MoreHorizontal size={16} />
      </button>
      {menu && (
        <div role="menu" className="absolute top-full right-2 z-10 flex w-56 flex-col rounded-md border border-q-border bg-q-surface py-1 shadow-lg">
          <button type="button" role="menuitem" className={MENU_ITEM} onClick={act(() => open(project.id))}>
            Ouvrir
          </button>
          {project.repo && (
            <button
              type="button"
              role="menuitem"
              className={MENU_ITEM}
              onClick={act(() => void openUrl(`https://github.com/${project.repo}`))}
            >
              Ouvrir le dépôt sur GitHub
            </button>
          )}
          <button type="button" role="menuitem" className={MENU_ITEM} onClick={act(() => setMode("rename"))}>
            Renommer
          </button>
          <button type="button" role="menuitem" className={MENU_ITEM} onClick={act(() => setMode("remove"))}>
            Retirer de la liste
          </button>
        </div>
      )}
    </li>
  );
}

export function ProjectList() {
  const projects = useProjects((s) => s.projects);
  const loaded = useProjects((s) => s.loaded);
  const error = useProjects((s) => s.error);
  const sorted = useMemo(() => [...projects].sort((a, b) => a.name.localeCompare(b.name, "fr")), [projects]);
  const [selected, setSelected] = useState(0);
  const index = Math.min(selected, Math.max(0, sorted.length - 1));

  function onKeyDown(e: KeyboardEvent) {
    const t = e.target as HTMLElement;
    if (e.ctrlKey || e.metaKey || e.altKey || t.closest("input, textarea, [contenteditable='true']")) return;
    const act: Record<string, () => void> = {
      ArrowDown: () => setSelected(Math.min(index + 1, sorted.length - 1)),
      ArrowUp: () => setSelected(Math.max(index - 1, 0)),
      Enter: () => sorted[index] && useProjects.getState().open(sorted[index].id),
      a: () => void useProjects.getState().openAdd(),
    };
    const run = act[e.key];
    if (run) {
      e.preventDefault();
      run();
    }
  }

  return (
    <section aria-label="Projets" tabIndex={-1} onKeyDown={onKeyDown} className="flex min-h-0 flex-1 flex-col outline-none">
      <header className="flex items-center gap-2 border-b border-q-border px-4 py-2">
        <h1 className="flex-1 text-base font-semibold" style={{ color: ROSE }}>
          Projets
        </h1>
        <button type="button" className={`${BUTTON} flex items-center gap-1.5`} onClick={() => void useProjects.getState().openAdd()}>
          <Plus size={14} strokeWidth={1.75} />
          Ajouter
        </button>
      </header>
      {error && (
        <p role="alert" className="px-4 pt-2 text-sm" style={{ color: ROSE }}>
          {error}
        </p>
      )}
      {sorted.length === 0 ? (
        <p className="p-6 text-sm text-q-text-2">{loaded ? "Aucun projet." : "Chargement…"}</p>
      ) : (
        <ul className="flex flex-col gap-0.5 overflow-auto p-2">
          {sorted.map((p, i) => (
            <ProjectRow key={p.id} project={p} selected={i === index} />
          ))}
        </ul>
      )}
    </section>
  );
}

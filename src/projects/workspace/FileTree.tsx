import { ChevronDown, ChevronRight, File } from "lucide-react";
import { useMemo } from "react";
import type { DirEntry } from "../files-api";
import type { Change } from "../git-api";
import { useGit } from "../git-store";
import { dirsWithChanges } from "./model";
import { useWorkspace } from "./workspace-store";

const AMBER = "#E8B75A";
const STATE: Record<Change, { letter: string; label: string; color: string }> = {
  modified: { letter: "M", label: "modifié", color: AMBER },
  renamed: { letter: "R", label: "renommé", color: AMBER },
  added: { letter: "A", label: "nouveau", color: "#8FCBA6" },
  untracked: { letter: "U", label: "non suivi", color: "#8FCBA6" },
  deleted: { letter: "D", label: "supprimé", color: "#E8A3B8" },
  conflict: { letter: "C", label: "en conflit", color: "#E8A3B8" },
};
const NO_CHANGES: Record<string, Change> = {};

/** État Git du projet affiché (vide si l'état suivi est celui d'un autre projet). */
function useChanges(): Record<string, Change> {
  const projectId = useWorkspace((s) => s.projectId);
  return useGit((s) => (s.projectId === projectId && s.info ? s.info.changes : NO_CHANGES));
}

const ROW = "flex w-full items-center gap-1.5 truncate rounded px-1.5 py-0.5 text-left text-[13px] hover:bg-q-surface-2";

function Entries({ dir, depth }: { dir: string; depth: number }) {
  const entries = useWorkspace((s) => s.dirs[dir]);
  const pad = { paddingLeft: `${depth * 12 + 6}px` };
  if (entries === undefined) return <li className="px-1.5 py-0.5 text-xs text-q-text-2" style={pad}>…</li>;
  if (entries === "error") return <li className="px-1.5 py-0.5 text-xs text-q-text-2 opacity-70" style={pad}>illisible</li>;
  return (
    <>
      {entries.map((e) => (
        <Node key={e.path} entry={e} depth={depth} />
      ))}
    </>
  );
}

function Node({ entry, depth }: { entry: DirEntry; depth: number }) {
  const expanded = useWorkspace((s) => s.expanded.includes(entry.path));
  const active = useWorkspace((s) => s.active === entry.path);
  const changes = useChanges();
  const changedDirs = useMemo(() => dirsWithChanges(changes), [changes]);
  const { toggleDir, openFile } = useWorkspace.getState();
  const pad = { paddingLeft: `${depth * 12 + 6}px` };
  if (!entry.dir) {
    const state = changes[entry.path] ? STATE[changes[entry.path]] : null;
    return (
      <li>
        <button
          type="button"
          role="treeitem"
          aria-label={state ? `${entry.name}, ${state.label}` : entry.name}
          aria-selected={active}
          className={`${ROW} ${active ? "bg-q-surface-2 text-q-text" : "text-q-text-2"}`}
          style={pad}
          onClick={() => void openFile(entry.path)}
        >
          <File size={13} strokeWidth={1.75} className="shrink-0 opacity-70" />
          <span className="min-w-0 flex-1 truncate" style={state ? { color: state.color, textDecoration: state.letter === "D" ? "line-through" : undefined } : undefined}>
            {entry.name}
          </span>
          {state && (
            <span aria-hidden="true" className="shrink-0 pr-1 text-[11px]" style={{ color: state.color }}>
              {state.letter}
            </span>
          )}
        </button>
      </li>
    );
  }
  const changed = changedDirs.has(entry.path);
  return (
    <li>
      <button
        type="button"
        role="treeitem"
        aria-label={changed ? `${entry.name}, contient des modifications` : entry.name}
        aria-expanded={expanded}
        className={`${ROW} text-q-text`}
        style={pad}
        onClick={() => void toggleDir(entry.path)}
      >
        {expanded ? <ChevronDown size={13} className="shrink-0" /> : <ChevronRight size={13} className="shrink-0" />}
        <span className="min-w-0 flex-1 truncate">{entry.name}</span>
        {changed && <span aria-hidden="true" className="mr-1.5 size-1.5 shrink-0 rounded-full" style={{ backgroundColor: AMBER }} />}
      </button>
      {expanded && (
        <ul role="group">
          <Entries dir={entry.path} depth={depth + 1} />
        </ul>
      )}
    </li>
  );
}

/** Explorateur du projet : dossiers listés à la demande. */
export function FileTree() {
  return (
    <ul role="tree" aria-label="Explorateur" className="flex w-60 shrink-0 flex-col overflow-auto border-r border-q-border p-1.5">
      <Entries dir="" depth={0} />
    </ul>
  );
}

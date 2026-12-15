import { ChevronDown, ChevronRight, File } from "lucide-react";
import type { DirEntry } from "../files-api";
import { useWorkspace } from "./workspace-store";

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
  const { toggleDir, openFile } = useWorkspace.getState();
  const pad = { paddingLeft: `${depth * 12 + 6}px` };
  if (!entry.dir) {
    return (
      <li>
        <button
          type="button"
          role="treeitem"
          aria-label={entry.name}
          aria-selected={active}
          className={`${ROW} ${active ? "bg-q-surface-2 text-q-text" : "text-q-text-2"}`}
          style={pad}
          onClick={() => void openFile(entry.path)}
        >
          <File size={13} strokeWidth={1.75} className="shrink-0 opacity-70" />
          <span className="truncate">{entry.name}</span>
        </button>
      </li>
    );
  }
  return (
    <li>
      <button
        type="button"
        role="treeitem"
        aria-label={entry.name}
        aria-expanded={expanded}
        className={`${ROW} text-q-text`}
        style={pad}
        onClick={() => void toggleDir(entry.path)}
      >
        {expanded ? <ChevronDown size={13} className="shrink-0" /> : <ChevronRight size={13} className="shrink-0" />}
        <span className="truncate">{entry.name}</span>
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

import { ChevronDown, ChevronRight, FilePlus, FileText, Folder, FolderPlus, Trash2 } from "lucide-react";
import { useMemo, useState, type KeyboardEvent } from "react";
import { BUTTON } from "../settings/ShortcutField";
import { noteFileName, validateName } from "./names";
import { useNotes } from "./notes-store";
import { buildTree, type TreeNode } from "./tree";

const CITRINE = "#E8B75A";
const ICON = { size: 15, strokeWidth: 1.75 } as const;

const join = (parent: string, name: string) => (parent ? `${parent}/${name}` : name);
const baseName = (path: string) => path.slice(path.lastIndexOf("/") + 1);
const ancestors = (path: string) => path.split("/").slice(0, -1).map((_, i, a) => a.slice(0, i + 1).join("/"));

function CreateField({ parent, kind, siblings }: { parent: string; kind: "note" | "dir"; siblings: string[] }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { createNote, createDir, cancelCreate } = useNotes.getState();

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      // Annule sans masquer Quartz (le shell écoute Échap sur window).
      e.stopPropagation();
      cancelCreate();
    } else if (e.key === "Enter") {
      e.preventDefault();
      const problem = validateName(value, siblings);
      if (problem) {
        setError(problem);
        return;
      }
      const name = kind === "note" ? noteFileName(value) : value.trim();
      const run = kind === "note" ? createNote(join(parent, name)) : createDir(join(parent, name));
      run.catch((err: unknown) => setError(String((err as { message?: string })?.message ?? err)));
    }
  }

  return (
    <div className="flex flex-col gap-0.5 py-0.5 pl-1">
      <input
        autoFocus
        aria-label={kind === "note" ? "Nom de la note" : "Nom du dossier"}
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          setError(null);
        }}
        onKeyDown={onKeyDown}
        className="rounded border border-q-border bg-q-bg px-1.5 py-0.5 text-sm text-q-text outline-none focus:border-[#E8B75A]"
      />
      {error && <span className="text-xs text-[#E8A3B8]">{error}</span>}
    </div>
  );
}

interface RowsProps {
  nodes: TreeNode[];
  depth: number;
  parent: string;
  expanded: Set<string>;
  toggle(path: string): void;
  selectedDir: string;
  setSelectedDir(path: string): void;
  confirming: string | null;
  setConfirming(path: string | null): void;
  noteCount(path: string): number;
}

function Rows(p: RowsProps) {
  const openPath = useNotes((s) => s.note?.path);
  const creating = useNotes((s) => s.creating);
  const { open, trash } = useNotes.getState();
  const siblings = p.nodes.map((n) => baseName(n.path));
  const pad = { paddingLeft: `${p.depth * 14 + 6}px` };

  return (
    <>
      {creating && creating.parent === p.parent && (
        <div style={pad}>
          <CreateField parent={p.parent} kind={creating.kind} siblings={siblings} />
        </div>
      )}
      {p.nodes.map((node) => {
        const isOpen = p.expanded.has(node.path);
        const selected = node.dir ? p.selectedDir === node.path : openPath === node.path;
        return (
          <div key={node.path} role="none">
            <div
              className="group flex items-center rounded-md"
              style={selected ? { backgroundColor: `color-mix(in srgb, ${CITRINE} 12%, transparent)` } : undefined}
            >
              <button
                type="button"
                role="treeitem"
                aria-label={node.name}
                aria-expanded={node.dir ? isOpen : undefined}
                aria-selected={selected}
                onClick={() => {
                  if (node.dir) {
                    p.toggle(node.path);
                    p.setSelectedDir(node.path);
                  } else {
                    void open(node.path);
                  }
                }}
                className="flex min-w-0 flex-1 items-center gap-1.5 py-1 pr-1 text-left text-sm text-q-text"
                style={pad}
              >
                {node.dir ? (
                  <>
                    {isOpen ? <ChevronDown {...ICON} className="shrink-0 text-q-text-2" /> : <ChevronRight {...ICON} className="shrink-0 text-q-text-2" />}
                    <Folder {...ICON} className="shrink-0 text-q-text-2" />
                  </>
                ) : (
                  <FileText {...ICON} className="ml-[19px] shrink-0" style={{ color: selected ? CITRINE : undefined }} />
                )}
                <span className="truncate">{node.name}</span>
              </button>
              <button
                type="button"
                aria-label={`Supprimer ${node.name}`}
                onClick={() => p.setConfirming(node.path)}
                className="mr-1 hidden shrink-0 rounded p-0.5 text-q-text-2 hover:text-q-text group-hover:block focus:block"
              >
                <Trash2 size={13} strokeWidth={1.75} />
              </button>
            </div>
            {p.confirming === node.path && (
              <div className="my-1 flex flex-col gap-1.5 rounded-md border border-q-border bg-q-surface-2 p-2 text-xs" style={{ marginLeft: `${p.depth * 14 + 6}px` }}>
                <span className="text-q-text">
                  {node.dir && p.noteCount(node.path) > 0
                    ? `Supprimer ${node.name} et ses ${p.noteCount(node.path)} notes ?`
                    : `Supprimer ${node.name} ?`}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className={BUTTON}
                    onClick={() => {
                      p.setConfirming(null);
                      void trash(node.path);
                    }}
                  >
                    Supprimer
                  </button>
                  <button type="button" className={BUTTON} onClick={() => p.setConfirming(null)}>
                    Annuler
                  </button>
                </div>
              </div>
            )}
            {node.dir && (isOpen || creating?.parent === node.path) && (
              <div role="group">
                <Rows {...p} nodes={node.children} depth={p.depth + 1} parent={node.path} />
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}

export function NoteTree({ vaultName }: { vaultName: string }) {
  const entries = useNotes((s) => s.entries);
  const openPath = useNotes((s) => s.note?.path);
  const tree = useMemo(() => buildTree(entries), [entries]);
  const [manual, setManual] = useState<Set<string>>(new Set());
  const [selectedDir, setSelectedDir] = useState("");
  const [confirming, setConfirming] = useState<string | null>(null);

  // Dossiers ouverts : ceux ouverts à la main, plus les ancêtres de la note ouverte.
  const expanded = useMemo(() => {
    const s = new Set(manual);
    if (openPath) for (const a of ancestors(openPath)) s.add(a);
    return s;
  }, [manual, openPath]);

  const toggle = (path: string) =>
    setManual((prev) => {
      const next = new Set(prev);
      if (expanded.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });

  const noteCount = (path: string) => entries.filter((e) => !e.dir && e.path.startsWith(`${path}/`)).length;
  const startCreate = (kind: "note" | "dir") => {
    if (selectedDir) setManual((prev) => new Set(prev).add(selectedDir));
    useNotes.getState().startCreate(selectedDir, kind);
  };

  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-q-border">
      <div className="flex items-center gap-1 px-3 py-2">
        <span className="min-w-0 flex-1 truncate text-xs font-semibold uppercase tracking-wide text-q-text-2">
          Vault · {vaultName}
        </span>
        <button type="button" aria-label="Nouvelle note" title="Nouvelle note" onClick={() => startCreate("note")} className="rounded p-1 text-q-text-2 hover:text-q-text">
          <FilePlus {...ICON} />
        </button>
        <button type="button" aria-label="Nouveau dossier" title="Nouveau dossier" onClick={() => startCreate("dir")} className="rounded p-1 text-q-text-2 hover:text-q-text">
          <FolderPlus {...ICON} />
        </button>
      </div>
      <div role="tree" aria-label="Notes" className="min-h-0 flex-1 overflow-auto px-1.5 pb-2">
        <Rows
          nodes={tree}
          depth={0}
          parent=""
          expanded={expanded}
          toggle={toggle}
          selectedDir={selectedDir}
          setSelectedDir={setSelectedDir}
          confirming={confirming}
          setConfirming={setConfirming}
          noteCount={noteCount}
        />
      </div>
    </aside>
  );
}

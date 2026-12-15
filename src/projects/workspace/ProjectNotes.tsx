import { FilePlus } from "lucide-react";
import { useState, type KeyboardEvent } from "react";
import { useShell } from "../../app/shell-store";
import { useNotes } from "../../notes/notes-store";
import { BUTTON } from "../../settings/ShortcutField";
import type { Project } from "../model";
import { notesOf } from "./model";

/** Onglet Notes : notes du dossier de notes du projet, ouvertes dans la section Notes. */
export function ProjectNotes({ project }: { project: Project }) {
  const status = useNotes((s) => s.status);
  const entries = useNotes((s) => s.entries);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const dir = project.notesDir.replace(/\/+$/, "");
  const notes = notesOf(entries, dir);

  async function openNote(path: string) {
    await useNotes.getState().open(path);
    useShell.getState().setSection("notes");
  }

  async function create() {
    const base = name.trim().replace(/\.md$/i, "");
    if (!base) return;
    const path = `${dir}/${base}.md`;
    if (entries.some((e) => e.path.toLowerCase() === path.toLowerCase())) {
      setError("Ce nom est déjà pris");
      return;
    }
    try {
      await useNotes.getState().createNote(path);
      useShell.getState().setSection("notes");
    } catch (e) {
      const m = (e as { message?: unknown } | null)?.message;
      setError(typeof m === "string" ? m : String(e));
    }
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      setNaming(false);
      setName("");
      setError(null);
    } else if (e.key === "Enter") {
      e.preventDefault();
      void create();
    }
  }

  if (status === "unset" || status === "missing") {
    return (
      <div className="flex flex-col items-start gap-3 px-6 py-4 text-sm text-q-text-2">
        Vault non configurée
        <button type="button" className={BUTTON} onClick={() => useShell.getState().openSettings("chemins")}>
          Choisir la vault
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 overflow-auto px-6 py-4">
      <div className="flex items-center gap-3">
        <span className="text-xs text-q-text-2">{dir}</span>
        <button type="button" className={`${BUTTON} flex items-center gap-1.5`} onClick={() => setNaming(true)}>
          <FilePlus size={14} strokeWidth={1.75} />
          Nouvelle note
        </button>
      </div>
      {naming && (
        <div className="flex flex-col gap-1">
          <input
            autoFocus
            data-own-escape
            aria-label="Nom de la note"
            placeholder="Nom de la note"
            className="w-72 rounded border border-q-border bg-transparent px-2 py-1 text-sm text-q-text outline-none focus:border-q-accent"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError(null);
            }}
            onKeyDown={onKeyDown}
          />
          {error && <span className="text-xs text-[#E8A3B8]">{error}</span>}
        </div>
      )}
      {notes.length === 0 ? (
        <p className="text-sm text-q-text-2">Aucune note pour ce projet.</p>
      ) : (
        <ul aria-label="Notes du projet" className="flex flex-col">
          {notes.map((path) => (
            <li key={path}>
              <button
                type="button"
                className="w-full truncate rounded px-1.5 py-1 text-left text-sm text-q-text hover:bg-q-surface-2"
                onClick={() => void openNote(path)}
              >
                {path.slice(dir.length + 1)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

import { Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { searchFiles } from "./model";
import { useWorkspace } from "./workspace-store";

function Marked({ path, positions }: { path: string; positions: number[] }) {
  if (positions.length === 0) return <>{path}</>;
  const marked = new Set(positions);
  return (
    <>
      {path.split("").map((c, i) =>
        marked.has(i) ? (
          <span key={i} className="font-semibold text-q-text">
            {c}
          </span>
        ) : (
          c
        ),
      )}
    </>
  );
}

/** `Ctrl+P` : ouvrir un fichier du projet par son nom. */
export function QuickOpen({ onClose }: { onClose(): void }) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const index = useWorkspace((s) => s.index);
  const indexing = useWorkspace((s) => s.indexing);
  const recent = useWorkspace((s) => s.recent);

  useEffect(() => {
    input.current?.focus();
    void useWorkspace.getState().indexFiles();
  }, []);

  const results = useMemo(
    () => (query.trim() === "" ? recent.map((path) => ({ path, positions: [] as number[] })) : searchFiles(query, index?.files ?? [])),
    [query, index, recent],
  );
  const current = Math.min(selected, Math.max(0, results.length - 1));

  function choose(path: string) {
    onClose();
    void useWorkspace.getState().openFile(path);
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (results.length > 0) setSelected((current + (e.key === "ArrowDown" ? 1 : -1) + results.length) % results.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const r = results[current];
      if (r) choose(r.path);
    }
  }

  const note = index?.truncated ? "Projet trop gros : liste partielle" : indexing && !index ? "Indexation…" : null;

  return (
    <div className="absolute inset-x-0 top-0 z-20 flex justify-center pt-10" onMouseDown={onClose}>
      <div
        className="flex w-[560px] max-w-[90%] flex-col overflow-hidden rounded-lg border border-q-border bg-q-surface shadow-xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-q-border px-3 py-2">
          <Search size={14} className="text-q-text-2" />
          <input
            ref={input}
            role="combobox"
            data-own-escape
            aria-expanded="true"
            aria-controls="quick-open-list"
            aria-label="Ouvrir un fichier…"
            placeholder="Ouvrir un fichier…"
            className="flex-1 bg-transparent text-sm text-q-text outline-none placeholder:text-q-text-2"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelected(0);
            }}
            onKeyDown={onKeyDown}
          />
        </div>
        {note && <p className="border-b border-q-border px-3 py-1 text-xs text-q-text-2">{note}</p>}
        <ul id="quick-open-list" role="listbox" className="max-h-80 overflow-auto py-1">
          {results.map((r, i) => (
            <li
              key={r.path}
              role="option"
              aria-label={r.path}
              aria-selected={i === current}
              className={`cursor-pointer truncate px-3 py-1 text-[13px] text-q-text-2 ${i === current ? "bg-q-surface-2" : ""}`}
              onMouseEnter={() => setSelected(i)}
              onClick={() => choose(r.path)}
            >
              <Marked path={r.path} positions={r.positions} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

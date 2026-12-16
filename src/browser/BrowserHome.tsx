import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { siteOf, type Bookmark } from "./bookmarks";
import { useBookmarks } from "./bookmarks-store";
import { useBrowser } from "./browser-store";

const PRASIOLITE = "#8FCBA6";

/** Accueil du Navigateur : champ de recherche et favoris en cartes. */
export function BrowserHome() {
  const bookmarks = useBookmarks((s) => s.bookmarks);
  const [text, setText] = useState("");
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.focus(), []);

  return (
    <div className="flex h-full flex-col items-center gap-6 overflow-auto px-6 pt-[12vh] pb-6">
      <input
        ref={field}
        aria-label="Rechercher ou saisir une adresse"
        placeholder="Rechercher ou saisir une adresse"
        className="w-full max-w-xl rounded-lg border border-q-border bg-q-bg/60 px-4 py-2.5 text-q-text outline-none placeholder:text-q-text-2 focus:border-[#8FCBA6]"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            void useBrowser.getState().open(text);
          }
        }}
      />
      {bookmarks.length > 0 && (
        <ul className="grid w-full max-w-3xl grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-3">
          {bookmarks.map((b) => (
            <Card key={b.id} bookmark={b} />
          ))}
        </ul>
      )}
    </div>
  );
}

function Card({ bookmark: b }: { bookmark: Bookmark }) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const site = siteOf(b.url);

  return (
    <li className="group relative">
      {renaming !== null ? (
        <div className="flex h-full items-center gap-3 rounded-lg border border-[#8FCBA6] bg-q-surface-2 p-3">
          <Badge title={b.title} />
          <input
            autoFocus
            aria-label="Titre"
            className="min-w-0 flex-1 rounded border border-q-border bg-q-bg/60 px-2 py-1 text-sm text-q-text outline-none"
            value={renaming}
            onChange={(e) => setRenaming(e.target.value)}
            onBlur={() => setRenaming(null)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (renaming.trim() && renaming.trim() !== b.title) useBookmarks.getState().rename(b.id, renaming);
                setRenaming(null);
              } else if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                setRenaming(null);
              }
            }}
          />
        </div>
      ) : (
        <>
          <button
            type="button"
            className="flex w-full items-center gap-3 rounded-lg border border-q-border bg-q-surface p-3 pr-8 text-left hover:border-[#8FCBA6]/60 hover:bg-q-surface-2 focus-visible:border-[#8FCBA6] focus-visible:outline-none"
            onClick={() => void useBrowser.getState().open(b.url)}
          >
            <Badge title={b.title} />
            <span className="min-w-0">
              <span className="block truncate text-sm text-q-text">{b.title}</span>
              <span className="block truncate text-xs text-q-text-2">{site}</span>
            </span>
          </button>
          <div className="absolute top-1.5 right-1.5 flex flex-col gap-0.5 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100">
            <button
              type="button"
              aria-label={`Retirer ${b.title}`}
              title="Retirer"
              className="rounded p-0.5 text-q-text-2 hover:bg-q-bg hover:text-q-text"
              onClick={() => useBookmarks.getState().remove(b.id)}
            >
              <X size={13} strokeWidth={1.75} />
            </button>
          </div>
          <button
            type="button"
            aria-label={`Renommer ${b.title}`}
            title="Renommer"
            className="absolute bottom-1.5 right-1.5 rounded px-1 text-[10px] text-q-text-2 opacity-0 hover:bg-q-bg hover:text-q-text group-focus-within:opacity-100 group-hover:opacity-100"
            onClick={() => setRenaming(b.title)}
          >
            Renommer
          </button>
        </>
      )}
    </li>
  );
}

function Badge({ title }: { title: string }) {
  return (
    <span
      aria-hidden
      className="flex size-8 shrink-0 items-center justify-center rounded-md text-sm font-semibold"
      style={{ background: `${PRASIOLITE}26`, color: PRASIOLITE }}
    >
      {title.trim().charAt(0).toUpperCase()}
    </span>
  );
}

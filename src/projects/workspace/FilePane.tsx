import { useEffect, useRef, type ReactNode } from "react";
import { BUTTON } from "../../settings/ShortcutField";
import { openExternally } from "../files-api";
import { ROSE } from "../ui";
import { CodeEditor } from "./CodeEditor";
import { languageFor, languageLabel } from "./languages";
import { useWorkspace, type Tab } from "./workspace-store";

function Banner({ text, children }: { text: string; children: ReactNode }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 border-b border-q-border bg-q-surface-2/60 px-4 py-2 text-sm text-q-text">
      {text}
      {children}
    </div>
  );
}

/** Contenu d'un onglet de fichier : éditeur, bandeaux, pied. `onEscape` : Échap sans panneau ouvert. */
export function FilePane({ projectId, tab, onEscape }: { projectId: string; tab: Tab; onEscape(): void }) {
  const { edit, save, keepDisk, keepMine, close } = useWorkspace.getState();
  const language = languageFor(tab.path);

  // CodeMirror traite Échap d'abord (panneau de recherche) ; l'événement ne va jamais au shell.
  // Écouteur natif : le champ de recherche est retiré du DOM avant que React ne voie l'événement.
  const wrapper = useRef<HTMLDivElement>(null);
  const escape = useRef(onEscape);
  escape.current = onEscape;
  useEffect(() => {
    const el = wrapper.current;
    if (!el) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      if (!e.defaultPrevented) {
        e.preventDefault();
        escape.current();
      }
    }
    el.addEventListener("keydown", onKeyDown);
    return () => el.removeEventListener("keydown", onKeyDown);
  }, [tab.file !== null]);

  let body: ReactNode;
  if (tab.state === "loading") body = <p className="p-6 text-sm text-q-text-2">Chargement…</p>;
  else if (tab.state === "binary") {
    body = (
      <div className="flex flex-col items-start gap-3 p-6 text-sm text-q-text-2">
        Fichier binaire ou trop gros pour l'éditeur
        <button type="button" className={BUTTON} onClick={() => void openExternally(projectId, tab.path)}>
          Ouvrir avec l'application du système
        </button>
      </div>
    );
  } else if (!tab.file) {
    body = <p className="p-6 text-sm text-q-text-2">{tab.message ?? "Fichier illisible"}</p>;
  } else {
    body = (
      <div ref={wrapper} className="min-h-0 flex-1">
        <CodeEditor
          path={tab.path}
          text={tab.draft ?? tab.file.text}
          language={language}
          onChange={(text) => edit(tab.path, text)}
          onSave={() => void save(tab.path)}
        />
      </div>
    );
  }

  const status = tab.message ?? (tab.draft !== null ? "Modifié" : tab.saved ? "Enregistré" : "");

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {tab.state === "conflict" && (
        <Banner text="Ce fichier a été modifié ailleurs.">
          <button type="button" className={BUTTON} onClick={() => void keepDisk(tab.path)}>
            Garder la version du disque
          </button>
          <button type="button" className={BUTTON} onClick={() => void keepMine(tab.path)}>
            Garder la mienne
          </button>
        </Banner>
      )}
      {tab.state === "deleted" && (
        <Banner text="Ce fichier a été supprimé ailleurs.">
          {tab.draft !== null && (
            <button type="button" className={BUTTON} onClick={() => void keepMine(tab.path)}>
              Recréer
            </button>
          )}
          <button type="button" className={BUTTON} onClick={() => close(tab.path)}>
            Fermer
          </button>
        </Banner>
      )}
      {body}
      <footer className="flex shrink-0 items-center justify-between gap-3 border-t border-q-border px-4 py-1 text-xs text-q-text-2">
        <span className="truncate">
          {tab.path} · {languageLabel(language)}
        </span>
        <span style={tab.message ? { color: ROSE } : undefined}>{status}</span>
      </footer>
    </div>
  );
}

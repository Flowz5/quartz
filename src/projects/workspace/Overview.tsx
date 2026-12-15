import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { ExternalLink, FolderOpen } from "lucide-react";
import type { ReactNode } from "react";
import { BUTTON } from "../../settings/ShortcutField";
import { shortPath, type Project } from "../model";
import { useHome } from "../ui";
import { GitOverview } from "./GitOverview";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-4 border-b border-q-border py-2.5 text-sm">
      <span className="w-40 shrink-0 text-q-text-2">{label}</span>
      <div className="flex min-w-0 flex-1 items-center gap-2 text-q-text">{children}</div>
    </div>
  );
}

/** Onglet Aperçu : état Git et GitHub (dossier présent sur la machine), puis informations du projet. */
export function Overview({ project, path }: { project: Project; path: string | null }) {
  const home = useHome();
  return (
    <div className="flex flex-col gap-6 overflow-auto px-6 py-4">
      {path && <GitOverview project={project} />}
      <div className="flex flex-col">
        <Field label="Dépôt GitHub">
          {project.repo ? (
            <button
              type="button"
              className="flex items-center gap-1.5 hover:underline"
              onClick={() => void openUrl(`https://github.com/${project.repo}`)}
            >
              {project.repo}
              <ExternalLink size={12} />
            </button>
          ) : (
            <span className="text-q-text-2">pas de dépôt GitHub</span>
          )}
        </Field>
        <Field label="Dossier local">
          {path ? (
            <>
              <span className="truncate">{shortPath(path, home)}</span>
              <button type="button" className={`${BUTTON} flex items-center gap-1.5`} onClick={() => void invoke("projects_open_dir", { path })}>
                <FolderOpen size={14} strokeWidth={1.75} />
                Ouvrir le dossier
              </button>
            </>
          ) : (
            <span className="text-q-text-2">introuvable ici</span>
          )}
        </Field>
        <Field label="Dossier de notes">
          <span className="truncate">{project.notesDir}</span>
        </Field>
      </div>
    </div>
  );
}

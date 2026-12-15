import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { ChevronLeft, ExternalLink, FolderOpen } from "lucide-react";
import type { ReactNode } from "react";
import { useCardKeys } from "../app/use-card-keys";
import { BUTTON } from "../settings/ShortcutField";
import { useMachineSettings } from "../settings/machine-store";
import { shortPath } from "./model";
import { useProjects } from "./projects-store";
import { ROSE, useHome } from "./ui";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-4 border-b border-q-border py-2.5 text-sm">
      <span className="w-40 shrink-0 text-q-text-2">{label}</span>
      <div className="flex min-w-0 flex-1 items-center gap-2 text-q-text">{children}</div>
    </div>
  );
}

/** Vue d'un projet (étape 6a : informations seulement). */
export function ProjectPage({ id }: { id: string }) {
  const project = useProjects((s) => s.projects.find((p) => p.id === id));
  const existing = useProjects((s) => s.existing);
  const path = useMachineSettings((s) => s.settings?.projectPaths[id] ?? null);
  const back = useProjects((s) => s.back);
  const home = useHome();
  useCardKeys(back);

  if (!project) {
    return (
      <section aria-label="Projet" className="flex flex-1 flex-col items-center justify-center gap-3 text-sm text-q-text-2">
        Ce projet n'existe plus.
        <button type="button" className={BUTTON} onClick={back}>
          Projets
        </button>
      </section>
    );
  }
  const found = path !== null && existing.has(path);

  return (
    <section aria-label="Projet" className="flex min-h-0 flex-1 flex-col">
      <header className="flex items-center gap-2 border-b border-q-border px-4 py-2">
        <button type="button" className={`${BUTTON} flex items-center gap-1`} onClick={back}>
          <ChevronLeft size={14} />
          Projets
        </button>
        <h1 className="truncate text-base font-semibold" style={{ color: ROSE }}>
          {project.name}
        </h1>
      </header>
      <div className="flex flex-col px-6 py-3">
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
          {found ? (
            <>
              <span className="truncate">{shortPath(path, home)}</span>
              <button
                type="button"
                className={`${BUTTON} flex items-center gap-1.5`}
                onClick={() => void invoke("projects_open_dir", { path })}
              >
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
        <p className="pt-6 text-sm text-q-text-2">L'explorateur et l'éditeur arrivent à l'étape suivante.</p>
      </div>
    </section>
  );
}

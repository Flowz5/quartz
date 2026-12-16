import { ChevronLeft } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { BUTTON } from "../settings/ShortcutField";
import { useMachineSettings } from "../settings/machine-store";
import { useProjects } from "./projects-store";
import { ROSE } from "./ui";
import { FilePane } from "./workspace/FilePane";
import { FileTree } from "./workspace/FileTree";
import { Overview } from "./workspace/Overview";
import { QuickOpen } from "./workspace/QuickOpen";
import { ProjectNotes } from "./workspace/ProjectNotes";
import { FixedTabs, TabBar } from "./workspace/TabBar";
import { useWorkspace, type FixedTab } from "./workspace/workspace-store";

/** Vue d'un projet : explorateur, onglets (Aperçu, fichiers) et éditeur. */
export function ProjectPage({ id }: { id: string }) {
  const project = useProjects((s) => s.projects.find((p) => p.id === id));
  const existing = useProjects((s) => s.existing);
  const path = useMachineSettings((s) => s.settings?.projectPaths[id] ?? null);
  const back = useProjects((s) => s.back);
  const found = path !== null && existing.has(path);
  const loaded = useWorkspace((s) => s.projectId === id);
  const activeTab = useWorkspace((s) => (s.projectId === id ? s.tabs.find((t) => t.path === s.active) : undefined));
  const fixed = useWorkspace((s) => s.fixed);
  const [quickOpen, setQuickOpen] = useState(false);
  // Dossier introuvable : pas d'espace de travail, onglet fixe local.
  const [localTab, setLocalTab] = useState<FixedTab>("overview");
  const quickOpenShown = useRef(false);
  quickOpenShown.current = quickOpen;
  const ready = found && loaded;

  useEffect(() => {
    if (found && useWorkspace.getState().projectId !== id) void useWorkspace.getState().load(id);
  }, [found, id]);

  // Ctrl+P, même depuis l'éditeur (en capture : avant CodeMirror et le navigateur).
  useEffect(() => {
    if (!ready) return;
    function onKey(e: KeyboardEvent) {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== "p") return;
      e.preventDefault();
      e.stopPropagation();
      setQuickOpen(true);
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [ready]);

  // Échap hors de l'éditeur (celui-ci le traite lui-même) : ferme Ctrl+P ou la confirmation, sinon revient
  // à la liste. En capture : passe avant le shell, Quartz n'est jamais masqué d'ici.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape" || (e.target as Element | null)?.closest?.(".cm-editor, [data-own-escape]")) return;
      e.preventDefault();
      e.stopPropagation();
      const ws = useWorkspace.getState();
      if (quickOpenShown.current) setQuickOpen(false);
      else if (ws.closing) ws.cancelClose();
      else back();
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [back]);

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
      {ready ? (
        <div className="relative flex min-h-0 flex-1">
          {quickOpen && <QuickOpen onClose={() => setQuickOpen(false)} />}
          <FileTree />
          <div className="flex min-w-0 flex-1 flex-col">
            <TabBar />
            {activeTab ? (
              <FilePane key={activeTab.path} projectId={id} tab={activeTab} onEscape={back} />
            ) : fixed === "notes" ? (
              <ProjectNotes project={project} />
            ) : (
              <Overview project={project} path={path} />
            )}
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <div role="tablist" className="flex shrink-0 border-b border-q-border">
            <FixedTabs selected={localTab} onSelect={setLocalTab} />
          </div>
          {localTab === "notes" ? <ProjectNotes project={project} /> : <Overview project={project} path={found ? path : null} />}
        </div>
      )}
    </section>
  );
}

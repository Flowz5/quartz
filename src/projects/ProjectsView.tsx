import { useAuth } from "../account/auth-store";
import { useShell } from "../app/shell-store";
import { BUTTON } from "../settings/ShortcutField";
import { AddProject } from "./AddProject";
import { CreateProject } from "./create/CreateProject";
import { ProjectList } from "./ProjectList";
import { ProjectPage } from "./ProjectPage";
import { useProjects } from "./projects-store";

export function ProjectsView() {
  const user = useAuth((s) => s.user);
  const status = useAuth((s) => s.status);
  const view = useProjects((s) => s.view);

  if (status === "loading") {
    return <section aria-label="Projets" className="flex flex-1 items-center justify-center text-sm text-q-text-2">Chargement…</section>;
  }
  if (!user) {
    return (
      <section aria-label="Projets" className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-sm text-q-text-2">Connecte-toi à Quartz pour retrouver tes projets sur toutes tes machines.</p>
        <button type="button" className={BUTTON} onClick={() => useShell.getState().openSettings("comptes")}>
          Ouvrir Paramètres &gt; Comptes
        </button>
      </section>
    );
  }
  if (view.kind === "project") return <ProjectPage id={view.id} />;
  if (view.kind === "add") return <AddProject />;
  if (view.kind === "create") return <CreateProject />;
  return <ProjectList />;
}

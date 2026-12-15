import { useAuth } from "../account/auth-store";
import { onOverlayShown } from "../app/overlay";
import { useProjects } from "./projects-store";
import { useGit } from "./git-store";
import { useWorkspace } from "./workspace/workspace-store";

/** Branche les projets sur le compte et l'overlay. À appeler une fois au démarrage ;
 *  renvoie la fonction qui défait tout (tests). */
export function initProjects(): () => void {
  const cleanups: (() => void)[] = [];
  const projects = () => useProjects.getState();

  cleanups.push(
    useAuth.subscribe((s, prev) => {
      const uid = s.user?.uid ?? null;
      if (uid !== (prev.user?.uid ?? null)) projects().resetFor(uid);
    }),
  );
  const user = useAuth.getState().user;
  if (user) projects().resetFor(user.uid);

  // Un dossier a pu être déplacé ou supprimé pendant que Quartz était masqué.
  let disposed = false;
  // Les fichiers ouverts ont pu changer ailleurs (éditeur externe, git).
  function onShown() {
    void projects().resolve();
    const { view } = projects();
    const ws = useWorkspace.getState();
    if (view.kind === "project" && ws.projectId === view.id) {
      void ws.recheck();
      void ws.refreshDirs();
    }
    // Branche, modifications et PR ont pu bouger (commit dans un terminal, push, revue).
    const git = useGit.getState();
    if (view.kind === "project" && git.projectId === view.id) {
      void git.refresh();
      void git.fetchRemote(false);
      void git.loadPulls();
    }
  }
  void onOverlayShown(onShown).then((fn) => (disposed ? fn() : cleanups.push(fn)));
  cleanups.push(() => (disposed = true));

  return () => cleanups.forEach((fn) => fn());
}

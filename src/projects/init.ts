import { useAuth } from "../account/auth-store";
import { onOverlayShown } from "../app/overlay";
import { useProjects } from "./projects-store";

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
  void onOverlayShown(() => void projects().resolve()).then((fn) => (disposed ? fn() : cleanups.push(fn)));
  cleanups.push(() => (disposed = true));

  return () => cleanups.forEach((fn) => fn());
}

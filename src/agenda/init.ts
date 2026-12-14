import { useAuth } from "../account/auth-store";
import { onOverlayShown } from "../app/overlay";
import { useShell } from "../app/shell-store";
import { useAgenda } from "./agenda-store";

const STALE_MS = 60_000;
const PERIOD_MS = 5 * 60_000;

/** Branche l'agenda sur le compte, l'overlay et la navigation. À appeler une fois au démarrage ;
 *  renvoie la fonction qui défait tout (tests). */
export function initAgenda(): () => void {
  const cleanups: (() => void)[] = [];
  const agenda = () => useAgenda.getState();
  const lostOne = (now: string[], before: string[]) => before.some((id) => !now.includes(id));

  cleanups.push(
    useAuth.subscribe((s, prev) => {
      const uid = s.user?.uid ?? null;
      if (uid !== (prev.user?.uid ?? null)) agenda().resetFor(uid);
      const reshown =
        lostOne(s.settings.hiddenCalendars, prev.settings.hiddenCalendars) ||
        lostOne(s.settings.hiddenTaskLists, prev.settings.hiddenTaskLists);
      if ((s.googleConnected && !prev.googleConnected) || reshown) void agenda().refresh();
    }),
  );
  const user = useAuth.getState().user;
  if (user) agenda().resetFor(user.uid);

  let disposed = false;
  void onOverlayShown(() => {
    const { updatedAt } = agenda();
    if (updatedAt === null || Date.now() - updatedAt > STALE_MS) void agenda().refresh();
  }).then((fn) => (disposed ? fn() : cleanups.push(fn)));
  cleanups.push(() => (disposed = true));

  // Section Agenda ouverte : rafraîchissement à l'arrivée puis toutes les 5 minutes.
  let timer: ReturnType<typeof setInterval> | null = null;
  const stop = () => {
    if (timer !== null) clearInterval(timer);
    timer = null;
  };
  const start = () => {
    stop();
    void agenda().refresh();
    timer = setInterval(() => {
      if (!document.hidden) void agenda().refresh();
    }, PERIOD_MS);
  };
  cleanups.push(
    useShell.subscribe((s, prev) => {
      if (s.section === prev.section) return;
      if (s.section === "agenda") start();
      else if (prev.section === "agenda") stop();
    }),
  );
  if (useShell.getState().section === "agenda") start();
  cleanups.push(stop);

  return () => {
    for (const c of cleanups.splice(0)) c();
  };
}

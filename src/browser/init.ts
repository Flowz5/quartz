import { useAuth } from "../account/auth-store";
import { hideOverlay } from "../app/overlay";
import { useShell } from "../app/shell-store";
import { usePalette } from "../palette/palette-store";
import * as api from "./api";
import { useBookmarks } from "./bookmarks-store";
import { useBrowser } from "./browser-store";
import type { PageState } from "./model";

/** Branche la page intégrée sur l'interface. À appeler une fois au démarrage ; renvoie la
 *  fonction qui défait tout (tests). */
export function initBrowser(): () => void {
  const browser = () => useBrowser.getState();
  const cleanups: (() => void)[] = [];
  let disposed = false;
  const on = <T>(name: api.BrowserEventName, cb: (p: T) => void) =>
    void api.onBrowserEvent<T>(name, cb).then((fn) => (disposed ? fn() : cleanups.push(fn)));

  // Favoris : suivis pour le compte connecté.
  cleanups.push(
    useAuth.subscribe((s, prev) => {
      const uid = s.user?.uid ?? null;
      if (uid !== (prev.user?.uid ?? null)) useBookmarks.getState().resetFor(uid);
    }),
  );
  const user = useAuth.getState().user;
  if (user) useBookmarks.getState().resetFor(user.uid);

  void api.supported().then(
    (supported) => useBrowser.setState({ supported }),
    () => useBrowser.setState({ supported: false }),
  );

  on<{ loading: boolean; url: string }>("loading", ({ loading, url }) => browser().setLoading(loading, url));
  on<PageState>("history", (page) => browser().setPage(page));
  on<null>("media-off", () => browser().setMediaOff());
  on<null>("crashed", () => browser().setCrashed());
  on<{ name: string; ok: boolean }>("download", ({ name, ok }) =>
    usePalette.getState().showFlash(ok ? `Téléchargé : ${name}` : `Téléchargement échoué : ${name}`),
  );
  on<string>("key", (name) => {
    switch (name) {
      case "palette":
        return useShell.getState().focusPalette();
      case "hide":
        return void hideOverlay();
      case "address":
        return browser().focusAddress();
      case "back":
        return void browser().back();
      case "forward":
        return void browser().forward();
      case "reload":
        return void browser().reload();
      case "external":
        return void browser().external();
    }
  });

  return () => {
    disposed = true;
    cleanups.forEach((fn) => fn());
  };
}

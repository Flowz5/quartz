import {
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  House,
  RotateCw,
  Star,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePalette } from "../palette/palette-store";
import * as api from "./api";
import { findBookmark, siteOf } from "./bookmarks";
import { useBookmarks } from "./bookmarks-store";
import { BrowserHome } from "./BrowserHome";
import { LAST_KEY, useBrowser } from "./browser-store";

const PRASIOLITE = "#8FCBA6";
const ICON_BUTTON =
  "flex size-7 shrink-0 items-center justify-center rounded-md text-q-text-2 hover:bg-q-surface-2 hover:text-q-text disabled:opacity-40 disabled:hover:bg-transparent";
const MEDIA_OFF =
  "Média désactivé après un plantage : installez gst-plugins-good (Arch) ou gstreamer1.0-plugins-good (Ubuntu, Debian).";

/** Section Navigateur : barre au style Quartz, page web native posée sur la zone mesurée
 *  (Linux), bande d'état en bas. Sans page intégrée, la barre ouvre le navigateur système. */
export function BrowserView() {
  const {
    supported,
    page,
    loading,
    mediaOff,
    crashed,
    addressFocus,
    created,
    pending,
    home: homeAsked,
  } = useBrowser();
  const { open, back, forward, reload, external, goHome } =
    useBrowser.getState();
  const flash = usePalette((s) => s.flash);
  const bookmarks = useBookmarks((s) => s.bookmarks);
  const bookmarksLoaded = useBookmarks((s) => s.loaded || !s.uid);
  // Aucune page encore (ni en attente, ni à rouvrir) : l'accueil tient lieu de page.
  const noPage =
    !created &&
    (supported === false || (!pending && !localStorage.getItem(LAST_KEY)));
  const home = homeAsked || noPage;
  const url = home ? "" : page.url;
  const favorite = url ? findBookmark(bookmarks, url) : undefined;

  // Titre du favori tout juste ajouté, modifiable à la place de l'adresse.
  const [titleEdit, setTitleEdit] = useState<{
    id: string;
    original: string;
    value: string;
  } | null>(null);

  const justAdded = useRef<{ id: string; at: number } | null>(null);

  function onStar() {
    const marks = useBookmarks.getState();
    const flashMsg = usePalette.getState().showFlash;
    if (!marks.uid)
      return flashMsg("Connectez-vous pour enregistrer des favoris");
    if (favorite) {
      // Second clic d'un double clic (le champ « Titre » a déjà perdu le focus) : le favori
      // vient d'être ajouté, on le garde.
      if (justAdded.current?.id === favorite.id && Date.now() - justAdded.current.at < 600) return;
      marks.remove(favorite.id);
      return flashMsg("Retiré des favoris");
    }
    const title = page.title?.trim() || siteOf(url);
    const id = marks.add(url, title);
    if (id) {
      justAdded.current = { id, at: Date.now() };
      setTitleEdit({ id, original: title, value: title });
    }
  }

  function endTitleEdit(save: boolean) {
    if (save && titleEdit) {
      const value = titleEdit.value.trim();
      if (value && value !== titleEdit.original)
        useBookmarks.getState().rename(titleEdit.id, value);
    }
    setTitleEdit(null);
  }

  const [text, setText] = useState(url);
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    if (!editing) setText(url);
  }, [url, editing]);

  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (addressFocus > 0) input.current?.select();
  }, [addressFocus]);

  // Zone de la page : la page native suit sa position et sa taille ; taille nulle (section
  // cachée pendant une recherche de la palette) → masquée.
  const area = useRef<HTMLDivElement>(null);
  const sync = useCallback(() => {
    const state = useBrowser.getState();
    if (!area.current || state.supported !== true) return;
    const r = area.current.getBoundingClientRect();
    if (state.home || r.width === 0 || r.height === 0) {
      if (state.created) void api.hide().catch(() => {});
      return;
    }
    const rect = { x: r.left, y: r.top, w: r.width, h: r.height };
    if (state.created) {
      void api
        .show(null, rect)
        .catch((e: unknown) => console.error("Navigateur :", e));
      return;
    }
    const first = state.pending ?? localStorage.getItem(LAST_KEY);
    if (!first) return;
    useBrowser.setState({ created: true, pending: null });
    void api.show(first, rect).catch((e: unknown) => {
      console.error("Navigateur :", e);
      useBrowser.setState({ created: false });
    });
  }, []);

  useEffect(() => {
    const el = area.current;
    if (!el) return;
    const ro = new ResizeObserver(() => sync());
    ro.observe(el);
    return () => {
      ro.disconnect();
      void api.hide().catch(() => {});
    };
  }, [sync]);

  // L'adresse en attente, ou la disponibilité de la page intégrée connue après le montage
  // (section Navigateur rouverte au lancement) : la page est créée sans attendre un
  // redimensionnement.
  useEffect(() => {
    if (pending || supported) sync();
  }, [pending, supported, sync]);

  // Accueil affiché ou quitté : la page native est masquée ou remise en place.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    sync();
  }, [homeAsked, sync]);

  const status = crashed ? null : mediaOff ? MEDIA_OFF : flash;

  return (
    <section className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-1 border-b border-q-border px-3 py-2">
        <button
          type="button"
          aria-label="Précédent"
          className={ICON_BUTTON}
          disabled={homeAsked ? !created : !page.canBack}
          onClick={() => void back()}
        >
          <ArrowLeft size={16} strokeWidth={1.75} />
        </button>
        <button
          type="button"
          aria-label="Suivant"
          className={ICON_BUTTON}
          disabled={home || !page.canForward}
          onClick={() => void forward()}
        >
          <ArrowRight size={16} strokeWidth={1.75} />
        </button>
        <button
          type="button"
          aria-label="Recharger"
          className={ICON_BUTTON}
          disabled={!created}
          onClick={() => void reload()}
        >
          <RotateCw size={15} strokeWidth={1.75} />
        </button>
        <button
          type="button"
          aria-label="Accueil"
          title="Accueil"
          className={ICON_BUTTON}
          onClick={goHome}
        >
          <House size={15} strokeWidth={1.75} />
        </button>
        {titleEdit ? (
          <input
            autoFocus
            aria-label="Titre"
            className="mx-1 min-w-0 flex-1 rounded-md border border-[#8FCBA6] bg-q-bg/60 px-2.5 py-1 text-sm text-q-text outline-none"
            value={titleEdit.value}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) =>
              setTitleEdit({ ...titleEdit, value: e.target.value })
            }
            onBlur={() => endTitleEdit(false)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                endTitleEdit(true);
              } else if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                endTitleEdit(false);
              }
            }}
          />
        ) : (
          <input
            ref={input}
            aria-label="Adresse"
            className="mx-1 min-w-0 flex-1 rounded-md border border-q-border bg-q-bg/60 px-2.5 py-1 text-sm text-q-text outline-none placeholder:text-q-text-2 focus:border-[#8FCBA6]"
            placeholder="Rechercher ou saisir une adresse"
            value={text}
            onFocus={() => setEditing(true)}
            onBlur={() => setEditing(false)}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void open(text);
                input.current?.blur();
              }
            }}
          />
        )}
        {supported !== false && !home && (
          <button
            type="button"
            aria-label={
              favorite ? "Retirer des favoris" : "Ajouter aux favoris"
            }
            title={favorite ? "Retirer des favoris" : "Ajouter aux favoris"}
            className={ICON_BUTTON}
            disabled={!url || !bookmarksLoaded}
            onClick={onStar}
          >
            <Star
              size={15}
              strokeWidth={1.75}
              fill={favorite ? PRASIOLITE : "none"}
              style={favorite ? { color: PRASIOLITE } : undefined}
            />
          </button>
        )}
        <button
          type="button"
          aria-label="Ouvrir dans le navigateur"
          title="Ouvrir dans le navigateur"
          className={ICON_BUTTON}
          disabled={!url}
          onClick={() => void external()}
        >
          <ExternalLink size={15} strokeWidth={1.75} />
        </button>
      </div>
      <div className="h-0.5 shrink-0">
        {loading && (
          <div
            className="h-full w-full animate-pulse"
            style={{ background: PRASIOLITE }}
          />
        )}
      </div>

      <div ref={area} className="relative min-h-0 flex-1">
        {home && <BrowserHome />}
      </div>

      <div className="flex h-7 shrink-0 items-center gap-3 border-t border-q-border px-3 text-xs text-q-text-2">
        {crashed ? (
          <>
            <span className="text-[#E8A3B8]">La page a planté.</span>
            <button
              type="button"
              className="rounded px-1.5 hover:bg-q-surface-2 hover:text-q-text"
              aria-label="Recharger la page"
              onClick={() => void reload()}
            >
              Recharger
            </button>
          </>
        ) : (
          status && <span className="truncate">{status}</span>
        )}
      </div>
    </section>
  );
}

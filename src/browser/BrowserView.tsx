import { ArrowLeft, ArrowRight, ExternalLink, Globe, RotateCw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePalette } from "../palette/palette-store";
import * as api from "./api";
import { LAST_KEY, useBrowser } from "./browser-store";
import { canGo, current } from "./model";

const PRASIOLITE = "#8FCBA6";
const ICON_BUTTON =
  "flex size-7 shrink-0 items-center justify-center rounded-md text-q-text-2 hover:bg-q-surface-2 hover:text-q-text disabled:opacity-40 disabled:hover:bg-transparent";
const MEDIA_OFF =
  "Média désactivé après un plantage : installez gst-plugins-good (Arch) ou gstreamer1.0-plugins-good (Ubuntu, Debian).";

/** Section Navigateur : barre au style Quartz, page web native posée sur la zone mesurée
 *  (Linux), bande d'état en bas. Sans page intégrée, la barre ouvre le navigateur système. */
export function BrowserView() {
  const { supported, history, mediaOff, crashed, addressFocus, created, pending } = useBrowser();
  const { open, back, forward, reload, external } = useBrowser.getState();
  const flash = usePalette((s) => s.flash);
  const entry = current(history);
  const url = entry?.kind === "page" ? entry.url : "";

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
    if (r.width === 0 || r.height === 0) {
      if (state.created) void api.hide().catch(() => {});
      return;
    }
    const rect = { x: r.left, y: r.top, w: r.width, h: r.height };
    if (state.created) {
      void api.show(null, rect).catch((e: unknown) => console.error("Navigateur :", e));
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

  const status = crashed ? null : mediaOff ? MEDIA_OFF : flash;
  const home = !created && supported !== false ? !pending && !localStorage.getItem(LAST_KEY) : !created;

  return (
    <section className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-1 border-b border-q-border px-3 py-2">
        <button type="button" aria-label="Précédent" className={ICON_BUTTON} disabled={!canGo(history, -1)} onClick={() => void back()}>
          <ArrowLeft size={16} strokeWidth={1.75} />
        </button>
        <button type="button" aria-label="Suivant" className={ICON_BUTTON} disabled={!canGo(history, 1)} onClick={() => void forward()}>
          <ArrowRight size={16} strokeWidth={1.75} />
        </button>
        <button type="button" aria-label="Recharger" className={ICON_BUTTON} disabled={!created} onClick={() => void reload()}>
          <RotateCw size={15} strokeWidth={1.75} />
        </button>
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
        <button type="button" aria-label="Ouvrir dans le navigateur" title="Ouvrir dans le navigateur" className={ICON_BUTTON} disabled={!url} onClick={() => void external()}>
          <ExternalLink size={15} strokeWidth={1.75} />
        </button>
      </div>
      <div className="h-0.5 shrink-0">
        {history.loading && <div className="h-full w-full animate-pulse" style={{ background: PRASIOLITE }} />}
      </div>

      <div ref={area} className="relative min-h-0 flex-1">
        {home && (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-q-text-2">
            <Globe size={28} strokeWidth={1.5} style={{ color: PRASIOLITE }} />
            <p className="text-sm">Rechercher ou saisir une adresse</p>
          </div>
        )}
      </div>

      <div className="flex h-7 shrink-0 items-center gap-3 border-t border-q-border px-3 text-xs text-q-text-2">
        {crashed ? (
          <>
            <span className="text-[#E8A3B8]">La page a planté.</span>
            <button type="button" className="rounded px-1.5 hover:bg-q-surface-2 hover:text-q-text" aria-label="Recharger la page" onClick={() => void reload()}>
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

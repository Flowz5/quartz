import { useEffect, useRef } from "react";
import { usePalette } from "../palette/palette-store";
import { PaletteResults } from "../palette/PaletteResults";
import { useMachineSettings } from "../settings/machine-store";
import { usePaletteKeys, usePaletteResults, usePaletteSelection } from "../palette/use-palette";
import { hideOverlay, onOpenSection, onOverlayShown } from "./overlay";
import { PaletteBar } from "./PaletteBar";
import { Rail } from "./Rail";
import { SectionView } from "./SectionView";
import { UpdateBanner } from "../update/UpdateBanner";
import { useShell } from "./shell-store";

export function Shell() {
  const section = useShell((s) => s.section);
  const query = useShell((s) => s.query);
  const setSection = useShell((s) => s.setSection);
  const setQuery = useShell((s) => s.setQuery);
  const paletteRef = useRef<HTMLInputElement>(null);
  const groups = usePaletteResults(query, section);
  usePaletteSelection(groups, query);
  const onPaletteKey = usePaletteKeys(groups);
  const searching = query.trim() !== "";
  const flash = usePalette((s) => s.flash);

  // Réglages machine utiles à la palette (chemin de la vault…).
  useEffect(() => {
    useMachineSettings
      .getState()
      .load()
      .catch((e: unknown) => console.error("Réglages machine illisibles :", e));
  }, []);

  // Focus sur la palette au montage (le premier `overlay-shown` part avant le chargement de
  // la page et n'est jamais reçu), puis à chaque affichage de l'overlay.
  useEffect(() => {
    paletteRef.current?.focus();
    let unlisten: (() => void) | undefined;
    let disposed = false;
    onOverlayShown(() => paletteRef.current?.focus()).then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  // Ouverture d'une section demandée par Rust (entrée « Paramètres » du menu de l'icône).
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let disposed = false;
    onOpenSection((id) => setSection(id)).then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [setSection]);

  // Focus demandé ailleurs (raccourci Ctrl+K relayé par la page du navigateur).
  const paletteFocus = useShell((s) => s.paletteFocus);
  useEffect(() => {
    if (paletteFocus > 0) paletteRef.current?.focus();
  }, [paletteFocus]);

  // Échap : vide la saisie, puis masque. Ctrl+K : retour dans la palette.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        if (useShell.getState().query !== "") setQuery("");
        else void hideOverlay();
      } else if (e.ctrlKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        paletteRef.current?.focus();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [setQuery]);

  return (
    <div className="flex h-full overflow-hidden rounded-[14px] border border-q-border bg-q-surface/97 text-q-text">
      <Rail active={section} onSelect={setSection} />
      <main className="relative flex min-w-0 flex-1 flex-col">
        <PaletteBar ref={paletteRef} value={query} onChange={setQuery} onKeyDown={onPaletteKey} />
        {(searching || section === "home") && <PaletteResults groups={groups} />}
        {/* La section reste montée pendant une recherche, pour la retrouver telle quelle. */}
        {section !== "home" && (
          <div hidden={searching} className="flex min-h-0 flex-1 flex-col">
            <SectionView id={section} />
          </div>
        )}
        <UpdateBanner />
        {/* Indication brève (« Copié », « Ajouté à Inbox »), visible quelle que soit la vue. */}
        {flash && section !== "browser" && (
          <div role="status" aria-label="Indication" className="absolute right-4 bottom-4 rounded-md border border-q-border bg-q-surface-2 px-2.5 py-1 text-xs text-q-text-2">
            {flash}
          </div>
        )}
      </main>
    </div>
  );
}

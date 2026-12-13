import { useEffect, useRef } from "react";
import { hideOverlay, onOpenSection, onOverlayShown } from "./overlay";
import { PaletteBar } from "./PaletteBar";
import { Rail } from "./Rail";
import { SectionView } from "./SectionView";
import { useShell } from "./shell-store";

export function Shell() {
  const section = useShell((s) => s.section);
  const query = useShell((s) => s.query);
  const setSection = useShell((s) => s.setSection);
  const setQuery = useShell((s) => s.setQuery);
  const paletteRef = useRef<HTMLInputElement>(null);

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
      <main className="flex min-w-0 flex-1 flex-col">
        <PaletteBar ref={paletteRef} value={query} onChange={setQuery} />
        <SectionView id={section} />
      </main>
    </div>
  );
}

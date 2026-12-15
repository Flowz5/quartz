import { useEffect, useRef } from "react";

/** Échap (et Ctrl+Entrée) pour une fiche ou un formulaire. En capture sur window : passe avant le
 *  shell, quel que soit l'élément qui a le focus, et Échap ne masque donc jamais Quartz. */
export function useCardKeys(onEscape: () => void, onSubmit?: () => void): void {
  const handlers = useRef({ onEscape, onSubmit });
  handlers.current = { onEscape, onSubmit };

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        handlers.current.onEscape();
      } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && handlers.current.onSubmit) {
        e.preventDefault();
        e.stopPropagation();
        handlers.current.onSubmit();
      }
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);
}

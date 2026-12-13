import { useEffect, useState } from "react";
import { formatShortcut, toAccelerator } from "./accelerator";

interface ShortcutFieldProps {
  /** Raccourci effectif à afficher. */
  value: string;
  /** Enregistre la combinaison capturée ; rejette avec le message d'erreur. */
  onChange(accelerator: string): Promise<void>;
  onReset(): Promise<void>;
}

export function ShortcutField({ value, onChange, onReset }: ShortcutFieldProps) {
  const [capturing, setCapturing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!capturing) return;
    // Phase de capture + arrêt de la propagation : ni le Échap global du shell (qui masquerait
    // l'overlay) ni les autres raccourcis de l'interface ne voient ces touches.
    function onKeyDown(e: KeyboardEvent) {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") {
        setCapturing(false);
        return;
      }
      const accelerator = toAccelerator(e);
      if (!accelerator) return;
      setCapturing(false);
      onChange(accelerator).then(
        () => setError(null),
        (err: unknown) => setError(String(err)),
      );
    }
    // Quartz masqué ou autre fenêtre au premier plan : on abandonne la capture, sinon elle
    // avalerait les touches à la réouverture (et Ctrl+K deviendrait le raccourci global).
    const cancel = () => setCapturing(false);
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("blur", cancel);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("blur", cancel);
    };
  }, [capturing, onChange]);

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <kbd className="min-w-40 rounded-md border border-q-border bg-q-surface-2 px-2 py-1 font-sans text-sm text-q-text">
          {capturing ? "Appuyez sur une combinaison…" : formatShortcut(value)}
        </kbd>
        {!capturing && (
          <>
            <button type="button" className={BUTTON} onClick={() => { setError(null); setCapturing(true); }}>
              Modifier
            </button>
            <button type="button" className={BUTTON} onClick={() => onReset().then(() => setError(null), (err: unknown) => setError(String(err)))}>
              Rétablir le défaut
            </button>
          </>
        )}
      </div>
      {error && (
        <p role="alert" className="text-xs text-[#E8A3B8]">
          {error}
        </p>
      )}
    </div>
  );
}

export const BUTTON =
  "rounded-md border border-q-border bg-q-surface-2 px-2.5 py-1 text-sm text-q-text transition-colors hover:border-q-text-2";

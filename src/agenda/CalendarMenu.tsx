import { ChevronDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { CalendarPicker } from "./CalendarPicker";

/** Menu « Agendas » de l'en-tête. Échap le ferme sans masquer Quartz. */
export function CalendarMenu() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    }
    function onClick(e: MouseEvent) {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    }
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("mousedown", onClick);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("mousedown", onClick);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-1 rounded-md px-2 py-1 text-xs text-q-text-2 hover:bg-q-surface-2 hover:text-q-text"
      >
        Agendas
        <ChevronDown size={12} />
      </button>
      {open && (
        <div className="absolute top-full right-0 z-20 mt-1 max-h-80 overflow-y-auto rounded-[10px] border border-q-border bg-q-surface p-1.5 shadow-xl">
          <CalendarPicker />
        </div>
      )}
    </div>
  );
}

import { Search } from "lucide-react";
import type { KeyboardEvent, Ref } from "react";

interface PaletteBarProps {
  value: string;
  onChange(value: string): void;
  onKeyDown?(e: KeyboardEvent<HTMLInputElement>): void;
  ref?: Ref<HTMLInputElement>;
}

export function PaletteBar({ value, onChange, onKeyDown, ref }: PaletteBarProps) {
  return (
    <div className="flex items-center gap-3 border-b border-q-border px-4 py-3">
      <Search size={18} strokeWidth={1.75} className="shrink-0 text-q-text-2" />
      <input
        ref={ref}
        type="search"
        aria-label="Palette"
        value={value}
        onChange={(e) => onChange(e.currentTarget.value)}
        onKeyDown={onKeyDown}
        placeholder="Rechercher ou taper une commande…"
        spellCheck={false}
        autoComplete="off"
        className="min-w-0 flex-1 bg-transparent text-[15px] text-q-text outline-none placeholder:text-q-text-2 [&::-webkit-search-cancel-button]:hidden"
      />
      <kbd className="shrink-0 rounded-md border border-q-border bg-q-surface-2 px-1.5 py-0.5 font-sans text-[11px] text-q-text-2">
        Ctrl K
      </kbd>
    </div>
  );
}

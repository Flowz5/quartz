import { SECTIONS, type Section, type SectionId } from "./sections";

interface RailProps {
  active: SectionId;
  onSelect(id: SectionId): void;
}

function RailButton({ section, active, onSelect }: { section: Section; active: boolean; onSelect(id: SectionId): void }) {
  const Icon = section.icon;
  return (
    <button
      type="button"
      aria-label={section.label}
      aria-current={active ? "page" : undefined}
      title={section.label}
      onClick={() => onSelect(section.id)}
      className="flex size-9 items-center justify-center rounded-lg text-q-text-2 transition-colors hover:bg-q-surface-2 hover:text-q-text"
      // Couleur de la section, et fond de la même couleur à 15 % (color-mix : la couleur peut être
      // une variable CSS, comme l'accent pour l'Accueil).
      style={
        active
          ? { color: section.color, backgroundColor: `color-mix(in srgb, ${section.color} 15%, transparent)` }
          : undefined
      }
    >
      <Icon size={18} strokeWidth={1.75} />
    </button>
  );
}

export function Rail({ active, onSelect }: RailProps) {
  const top = SECTIONS.filter((s) => s.placement === "top");
  const bottom = SECTIONS.filter((s) => s.placement === "bottom");
  return (
    <nav aria-label="Sections" className="flex w-12 shrink-0 flex-col items-center gap-1 bg-q-bg py-3">
      {top.map((s) => (
        <RailButton key={s.id} section={s} active={s.id === active} onSelect={onSelect} />
      ))}
      <div className="flex-1" />
      {bottom.map((s) => (
        <RailButton key={s.id} section={s} active={s.id === active} onSelect={onSelect} />
      ))}
    </nav>
  );
}

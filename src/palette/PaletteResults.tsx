import { useMemo } from "react";
import { executeItem } from "./execute";
import { usePalette } from "./palette-store";
import type { ResultGroup, ScoredItem } from "./types";
import { currentItem } from "./use-palette";

function Title({ item }: { item: ScoredItem }) {
  if (item.positions.length === 0) return <>{item.title}</>;
  const marked = new Set(item.positions);
  return (
    <>
      {item.title.split("").map((c, i) =>
        marked.has(i) ? (
          <span key={i} className="font-semibold text-q-text">
            {c}
          </span>
        ) : (
          c
        ),
      )}
    </>
  );
}

function Row({ item, selected }: { item: ScoredItem; selected: boolean }) {
  const secondary = usePalette((s) => s.secondary);
  const Icon = item.icon;
  return (
    <>
      <div
        role="option"
        aria-selected={selected}
        onMouseEnter={() => usePalette.getState().select(item.id)}
        // Garde le focus dans la barre de saisie.
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => void executeItem(item, item.primary)}
        className="flex cursor-default items-center gap-3 rounded-md px-3 py-2"
        style={selected ? { backgroundColor: `color-mix(in srgb, ${item.color} 12%, transparent)` } : undefined}
      >
        <Icon size={16} strokeWidth={1.75} className="shrink-0" style={{ color: item.color }} />
        <span className="min-w-0 truncate text-sm text-q-text/90">
          <Title item={item} />
        </span>
        {item.subtitle && <span className="truncate text-xs text-q-text-2">{item.subtitle}</span>}
        {selected && <span className="ml-auto shrink-0 text-xs text-q-text-2">Entrée {item.primary.label.toLowerCase()}</span>}
      </div>
      {selected && secondary !== null && item.secondary && (
        <div className="mb-1 ml-9 flex flex-col gap-0.5 border-l border-q-border pl-2">
          {item.secondary.map((action, i) => (
            <div
              key={action.label}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => void executeItem(item, action)}
              className={`cursor-default rounded px-2 py-1 text-xs ${i === secondary ? "bg-q-surface-2 text-q-text" : "text-q-text-2"}`}
            >
              {action.label}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

export function PaletteResults({ groups }: { groups: ResultGroup[] }) {
  const selectedId = usePalette((s) => s.selectedId);
  const flash = usePalette((s) => s.flash);
  const selected = useMemo(() => currentItem(groups.flatMap((g) => g.items), selectedId), [groups, selectedId]);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-auto p-3">
      <div role="listbox" aria-label="Résultats" className="flex flex-col gap-3">
        {groups.length === 0 && <p className="px-3 py-2 text-sm text-q-text-2">Aucun résultat</p>}
        {groups.map((group) => (
          <div key={group.providerId} role="group" aria-label={group.title} className="flex flex-col">
            <div className="mb-1 px-3 text-xs font-semibold uppercase tracking-wide text-q-text-2">{group.title}</div>
            {group.items.map((item) => (
              <Row key={item.id} item={item} selected={item === selected} />
            ))}
          </div>
        ))}
      </div>
      {flash && (
        <div role="status" className="mt-auto self-end rounded-md bg-q-surface-2 px-2.5 py-1 text-xs text-q-text-2">
          {flash}
        </div>
      )}
    </div>
  );
}

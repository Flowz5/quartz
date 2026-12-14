import type { AgendaEvent } from "./google";

const TIME = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });

/** Événement en une ligne (vue mois, bandeau de la semaine). */
export function EventChip({ event, color, onOpen }: { event: AgendaEvent; color: string; onOpen(e: AgendaEvent): void }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onOpen(event);
      }}
      className="flex w-full min-w-0 items-center gap-1 rounded-r border-l-[3px] px-1 text-left text-xs text-q-text hover:brightness-125"
      style={{ borderColor: color, backgroundColor: `${color}26` }}
    >
      {!event.allDay && <span className="shrink-0 text-q-text-2">{TIME.format(event.start)}</span>}
      <span className="truncate">{event.title}</span>
    </button>
  );
}

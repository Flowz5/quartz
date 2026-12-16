import { openUrl } from "@tauri-apps/plugin-opener";
import { ExternalLink, MapPin, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { BUTTON } from "../settings/ShortcutField";
import { addDays } from "./dates";
import { useAgenda } from "./agenda-store";
import { calendarColors, DEFAULT_COLOR } from "./colors-of";
import { eventDraftFrom } from "./drafts";
import { writeError } from "./form-ui";
import { useCardKeys } from "../app/use-card-keys";
import type { AgendaEvent, Calendar } from "./google";

const DAY = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" });
const TIME = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });
const URL_RE = /(https?:\/\/[^\s<>"]+)/g;

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

export function whenText(e: AgendaEvent): string {
  if (e.allDay) {
    const last = addDays(e.end, -1);
    const days = sameDay(e.start, last) || last < e.start ? DAY.format(e.start) : `${DAY.format(e.start)} – ${DAY.format(last)}`;
    return `${days} · Toute la journée`;
  }
  if (sameDay(e.start, e.end)) return `${DAY.format(e.start)} · ${TIME.format(e.start)} – ${TIME.format(e.end)}`;
  return `${DAY.format(e.start)} ${TIME.format(e.start)} – ${DAY.format(e.end)} ${TIME.format(e.end)}`;
}

/** Description Google (souvent du HTML) en texte brut : jamais rendue comme HTML. */
function plainText(html: string): string {
  const withBreaks = html.replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n");
  return (new DOMParser().parseFromString(withBreaks, "text/html").body.textContent ?? "").trim();
}

function Linkified({ text }: { text: string }) {
  return (
    <>
      {text.split(URL_RE).map((part, i) =>
        i % 2 === 1 ? (
          <a
            key={i}
            href={part}
            onClick={(e) => {
              e.preventDefault();
              void openUrl(part);
            }}
            className="break-all text-[#A98BE0] underline"
          >
            {part}
          </a>
        ) : (
          part
        ),
      )}
    </>
  );
}

function Line({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-start gap-2 text-sm text-q-text">
      <span className="mt-0.5 shrink-0 text-q-text-2">{icon}</span>
      <span className="min-w-0">{children}</span>
    </div>
  );
}

/** Fiche d'un événement. Modifier et Supprimer si l'agenda est modifiable. Échap la ferme sans masquer Quartz. */
export function EventCard({ event, calendar, onClose }: { event: AgendaEvent; calendar?: Calendar; onClose(): void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const color = calendar ? (calendarColors([calendar]).get(calendar.id) ?? DEFAULT_COLOR) : DEFAULT_COLOR;
  const writable = !!calendar?.writable;

  useEffect(() => ref.current?.focus(), []);
  useCardKeys(onClose);

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await useAgenda.getState().deleteEvent(event);
      onClose();
    } catch (e) {
      setError(writeError(e, "suppression"));
      setBusy(false);
    }
  }

  const description = event.description ? plainText(event.description) : "";

  return (
    <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/30" onClick={onClose}>
      <div
        ref={ref}
        role="dialog"
        aria-label={event.title}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[80%] w-[26rem] flex-col gap-3 overflow-y-auto rounded-[12px] border border-q-border bg-q-surface p-4 shadow-xl outline-none"
      >
        <div className="flex items-start gap-2">
          <span className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
          <h2 className="flex-1 text-base font-semibold text-q-text">{event.title}</h2>
          <button type="button" aria-label="Fermer" onClick={onClose} className="rounded p-0.5 text-q-text-2 hover:bg-q-surface-2 hover:text-q-text">
            <X size={16} />
          </button>
        </div>
        <p className="text-sm text-q-text-2">{whenText(event)}</p>
        {calendar && <p className="text-xs text-q-text-2">{calendar.name}</p>}
        {event.recurring && <p className="text-xs text-q-text-2">Occurrence d'une série</p>}
        {event.location && <Line icon={<MapPin size={14} />}>{event.location}</Line>}
        {description && (
          <p className="whitespace-pre-wrap text-sm text-q-text">
            <Linkified text={description} />
          </p>
        )}
        {event.link && (
          <button type="button" className={`${BUTTON} flex items-center gap-1.5 self-start`} onClick={() => void openUrl(event.link!)}>
            <ExternalLink size={14} />
            {event.recurring ? "Modifier la série dans Google Agenda" : "Ouvrir dans Google Agenda"}
          </button>
        )}
        {error && (
          <p role="alert" className="text-sm text-[#E8A3B8]">
            {error}
          </p>
        )}
        {writable &&
          (confirming ? (
            <div className="flex items-center justify-end gap-2">
              <span className="flex-1 text-sm text-q-text">
                {event.recurring ? "Supprimer cette occurrence ?" : "Supprimer cet événement ?"}
              </span>
              <button type="button" className={BUTTON} disabled={busy} onClick={() => setConfirming(false)}>
                Annuler
              </button>
              <button type="button" className={`${BUTTON} border-[#E8A3B8]`} disabled={busy} onClick={() => void remove()}>
                Supprimer
              </button>
            </div>
          ) : (
            <div className="flex justify-end gap-2">
              <button type="button" className={BUTTON} onClick={() => setConfirming(true)}>
                Supprimer
              </button>
              <button
                type="button"
                className={BUTTON}
                onClick={() => useAgenda.getState().openCard({ kind: "event-form", draft: eventDraftFrom(event), existing: event })}
              >
                Modifier
              </button>
            </div>
          ))}
      </div>
    </div>
  );
}

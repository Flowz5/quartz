import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { BUTTON } from "../settings/ShortcutField";
import { useAgenda } from "./agenda-store";
import { newTaskDraft, validateEvent, type EventDraft } from "./drafts";
import { Field, FIELD, KindSwitch, Sheet, writeError } from "./form-ui";
import type { AgendaEvent } from "./google";
import { useCardKeys } from "../app/use-card-keys";

/** Formulaire d'événement (création ou modification d'une occurrence). */
export function EventForm({ draft: initial, existing }: { draft: EventDraft; existing?: AgendaEvent }) {
  const [d, setD] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const title = useRef<HTMLInputElement>(null);
  const calendars = useAgenda((s) => s.calendars);
  const writable = calendars.filter((c) => c.writable);
  const set = (patch: Partial<EventDraft>) => setD((prev) => ({ ...prev, ...patch }));
  const close = () => useAgenda.getState().closeCard();

  useEffect(() => title.current?.focus(), []);

  async function save() {
    if (saving) return;
    const invalid = validateEvent(d);
    if (invalid) return setError(invalid);
    setError(null);
    setSaving(true);
    try {
      await useAgenda.getState().saveEvent(d, existing);
      close();
    } catch (e) {
      setError(writeError(e));
      setSaving(false);
    }
  }

  useCardKeys(close, () => void save());

  function toTask() {
    const { openCard, defaultListId } = useAgenda.getState();
    const listId = defaultListId();
    if (!listId) return setError("Aucune liste de tâches");
    openCard({ kind: "task-form", draft: { ...newTaskDraft(d.startDate, listId), title: d.title } });
  }

  return (
    <Sheet label={existing ? `Modifier ${existing.title}` : "Nouvel événement"} onClose={close}>
      <div className="flex items-center gap-2">
        {existing ? (
          <h2 className="flex-1 text-base font-semibold text-q-text">Modifier l'événement</h2>
        ) : (
          <div className="flex-1">
            <KindSwitch kind="event" onTask={toTask} />
          </div>
        )}
        <button type="button" aria-label="Fermer" onClick={close} className="rounded p-0.5 text-q-text-2 hover:bg-q-surface-2 hover:text-q-text">
          <X size={16} />
        </button>
      </div>
      <fieldset disabled={saving} className="flex flex-col gap-3">
        <Field label="Titre">
          <input ref={title} className={FIELD} value={d.title} onChange={(e) => set({ title: e.target.value })} />
        </Field>
        <label className="flex items-center gap-2 text-sm text-q-text">
          <input type="checkbox" checked={d.allDay} onChange={(e) => set({ allDay: e.target.checked })} />
          Toute la journée
        </label>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Date de début">
            <input type="date" className={FIELD} value={d.startDate} onChange={(e) => set({ startDate: e.target.value })} />
          </Field>
          {d.allDay ? (
            <Field label="Date de fin">
              <input type="date" className={FIELD} value={d.endDate} onChange={(e) => set({ endDate: e.target.value })} />
            </Field>
          ) : (
            <Field label="Heure de début">
              <input type="time" className={FIELD} value={d.startTime} onChange={(e) => set({ startTime: e.target.value })} />
            </Field>
          )}
          {!d.allDay && (
            <>
              <Field label="Date de fin">
                <input type="date" className={FIELD} value={d.endDate} onChange={(e) => set({ endDate: e.target.value })} />
              </Field>
              <Field label="Heure de fin">
                <input type="time" className={FIELD} value={d.endTime} onChange={(e) => set({ endTime: e.target.value })} />
              </Field>
            </>
          )}
        </div>
        {existing ? (
          <p className="text-xs text-q-text-2">
            Agenda : <span className="text-q-text">{calendars.find((c) => c.id === existing.calendarId)?.name ?? existing.calendarId}</span>
          </p>
        ) : (
          <Field label="Agenda">
            <select className={FIELD} value={d.calendarId} onChange={(e) => set({ calendarId: e.target.value })}>
              {writable.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Lieu">
          <input className={FIELD} value={d.location} onChange={(e) => set({ location: e.target.value })} />
        </Field>
        <Field label="Description">
          <textarea rows={3} className={FIELD} value={d.description} onChange={(e) => set({ description: e.target.value })} />
        </Field>
      </fieldset>
      {error && (
        <p role="alert" className="text-sm text-[#E8A3B8]">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" className={BUTTON} onClick={close} disabled={saving}>
          Annuler
        </button>
        <button type="button" className={`${BUTTON} border-[#A98BE0]`} onClick={() => void save()} disabled={saving}>
          {saving ? "Enregistrement…" : "Enregistrer"}
        </button>
      </div>
    </Sheet>
  );
}

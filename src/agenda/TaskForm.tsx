import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { BUTTON } from "../settings/ShortcutField";
import { useAgenda } from "./agenda-store";
import { fromYmd } from "./dates";
import { newEventDraft, validateTask, type TaskDraft } from "./drafts";
import { Field, FIELD, KindSwitch, Sheet, writeError } from "./form-ui";
import type { Task } from "./google";
import { useCardKeys } from "../app/use-card-keys";

/** Formulaire de tâche (création ou modification). La liste ne se choisit qu'à la création. */
export function TaskForm({ draft: initial, existing }: { draft: TaskDraft; existing?: Task }) {
  const [d, setD] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const title = useRef<HTMLInputElement>(null);
  const lists = useAgenda((s) => s.taskLists);
  const set = (patch: Partial<TaskDraft>) => setD((prev) => ({ ...prev, ...patch }));
  const close = () => useAgenda.getState().closeCard();

  useEffect(() => title.current?.focus(), []);

  async function save() {
    if (saving) return;
    const invalid = validateTask(d);
    if (invalid) return setError(invalid);
    setError(null);
    setSaving(true);
    try {
      await useAgenda.getState().saveTask(d, existing);
      close();
    } catch (e) {
      setError(writeError(e));
      setSaving(false);
    }
  }

  useCardKeys(close, () => void save());

  function toEvent() {
    const { openCard, defaultCalendarId } = useAgenda.getState();
    const calendarId = defaultCalendarId();
    if (!calendarId) return setError("Aucun agenda modifiable");
    openCard({ kind: "event-form", draft: { ...newEventDraft(d.due ? fromYmd(d.due) : new Date(), calendarId), title: d.title } });
  }

  return (
    <Sheet label={existing ? `Modifier ${existing.title}` : "Nouvelle tâche"} onClose={close}>
      <div className="flex items-center gap-2">
        {existing ? (
          <h2 className="flex-1 text-base font-semibold text-q-text">Modifier la tâche</h2>
        ) : (
          <div className="flex-1">
            <KindSwitch kind="task" onEvent={toEvent} />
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
        <div className="flex items-end gap-2">
          <Field label="Échéance">
            <input type="date" className={FIELD} value={d.due ?? ""} onChange={(e) => set({ due: e.target.value || null })} />
          </Field>
          <button type="button" className={BUTTON} onClick={() => set({ due: null })}>
            Sans date
          </button>
        </div>
        {existing ? (
          <p className="text-xs text-q-text-2">
            Liste : <span className="text-q-text">{lists.find((l) => l.id === existing.listId)?.name ?? "Tâches"}</span>
          </p>
        ) : (
          <Field label="Liste">
            <select className={FIELD} value={d.listId} onChange={(e) => set({ listId: e.target.value })}>
              {lists.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Notes">
          <textarea rows={3} className={FIELD} value={d.notes} onChange={(e) => set({ notes: e.target.value })} />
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

import { X } from "lucide-react";
import { useState } from "react";
import { BUTTON } from "../settings/ShortcutField";
import { useAgenda } from "./agenda-store";
import { fromYmd } from "./dates";
import { taskDraftFrom } from "./drafts";
import { Sheet, writeError } from "./form-ui";
import type { Task } from "./google";
import { useCardKeys } from "../app/use-card-keys";

const DAY = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" });

/** Fiche d'une tâche : échéance, liste, notes ; Modifier, Supprimer. */
export function TaskCard({ task }: { task: Task }) {
  const lists = useAgenda((s) => s.taskLists);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const close = () => useAgenda.getState().closeCard();
  useCardKeys(close);

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await useAgenda.getState().deleteTask(task);
      close();
    } catch (e) {
      setError(writeError(e, "suppression"));
      setBusy(false);
    }
  }

  return (
    <Sheet label={task.title} onClose={close}>
      <div className="flex items-start gap-2">
        <h2 className={`flex-1 text-base font-semibold ${task.done ? "text-q-text-2 line-through" : "text-q-text"}`}>{task.title}</h2>
        <button type="button" aria-label="Fermer" onClick={close} className="rounded p-0.5 text-q-text-2 hover:bg-q-surface-2 hover:text-q-text">
          <X size={16} />
        </button>
      </div>
      <p className="text-sm text-q-text-2">
        {task.due ? DAY.format(fromYmd(task.due)) : "Sans date"} · {task.done ? "Faite" : "À faire"}
      </p>
      <p className="text-xs text-q-text-2">{lists.find((l) => l.id === task.listId)?.name ?? "Tâches"}</p>
      {task.notes && <p className="whitespace-pre-wrap text-sm text-q-text">{task.notes}</p>}
      {error && (
        <p role="alert" className="text-sm text-[#E8A3B8]">
          {error}
        </p>
      )}
      {confirming ? (
        <div className="flex items-center justify-end gap-2">
          <span className="flex-1 text-sm text-q-text">Supprimer cette tâche ?</span>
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
            onClick={() => useAgenda.getState().openCard({ kind: "task-form", draft: taskDraftFrom(task), existing: task })}
          >
            Modifier
          </button>
        </div>
      )}
    </Sheet>
  );
}

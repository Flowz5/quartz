import { Circle, CircleCheck } from "lucide-react";
import { useAgenda } from "./agenda-store";
import type { Task } from "./google";

/** Tâche cochable. `compact` : ligne courte dans une case du calendrier. */
export function TaskItem({ task, compact = false, detail }: { task: Task; compact?: boolean; detail?: string }) {
  const pending = useAgenda((s) => !!s.pending[task.id]);
  const Icon = task.done ? CircleCheck : Circle;
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={task.done}
      aria-label={task.title}
      disabled={pending}
      onClick={(e) => {
        e.stopPropagation();
        void useAgenda.getState().toggleTask(task);
      }}
      className={`flex w-full min-w-0 items-start gap-1.5 rounded text-left hover:bg-q-surface-2 disabled:opacity-60 ${compact ? "px-1 text-xs" : "px-1.5 py-1 text-sm"}`}
    >
      <Icon size={compact ? 12 : 14} className={`mt-[2px] shrink-0 ${task.done ? "text-q-text-2" : "text-[#A98BE0]"}`} />
      <span className="flex min-w-0 flex-col">
        <span className={`truncate ${task.done ? "text-q-text-2 line-through" : "text-q-text"}`}>{task.title}</span>
        {detail && <span className="truncate text-xs text-q-text-2">{detail}</span>}
      </span>
    </button>
  );
}

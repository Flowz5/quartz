import { fromYmd } from "./dates";
import type { Task, TaskList } from "./google";
import { overdue, undated } from "./layout";
import { TaskItem } from "./TaskItem";

const SHORT = new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", month: "short" });

function Heading({ children }: { children: string }) {
  return <h3 className="px-1.5 pt-2 pb-1 text-xs font-semibold uppercase tracking-wide text-q-text-2">{children}</h3>;
}

/** Colonne de droite : tâches en retard et sans date. */
export function TaskColumn({ tasks, lists }: { tasks: Task[]; lists: TaskList[] }) {
  const late = overdue(tasks, new Date());
  const loose = undated(tasks);
  const shownLists = new Set(tasks.map((t) => t.listId));
  const listName = (t: Task) => (shownLists.size > 1 ? lists.find((l) => l.id === t.listId)?.name : undefined);
  const detail = (t: Task, date?: string) => [date, listName(t)].filter(Boolean).join(" · ") || undefined;

  return (
    <aside aria-label="Tâches" className="flex w-60 shrink-0 flex-col overflow-y-auto border-l border-q-border px-2 py-2">
      <Heading>En retard</Heading>
      {late.length === 0 ? (
        <p className="px-1.5 text-sm text-q-text-2">Rien en retard.</p>
      ) : (
        late.map((t) => <TaskItem key={`${t.listId}/${t.id}`} task={t} detail={detail(t, SHORT.format(fromYmd(t.due!)))} />)
      )}
      {loose.length > 0 && (
        <>
          <Heading>Sans date</Heading>
          {loose.map((t) => (
            <TaskItem key={`${t.listId}/${t.id}`} task={t} detail={detail(t)} />
          ))}
        </>
      )}
    </aside>
  );
}

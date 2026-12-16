import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useMemo, type KeyboardEvent, type ReactNode } from "react";
import { useAuth } from "../account/auth-store";
import { useShell } from "../app/shell-store";
import { BUTTON } from "../settings/ShortcutField";
import { useAgenda, visibleEvents, visibleTasks } from "./agenda-store";
import { CalendarMenu } from "./CalendarMenu";
import { calendarColors } from "./colors-of";
import { fromYmd, periodTitle, relativeAgo, windowMonths, ymd } from "./dates";
import { newEventDraft, newTaskDraft } from "./drafts";
import type { AgendaEvent } from "./google";
import { EventCard } from "./EventCard";
import { EventForm } from "./EventForm";
import { MonthView } from "./MonthView";
import { TaskCard } from "./TaskCard";
import { TaskColumn } from "./TaskColumn";
import { TaskForm } from "./TaskForm";
import { WeekView } from "./WeekView";

const MESSAGE_MS = 4000;
const ICON_BUTTON = "flex size-7 items-center justify-center rounded-md text-q-text-2 hover:bg-q-surface-2 hover:text-q-text";

function Centered({ title, action, onAction }: { title: string; action?: string; onAction?(): void }) {
  return (
    <section aria-label="Agenda" className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-base font-semibold text-q-text">{title}</h1>
      {action && (
        <button type="button" className={BUTTON} onClick={onAction}>
          {action}
        </button>
      )}
    </section>
  );
}

function Toggle({ pressed, onClick, children }: { pressed: boolean; onClick(): void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={`rounded px-2.5 py-0.5 text-xs ${pressed ? "bg-q-surface-2 text-q-text" : "text-q-text-2 hover:text-q-text"}`}
    >
      {children}
    </button>
  );
}

function Status() {
  const loading = useAgenda((s) => s.loading);
  const offline = useAgenda((s) => s.offline);
  const updatedAt = useAgenda((s) => s.updatedAt);
  const message = useAgenda((s) => s.message);
  const error = useAgenda((s) => s.error);

  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => useAgenda.getState().clearMessage(), MESSAGE_MS);
    return () => clearTimeout(t);
  }, [message]);

  const text =
    message ??
    (loading ? "Mise à jour…" : error ? `Google : ${error}` : offline ? `Hors ligne · mis à jour ${updatedAt ? relativeAgo(updatedAt, Date.now()) : "jamais"}` : null);
  if (!text) return null;
  return (
    <div role="status" title={text} className="absolute right-[15.5rem] bottom-3 max-w-[60%] truncate rounded-md border border-q-border bg-q-surface-2 px-2.5 py-1 text-xs text-q-text-2">
      {text}
    </div>
  );
}

export function AgendaView() {
  const connected = useAuth((s) => !!s.user && s.googleConnected);
  const authLoading = useAuth((s) => s.status === "loading");
  const cachedUid = useAgenda((s) => s.uid);
  const hiddenCalendars = useAuth((s) => s.settings.hiddenCalendars);
  const hiddenTaskLists = useAuth((s) => s.settings.hiddenTaskLists);
  const access = useAgenda((s) => s.access);
  const view = useAgenda((s) => s.view);
  const anchorKey = useAgenda((s) => s.anchor);
  const events = useAgenda((s) => s.events);
  const allTasks = useAgenda((s) => s.tasks);
  const calendars = useAgenda((s) => s.calendars);
  const taskLists = useAgenda((s) => s.taskLists);
  const loading = useAgenda((s) => s.loading);
  const card = useAgenda((s) => s.card);

  const anchor = useMemo(() => fromYmd(anchorKey), [anchorKey]);
  const shown = useMemo(() => visibleEvents({ view, anchor: anchorKey, events }, hiddenCalendars), [view, anchorKey, events, hiddenCalendars]);
  const tasks = useMemo(() => visibleTasks({ tasks: allTasks }, hiddenTaskLists), [allTasks, hiddenTaskLists]);
  const colors = useMemo(() => calendarColors(calendars), [calendars]);
  const { move, setView, goToday, goTo, openCard, closeCard } = useAgenda.getState();
  const openEvent = (event: AgendaEvent) => openCard({ kind: "event", event });

  /** Clic sur un jour (mois) ou un créneau (semaine) : événement si un agenda est modifiable, sinon tâche. */
  function createAt(day: Date, minutes?: number) {
    const { defaultCalendarId, defaultListId } = useAgenda.getState();
    const calendarId = defaultCalendarId();
    if (calendarId) return openCard({ kind: "event-form", draft: newEventDraft(day, calendarId, minutes) });
    const listId = defaultListId();
    if (listId) openCard({ kind: "task-form", draft: newTaskDraft(ymd(day), listId) });
  }
  const openComptes = () => useShell.getState().openSettings("comptes");

  if (access === "lost") return <Centered title="Accès Google perdu" action="Reconnecter Google" onAction={openComptes} />;
  // Au lancement, le compte se charge : la copie locale s'affiche si elle existe, sans écran de connexion fugace.
  if (authLoading && !cachedUid) return <Centered title="Chargement…" />;
  if (!authLoading && !connected) return <Centered title="Agenda Google non connecté" action="Connecter Google" onAction={openComptes} />;

  const firstLoad = loading && calendars.length === 0 && windowMonths(view, anchor).every((m) => !(m in events));

  function onKeyDown(e: KeyboardEvent) {
    const t = e.target as HTMLElement;
    if (e.ctrlKey || e.metaKey || e.altKey || t.closest("input, textarea, [contenteditable='true']")) return;
    const act: Record<string, () => void> = {
      ArrowLeft: () => move(-1),
      ArrowRight: () => move(1),
      t: goToday,
      m: () => setView("month"),
      s: () => setView("week"),
    };
    const run = act[e.key];
    if (run) {
      e.preventDefault();
      run();
    }
  }

  return (
    <section aria-label="Agenda" tabIndex={-1} onKeyDown={onKeyDown} className="relative flex min-h-0 flex-1 outline-none">
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-2 border-b border-q-border px-4 py-2">
          <button type="button" aria-label="Période précédente" className={ICON_BUTTON} onClick={() => move(-1)}>
            <ChevronLeft size={16} />
          </button>
          <button type="button" aria-label="Période suivante" className={ICON_BUTTON} onClick={() => move(1)}>
            <ChevronRight size={16} />
          </button>
          <button type="button" className={BUTTON} onClick={goToday}>
            Aujourd'hui
          </button>
          <h1 className="ml-2 flex-1 text-base font-semibold text-q-text">{periodTitle(view, anchor)}</h1>
          <CalendarMenu />
          <div className="flex rounded-md border border-q-border p-0.5">
            <Toggle pressed={view === "month"} onClick={() => setView("month")}>
              Mois
            </Toggle>
            <Toggle pressed={view === "week"} onClick={() => setView("week")}>
              Semaine
            </Toggle>
          </div>
        </header>
        {firstLoad ? (
          <p className="p-6 text-sm text-q-text-2">Chargement…</p>
        ) : view === "week" ? (
          <WeekView anchor={anchor} events={shown} tasks={tasks} colors={colors} onOpenEvent={openEvent} onCreateAt={createAt} />
        ) : (
          <MonthView
            anchor={anchor}
            events={shown}
            tasks={tasks}
            colors={colors}
            onOpenEvent={openEvent}
            onMore={(day) => goTo(day, "week")}
            onCreateAt={createAt}
          />
        )}
      </div>
      <TaskColumn tasks={tasks} lists={taskLists} />
      <Status />
      {card?.kind === "event" && (
        <EventCard event={card.event} calendar={calendars.find((c) => c.id === card.event.calendarId)} onClose={closeCard} />
      )}
      {card?.kind === "event-form" && <EventForm key={card.existing?.id ?? "new"} draft={card.draft} existing={card.existing} />}
      {card?.kind === "task" && <TaskCard task={card.task} />}
      {card?.kind === "task-form" && <TaskForm key={card.existing?.id ?? "new"} draft={card.draft} existing={card.existing} />}
    </section>
  );
}

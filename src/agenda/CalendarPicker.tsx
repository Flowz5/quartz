import { Check } from "lucide-react";
import { updateAccountSettings } from "../account/account-settings";
import { useAuth } from "../account/auth-store";
import { useAgenda } from "./agenda-store";
import { calendarColors } from "./colors-of";

function Box({ label, checked, color, onToggle }: { label: string; checked: boolean; color?: string; onToggle(): void }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={onToggle}
      className="flex w-full items-center gap-2 rounded px-1.5 py-1 text-left text-sm text-q-text hover:bg-q-surface-2"
    >
      <span
        className="flex size-3.5 shrink-0 items-center justify-center rounded-[4px] border"
        style={{ borderColor: color ?? "var(--q-text-2)", backgroundColor: checked ? (color ?? "var(--q-text-2)") : "transparent" }}
      >
        {checked && <Check size={10} strokeWidth={3} className="text-q-bg" />}
      </span>
      <span className="truncate">{label}</span>
    </button>
  );
}

const toggled = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

/** Agendas et listes de tâches affichés (réglage du compte : ce qui est masqué). */
export function CalendarPicker() {
  const user = useAuth((s) => s.user);
  const hiddenCalendars = useAuth((s) => s.settings.hiddenCalendars);
  const hiddenTaskLists = useAuth((s) => s.settings.hiddenTaskLists);
  const calendars = useAgenda((s) => s.calendars);
  const taskLists = useAgenda((s) => s.taskLists);
  const colors = calendarColors(calendars);

  if (calendars.length === 0 && taskLists.length === 0) {
    return <p className="px-1.5 py-1 text-sm text-q-text-2">Ouvrez l'agenda pour charger vos agendas.</p>;
  }
  const save = (patch: { hiddenCalendars?: string[]; hiddenTaskLists?: string[] }) => {
    if (!user) return;
    updateAccountSettings(user.uid, patch).catch((e: unknown) => console.error("Agendas affichés non enregistrés :", e));
  };

  return (
    <div className="flex min-w-56 flex-col">
      <h3 className="px-1.5 pt-1 pb-0.5 text-xs font-semibold uppercase tracking-wide text-q-text-2">Agendas</h3>
      {calendars.map((c) => (
        <Box
          key={c.id}
          label={c.name}
          color={colors.get(c.id)}
          checked={!hiddenCalendars.includes(c.id)}
          onToggle={() => save({ hiddenCalendars: toggled(hiddenCalendars, c.id) })}
        />
      ))}
      {taskLists.length > 0 && (
        <>
          <h3 className="px-1.5 pt-2 pb-0.5 text-xs font-semibold uppercase tracking-wide text-q-text-2">Listes de tâches</h3>
          {taskLists.map((l) => (
            <Box
              key={l.id}
              label={l.name}
              checked={!hiddenTaskLists.includes(l.id)}
              onToggle={() => save({ hiddenTaskLists: toggled(hiddenTaskLists, l.id) })}
            />
          ))}
        </>
      )}
    </div>
  );
}

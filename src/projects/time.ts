const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

const dayMonth = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" });
const dayMonthYear = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric" });

/** Date relative courte : « à l'instant », « il y a 5 min », « hier », puis date. */
export function relativeTime(iso: string, now: Date): string {
  const date = new Date(iso);
  const ms = now.getTime() - date.getTime();
  if (ms < MIN) return "à l'instant";
  if (ms < HOUR) return `il y a ${Math.floor(ms / MIN)} min`;
  if (ms < DAY) return `il y a ${Math.floor(ms / HOUR)} h`;
  if (ms < 2 * DAY) return "hier";
  if (ms < 7 * DAY) return `il y a ${Math.floor(ms / DAY)} jours`;
  return (date.getFullYear() === now.getFullYear() ? dayMonth : dayMonthYear).format(date);
}

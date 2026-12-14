/** Dates de l'agenda, en heure locale. Les jours se construisent toujours par
 *  `new Date(a, m, j + n)` : ajouter 24 h glisserait d'un jour aux changements d'heure. */

export type View = "month" | "week";

const pad = (n: number) => String(n).padStart(2, "0");

/** Date locale `AAAA-MM-JJ`. */
export function ymd(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** `AAAA-MM-JJ` → minuit local. */
export function fromYmd(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** Clé de mois `AAAA-MM`. */
export function monthKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

export function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

/** Premier jour du mois, décalé de `n` mois. */
export function addMonths(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth() + n, 1);
}

/** Lundi de la semaine, à minuit. */
export function startOfWeek(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
}

/** 42 jours (6 semaines), du lundi de la semaine du 1er. */
export function monthGrid(anchor: Date): Date[] {
  const first = startOfWeek(new Date(anchor.getFullYear(), anchor.getMonth(), 1));
  return Array.from({ length: 42 }, (_, i) => addDays(first, i));
}

export function weekDays(anchor: Date): Date[] {
  const first = startOfWeek(anchor);
  return Array.from({ length: 7 }, (_, i) => addDays(first, i));
}

export function shift(view: View, anchor: Date, dir: -1 | 1): Date {
  return view === "month" ? addMonths(anchor, dir) : addDays(startOfWeek(anchor), 7 * dir);
}

/** Mois touchés par la période affichée, plus le précédent et le suivant. */
export function windowMonths(view: View, anchor: Date): string[] {
  const days = view === "month" ? [anchor] : weekDays(anchor);
  const first = days[0];
  const last = days[days.length - 1];
  const months: string[] = [];
  for (let m = addMonths(first, -1); m <= addMonths(last, 1); m = addMonths(m, 1)) months.push(monthKey(m));
  return months;
}

/** Du début du premier mois au début du mois qui suit le dernier. */
export function windowRange(months: string[]): { start: Date; end: Date } {
  const start = fromYmd(`${months[0]}-01`);
  const end = addMonths(fromYmd(`${months[months.length - 1]}-01`), 1);
  return { start, end };
}

const MONTH = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" });
const SHORT = new Intl.DateTimeFormat("fr-FR", { month: "short" });

export function periodTitle(view: View, anchor: Date): string {
  if (view === "month") {
    const s = MONTH.format(anchor);
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  const [a, b] = [startOfWeek(anchor), addDays(startOfWeek(anchor), 6)];
  if (a.getMonth() === b.getMonth()) return `${a.getDate()} – ${b.getDate()} ${SHORT.format(b)} ${b.getFullYear()}`;
  return `${a.getDate()} ${SHORT.format(a)} ${a.getFullYear()} – ${b.getDate()} ${SHORT.format(b)} ${b.getFullYear()}`;
}

/** « à l'instant », « il y a 5 min », « il y a 2 h », « il y a 3 j ». */
export function relativeAgo(then: number, now: number): string {
  const min = Math.floor((now - then) / 60_000);
  if (min < 1) return "à l'instant";
  if (min < 60) return `il y a ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `il y a ${h} h`;
  return `il y a ${Math.floor(h / 24)} j`;
}

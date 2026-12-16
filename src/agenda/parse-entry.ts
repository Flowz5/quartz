import { addDays, ymd } from "./dates";

export type Chrono = typeof import("chrono-node").fr;

let loading: Promise<Chrono> | null = null;

/** `chrono-node` n'est chargé qu'à la première commande `e` : jamais dans le bundle principal. */
export function loadChrono(): Promise<Chrono> {
  loading ??= import("chrono-node").then((m) => m.fr);
  return loading;
}

export type Entry =
  | { kind: "event"; title: string; allDay: boolean; start: Date | null; end: Date | null; location: string }
  | { kind: "task"; title: string; due: string | null };

const TASK = /^t[âa]che\s+/i;
const AFTER_TOMORROW = /\bapr[èe]s-demain\b/gi;
const ROOM = /\bsalle\b.*$/i;
const AT = /\s(?:à|au)\s+(.+)$/i;

const tidy = (s: string) => s.replace(/\s+/g, " ").trim();

/** Lieu dans un morceau de texte hors date : depuis « salle » (inclus), ou après « à » / « au ». */
function splitPlace(segment: string): { rest: string; place: string } {
  const room = ROOM.exec(segment);
  if (room) return { rest: segment.slice(0, room.index), place: tidy(room[0]) };
  const at = AT.exec(` ${segment}`);
  if (at) return { rest: ` ${segment}`.slice(0, at.index), place: tidy(at[1]) };
  return { rest: segment, place: "" };
}

function titleOf(text: string): string {
  const t = tidy(text);
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : "(Sans titre)";
}

/** Analyse d'une phrase de la palette `e` (« maths demain 14h-16h salle B12 », « tâche rendu TP vendredi »). */
export function parseEntry(input: string, now: Date, chrono: Chrono): Entry {
  let text = input.trim();
  const isTask = TASK.test(text);
  if (isTask) text = text.replace(TASK, "");

  // chrono lit « après-demain » comme « demain » : remplacé par la date avant l'analyse.
  const j2 = addDays(now, 2);
  text = text.replace(AFTER_TOMORROW, `${j2.getDate()}/${j2.getMonth() + 1}/${j2.getFullYear()}`);

  const found = chrono.parse(text, now, { forwardDate: true })[0];
  const before = found ? text.slice(0, found.index) : text;
  const after = found ? text.slice(found.index + found.text.length) : "";

  if (isTask) {
    return { kind: "task", title: titleOf(`${before} ${after}`), due: found ? ymd(found.start.date()) : null };
  }

  const a = splitPlace(after);
  const b = a.place ? { rest: before, place: "" } : splitPlace(before);
  const location = a.place || b.place;
  const title = titleOf(`${b.rest} ${a.rest}`);

  if (!found) return { kind: "event", title, allDay: true, start: null, end: null, location };
  const start = found.start.date();
  if (!found.start.isCertain("hour")) {
    const day = new Date(start.getFullYear(), start.getMonth(), start.getDate());
    return { kind: "event", title, allDay: true, start: day, end: addDays(day, 1), location };
  }
  const end = found.end?.date() ?? new Date(start.getTime() + 3_600_000);
  return { kind: "event", title, allDay: false, start, end, location };
}

import { ACCENTS } from "../account/account-settings";
import { nearestAccent } from "./colors";
import type { Calendar } from "./google";

/** Couleur Quartz de chaque agenda, par id. */
export function calendarColors(calendars: Calendar[]): Map<string, string> {
  return new Map(calendars.map((c) => [c.id, ACCENTS[nearestAccent(c.color)].hex]));
}

export const DEFAULT_COLOR = ACCENTS.quartz.hex;

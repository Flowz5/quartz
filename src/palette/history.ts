import { create } from "zustand";
import { persist } from "zustand/middleware";

/** Usage d'un résultat de la palette : nombre de lancements et date du dernier (ms). */
export interface UsageEntry {
  count: number;
  last: number;
}

export const MAX_USAGE_BONUS = 0.3;
export const MAX_HISTORY = 200;

const HALF_LIFE = 7 * 86_400_000;

interface HistoryState {
  entries: Record<string, UsageEntry>;
  record(id: string, now?: number): void;
}

/** Historique d'usage, propre à cette machine (jamais synchronisé). */
export const usePaletteHistory = create<HistoryState>()(
  persist(
    (set) => ({
      entries: {},
      record: (id, now = Date.now()) =>
        set(({ entries }) => {
          const next = { ...entries, [id]: { count: (entries[id]?.count ?? 0) + 1, last: now } };
          const ids = Object.keys(next);
          if (ids.length > MAX_HISTORY) {
            ids.sort((a, b) => next[a].last - next[b].last);
            for (const old of ids.slice(0, ids.length - MAX_HISTORY)) delete next[old];
          }
          return { entries: next };
        }),
    }),
    { name: "quartz.palette-history" },
  ),
);

/** Bonus de classement dans [0, MAX_USAGE_BONUS] : sature avec le nombre de lancements,
 *  diminue de moitié tous les 7 jours depuis le dernier. */
export function usageBonus(entry: UsageEntry | undefined, now: number): number {
  if (!entry || entry.count <= 0) return 0;
  const frequency = entry.count / (entry.count + 3);
  const age = Math.max(0, now - entry.last);
  return MAX_USAGE_BONUS * frequency * Math.pow(0.5, age / HALF_LIFE);
}

/** Ids du plus récent au plus ancien, `limit` au plus. */
export function recentIds(entries: Record<string, UsageEntry>, limit: number): string[] {
  return Object.keys(entries)
    .sort((a, b) => entries[b].last - entries[a].last)
    .slice(0, limit);
}

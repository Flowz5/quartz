import { beforeEach, expect, test } from "vitest";
import { MAX_HISTORY, MAX_USAGE_BONUS, recentIds, usageBonus, usePaletteHistory } from "./history";

const DAY = 86_400_000;
const NOW = 1_800_000_000_000;

beforeEach(() => {
  localStorage.clear();
  usePaletteHistory.setState({ entries: {} });
});

test("record compte les lancements et garde la date", () => {
  const { record } = usePaletteHistory.getState();
  record("section:agenda", NOW - 10);
  record("section:agenda", NOW);
  expect(usePaletteHistory.getState().entries["section:agenda"]).toEqual({ count: 2, last: NOW });
});

test("persisté sous quartz.palette-history", () => {
  usePaletteHistory.getState().record("x", NOW);
  expect(JSON.parse(localStorage.getItem("quartz.palette-history")!).state.entries.x.count).toBe(1);
});

test("au plus 200 entrées, les plus anciennes supprimées", () => {
  const { record } = usePaletteHistory.getState();
  for (let i = 0; i <= MAX_HISTORY; i++) record(`id${i}`, NOW + i);
  const entries = usePaletteHistory.getState().entries;
  expect(Object.keys(entries)).toHaveLength(MAX_HISTORY);
  expect(entries.id0).toBeUndefined();
  expect(entries[`id${MAX_HISTORY}`]).toBeDefined();
});

test("bonus nul sans usage, borné, croissant avec le nombre, décroissant avec l'ancienneté", () => {
  expect(usageBonus(undefined, NOW)).toBe(0);
  expect(usageBonus({ count: 1000, last: NOW }, NOW)).toBeLessThanOrEqual(MAX_USAGE_BONUS);
  expect(usageBonus({ count: 5, last: NOW }, NOW)).toBeGreaterThan(usageBonus({ count: 1, last: NOW }, NOW));
  expect(usageBonus({ count: 5, last: NOW - 30 * DAY }, NOW)).toBeLessThan(usageBonus({ count: 5, last: NOW }, NOW));
});

test("recentIds trie du plus récent au plus ancien et limite", () => {
  const entries = { a: { count: 9, last: 1 }, b: { count: 1, last: 3 }, c: { count: 1, last: 2 } };
  expect(recentIds(entries, 2)).toEqual(["b", "c"]);
});

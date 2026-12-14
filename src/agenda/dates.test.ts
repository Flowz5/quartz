import { expect, test } from "vitest";
import { monthGrid, periodTitle, relativeAgo, shift, weekDays, windowMonths, windowRange, ymd, fromYmd, monthKey, startOfWeek } from "./dates";

test("monthGrid : 42 jours, commence un lundi, contient le 1er", () => {
  const g = monthGrid(new Date(2026, 11, 14));
  expect(g).toHaveLength(42);
  expect(ymd(g[0])).toBe("2026-11-30");
  expect(ymd(g[41])).toBe("2027-01-10");
});

test("monthGrid : mois commençant un lundi", () => expect(ymd(monthGrid(new Date(2026, 5, 10))[0])).toBe("2026-06-01"));

test("changement d'heure : jours consécutifs sans saut", () => {
  const g = monthGrid(new Date(2026, 2, 1));
  expect(g.map(ymd)).toContain("2026-03-29");
  expect(g.map(ymd)).toContain("2026-03-30");
  expect(new Set(g.map(ymd)).size).toBe(42);
  expect(g.every((d) => d.getHours() === 0)).toBe(true);
});

test("weekDays : lundi → dimanche", () =>
  expect(weekDays(new Date(2026, 11, 13)).map(ymd)).toEqual([
    "2026-12-07",
    "2026-12-08",
    "2026-12-09",
    "2026-12-10",
    "2026-12-11",
    "2026-12-12",
    "2026-12-13",
  ]));

test("startOfWeek, monthKey, fromYmd", () => {
  expect(ymd(startOfWeek(new Date(2026, 11, 14, 15)))).toBe("2026-12-14");
  expect(monthKey(new Date(2026, 0, 5))).toBe("2026-01");
  const d = fromYmd("2026-03-29");
  expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([2026, 2, 29, 0]);
});

test("shift : mois et semaine", () => {
  expect(ymd(shift("month", new Date(2026, 0, 31), 1))).toBe("2026-02-01");
  expect(ymd(shift("week", new Date(2026, 11, 14), -1))).toBe("2026-12-07");
});

test("windowMonths : mois ± 1", () =>
  expect(windowMonths("month", new Date(2026, 0, 5))).toEqual(["2025-12", "2026-01", "2026-02"]));

test("windowMonths : semaine à cheval sur deux mois", () =>
  expect(windowMonths("week", new Date(2026, 11, 30))).toEqual(["2026-11", "2026-12", "2027-01", "2027-02"]));

test("windowRange", () => {
  const r = windowRange(["2025-12", "2026-01", "2026-02"]);
  expect([ymd(r.start), ymd(r.end)]).toEqual(["2025-12-01", "2026-03-01"]);
});

test("periodTitle", () => {
  expect(periodTitle("month", new Date(2026, 11, 14))).toBe("Décembre 2026");
  expect(periodTitle("week", new Date(2026, 11, 9))).toBe("7 – 13 déc. 2026");
  expect(periodTitle("week", new Date(2026, 11, 30))).toBe("28 déc. 2026 – 3 janv. 2027");
});

test("relativeAgo", () => {
  const now = Date.UTC(2026, 11, 14, 12);
  expect(relativeAgo(now - 30_000, now)).toBe("à l'instant");
  expect(relativeAgo(now - 5 * 60_000, now)).toBe("il y a 5 min");
  expect(relativeAgo(now - 2 * 3_600_000, now)).toBe("il y a 2 h");
  expect(relativeAgo(now - 3 * 86_400_000, now)).toBe("il y a 3 j");
});

import { expect, test } from "vitest";
import type { AgendaEvent, Task } from "./google";
import { eventsOnDay, layoutDay, overdue, tasksOnDay, undated } from "./layout";

const DAY = new Date(2026, 11, 7);
const h = (hour: number, min = 0) => new Date(2026, 11, 7, hour, min);
const ev = (o: Partial<AgendaEvent>): AgendaEvent => ({
  id: "e",
  calendarId: "c",
  title: "E",
  allDay: false,
  start: h(9),
  end: h(10),
  recurring: false,
  ...o,
});
const task = (id: string, due: string | null): Task => ({ id, listId: "l", title: id, due, done: false });

test("journée entière d'un jour : le 7 seulement", () => {
  const e = ev({ allDay: true, start: new Date(2026, 11, 7), end: new Date(2026, 11, 8) });
  expect(eventsOnDay([e], new Date(2026, 11, 7))).toHaveLength(1);
  expect(eventsOnDay([e], new Date(2026, 11, 8))).toHaveLength(0);
  expect(eventsOnDay([e], new Date(2026, 11, 6))).toHaveLength(0);
});

test("eventsOnDay : journées entières d'abord, puis par début", () => {
  const a = ev({ id: "a", start: h(14), end: h(15) });
  const b = ev({ id: "b", start: h(9), end: h(10) });
  const c = ev({ id: "c", allDay: true, start: new Date(2026, 11, 7), end: new Date(2026, 11, 8) });
  expect(eventsOnDay([a, b, c], DAY).map((e) => e.id)).toEqual(["c", "b", "a"]);
});

test("événement de 22 h à 2 h : sur les deux jours, coupé à minuit", () => {
  const e = ev({ start: new Date(2026, 11, 7, 22), end: new Date(2026, 11, 8, 2) });
  expect(layoutDay([e], new Date(2026, 11, 7))[0]).toMatchObject({ top: 22 * 60, height: 120 });
  expect(layoutDay([e], new Date(2026, 11, 8))[0]).toMatchObject({ top: 0, height: 120 });
});

test("layoutDay ignore les journées entières", () =>
  expect(layoutDay([ev({ allDay: true, start: new Date(2026, 11, 7), end: new Date(2026, 11, 8) })], DAY)).toEqual([]));

test("chevauchements : colonnes par grappe", () => {
  const a = ev({ id: "a", start: h(9), end: h(11) });
  const b = ev({ id: "b", start: h(10), end: h(12) });
  const c = ev({ id: "c", start: h(11), end: h(12) });
  const d = ev({ id: "d", start: h(14), end: h(15) });
  const p = Object.fromEntries(layoutDay([d, c, b, a], DAY).map((x) => [x.event.id, [x.col, x.cols]]));
  expect(p).toEqual({ a: [0, 2], b: [1, 2], c: [0, 2], d: [0, 1] });
});

test("durée affichée minimale : 20 min", () => expect(layoutDay([ev({ start: h(9), end: h(9) })], DAY)[0].height).toBe(20));

test("tâches du jour", () => expect(tasksOnDay([task("a", "2026-12-07"), task("b", "2026-12-08")], DAY).map((t) => t.id)).toEqual(["a"]));

test("tâches en retard et sans date", () => {
  const t = [
    task("x", "2026-12-10"),
    task("y", "2026-12-01"),
    task("z", null),
    task("w", "2026-12-14"),
    { ...task("v", "2026-12-01"), done: true },
    { ...task("u", null), done: true },
  ];
  expect(overdue(t, new Date(2026, 11, 14)).map((x) => x.id)).toEqual(["y", "x"]);
  expect(undated(t).map((x) => x.id)).toEqual(["z"]);
});

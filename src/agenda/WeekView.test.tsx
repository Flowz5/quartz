import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { AgendaEvent, Task } from "./google";
import { WeekView } from "./WeekView";

vi.mock("./agenda-store", async () => {
  const { create } = await import("zustand");
  return { useAgenda: create(() => ({ pending: {}, toggleTask: vi.fn() })) };
});

const ev = (id: string, start: Date, end: Date, allDay = false): AgendaEvent => ({
  id,
  calendarId: "a",
  title: id,
  allDay,
  start,
  end,
  recurring: false,
});
const colors = new Map([["a", "#A98BE0"]]);
const ANCHOR = new Date(2026, 11, 9);
const renderWeek = (events: AgendaEvent[], tasks: Task[] = [], onOpenEvent = vi.fn(), onCreateAt = vi.fn()) =>
  render(<WeekView anchor={ANCHOR} events={events} tasks={tasks} colors={colors} onOpenEvent={onOpenEvent} onCreateAt={onCreateAt} />);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 9, 10, 30));
});
afterEach(() => vi.useRealTimers());

test("7 colonnes du lundi au dimanche", () => {
  renderWeek([]);
  expect(screen.getAllByRole("columnheader").map((c) => c.textContent)).toEqual([
    "lun. 7",
    "mar. 8",
    "mer. 9",
    "jeu. 10",
    "ven. 11",
    "sam. 12",
    "dim. 13",
  ]);
});

test("événements côte à côte", () => {
  renderWeek([ev("A", new Date(2026, 11, 8, 9), new Date(2026, 11, 8, 11)), ev("B", new Date(2026, 11, 8, 10), new Date(2026, 11, 8, 12))]);
  const a = screen.getByRole("button", { name: /^A/ });
  const b = screen.getByRole("button", { name: /^B/ });
  expect(a.style.width).toBe("50%");
  expect(b.style.width).toBe("50%");
  expect(a.style.left).not.toBe(b.style.left);
  expect(a.style.top).toBe(`${9 * 48}px`);
  expect(a.style.height).toBe(`${2 * 48}px`);
});

test("journée entière de trois jours : un seul bloc sur trois colonnes", () => {
  renderWeek([ev("Stage", new Date(2026, 11, 8), new Date(2026, 11, 11), true)]);
  const blocks = screen.getAllByRole("button", { name: "Stage" });
  expect(blocks).toHaveLength(1);
  expect(blocks[0].parentElement!.style.gridColumn).toBe("2 / span 3");
});

test("journée entière commencée avant la semaine : bornée au lundi", () => {
  renderWeek([ev("Vacances", new Date(2026, 11, 1), new Date(2026, 11, 9), true)]);
  expect(screen.getByRole("button", { name: "Vacances" }).parentElement!.style.gridColumn).toBe("1 / span 2");
});

test("tâches du jour dans le bandeau", () => {
  renderWeek([], [{ id: "t", listId: "l", title: "Rendu", due: "2026-12-10", done: false }]);
  expect(screen.getByRole("checkbox", { name: "Rendu" })).toBeInTheDocument();
});

test("trait de l'heure actuelle seulement aujourd'hui", () => {
  renderWeek([]);
  const line = screen.getByRole("separator", { name: "Heure actuelle" });
  expect(line.style.top).toBe(`${10.5 * 48}px`);
  expect(within(screen.getByRole("gridcell", { name: "mercredi 9 décembre" })).getByRole("separator")).toBe(line);
  vi.setSystemTime(new Date(2026, 11, 20, 10));
  renderWeek([]);
  expect(screen.getAllByRole("separator", { name: "Heure actuelle" })).toHaveLength(1);
});

test("clic sur un événement : ouverture de la fiche", async () => {
  const user = userEvent.setup();
  const onOpen = vi.fn();
  const e = ev("TP", new Date(2026, 11, 8, 14), new Date(2026, 11, 8, 16));
  renderWeek([e], [], onOpen);
  await user.click(screen.getByRole("button", { name: /^TP/ }));
  expect(onOpen).toHaveBeenCalledWith(e);
});

test("clic à 14:40 dans la grille : création à cette heure", () => {
  const onCreate = vi.fn();
  renderWeek([], [], vi.fn(), onCreate);
  fireEvent.click(screen.getByRole("gridcell", { name: "mardi 8 décembre" }), { clientY: 14 * 48 + 32 });
  expect(onCreate).toHaveBeenCalledWith(new Date(2026, 11, 8), 14 * 60 + 40);
});

test("clic sur un événement de la grille : pas de création", async () => {
  const user = userEvent.setup();
  const onCreate = vi.fn();
  renderWeek([ev("TP", new Date(2026, 11, 8, 14), new Date(2026, 11, 8, 16))], [], vi.fn(), onCreate);
  await user.click(screen.getByRole("button", { name: /^TP/ }));
  expect(onCreate).not.toHaveBeenCalled();
});

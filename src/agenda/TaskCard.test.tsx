import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { useAgenda } from "./agenda-store";
import { newTaskDraft, taskDraftFrom } from "./drafts";
import { AgendaError, type Task } from "./google";
import { TaskCard } from "./TaskCard";
import { TaskForm } from "./TaskForm";

const T: Task = { id: "t", listId: "l", title: "Rendu TP", due: "2026-12-18", done: false, notes: "Sujet 3" };
const saveTask = vi.fn();
const deleteTask = vi.fn(() => Promise.resolve());
const openCard = vi.fn();
const closeCard = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  saveTask.mockResolvedValue(T);
  useAgenda.setState({
    taskLists: [
      { id: "l", name: "Mes tâches" },
      { id: "m", name: "Fac" },
    ],
    calendars: [{ id: "a", name: "Perso", color: "#9a9cff", primary: true, writable: true }],
    lastCalendarId: null,
    saveTask,
    deleteTask,
    openCard,
    closeCard,
  });
});

test("fiche : échéance, liste, notes, état", () => {
  render(<TaskCard task={T} />);
  const card = screen.getByRole("dialog", { name: "Rendu TP" });
  expect(card).toHaveTextContent("vendredi 18 décembre");
  expect(card).toHaveTextContent("Mes tâches");
  expect(card).toHaveTextContent("Sujet 3");
  expect(card).toHaveTextContent("À faire");
});

test("fiche : sans date", () => {
  render(<TaskCard task={{ ...T, due: null, done: true }} />);
  expect(screen.getByRole("dialog")).toHaveTextContent("Sans date");
  expect(screen.getByRole("dialog")).toHaveTextContent("Faite");
});

test("Modifier : formulaire rempli ; liste affichée sans choix", async () => {
  const user = userEvent.setup();
  render(<TaskCard task={T} />);
  await user.click(screen.getByRole("button", { name: "Modifier" }));
  expect(openCard).toHaveBeenCalledWith({ kind: "task-form", draft: taskDraftFrom(T), existing: T });
  render(<TaskForm draft={taskDraftFrom(T)} existing={T} />);
  expect(screen.queryByRole("combobox", { name: "Liste" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Événement" })).toBeNull();
});

test("Supprimer cette tâche ? puis deleteTask", async () => {
  const user = userEvent.setup();
  render(<TaskCard task={T} />);
  await user.click(screen.getByRole("button", { name: "Supprimer" }));
  expect(screen.getByText("Supprimer cette tâche ?")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Supprimer" }));
  expect(deleteTask).toHaveBeenCalledWith(T);
  expect(closeCard).toHaveBeenCalled();
});

test("Enregistrer une tâche : saveTask ; Sans date efface l'échéance", async () => {
  const user = userEvent.setup();
  render(<TaskForm draft={{ ...newTaskDraft("2026-12-18", "l"), title: "" }} />);
  expect(screen.getByRole("textbox", { name: "Titre" })).toHaveFocus();
  await user.type(screen.getByRole("textbox", { name: "Titre" }), "Acheter câble");
  await user.selectOptions(screen.getByRole("combobox", { name: "Liste" }), "m");
  await user.click(screen.getByRole("button", { name: "Sans date" }));
  await user.click(screen.getByRole("button", { name: "Enregistrer" }));
  expect(saveTask).toHaveBeenCalledWith({ title: "Acheter câble", due: null, listId: "m", notes: "" }, undefined);
  expect(closeCard).toHaveBeenCalled();
});

test("titre vide refusé ; refus de Google : saisie gardée", async () => {
  const user = userEvent.setup();
  render(<TaskForm draft={newTaskDraft(null, "l")} />);
  await user.click(screen.getByRole("button", { name: "Enregistrer" }));
  expect(screen.getByRole("alert")).toHaveTextContent("Titre requis");
  saveTask.mockRejectedValue(new AgendaError("http", "Refusé", 400));
  await user.type(screen.getByRole("textbox", { name: "Titre" }), "X");
  await user.click(screen.getByRole("button", { name: "Enregistrer" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Refusé");
  expect(screen.getByRole("textbox", { name: "Titre" })).toHaveValue("X");
  expect(closeCard).not.toHaveBeenCalled();
});

test("bascule Événement à la création", async () => {
  const user = userEvent.setup();
  render(<TaskForm draft={{ ...newTaskDraft("2026-12-18", "l"), title: "Réunion" }} />);
  await user.click(screen.getByRole("button", { name: "Événement" }));
  expect(openCard).toHaveBeenCalledWith({
    kind: "event-form",
    draft: expect.objectContaining({ title: "Réunion", allDay: true, startDate: "2026-12-18", calendarId: "a" }),
  });
});

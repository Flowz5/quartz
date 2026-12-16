import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { useShell } from "../../app/shell-store";
import { useNotes } from "../../notes/notes-store";
import type { Project } from "../model";
import { ProjectNotes } from "./ProjectNotes";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(() => Promise.resolve()) }));

const project: Project = { id: "q", name: "quartz", repo: null, notesDir: "Projets/quartz" };
const open = vi.fn(() => Promise.resolve());
const createNote = vi.fn(() => Promise.resolve());

beforeEach(() => {
  vi.clearAllMocks();
  useShell.setState({ section: "projects" });
  useNotes.setState({
    status: "ready",
    entries: [
      { path: "Projets/quartz", dir: true },
      { path: "Projets/quartz/a.md", dir: false },
      { path: "Projets/quartz/sous/Idées.md", dir: false },
    ],
    open,
    createNote,
  });
});

test("liste relative au dossier, clic : note ouverte dans la section Notes", async () => {
  render(<ProjectNotes project={project} />);
  expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(["a.md", "sous/Idées.md"]);
  await userEvent.click(screen.getByText("a.md"));
  expect(open).toHaveBeenCalledWith("Projets/quartz/a.md");
  expect(useShell.getState().section).toBe("notes");
});

test("aucune note, vault non configurée", () => {
  useNotes.setState({ entries: [] });
  const { rerender } = render(<ProjectNotes project={project} />);
  expect(screen.getByText("Aucune note pour ce projet.")).toBeInTheDocument();
  useNotes.setState({ status: "unset" });
  rerender(<ProjectNotes project={project} />);
  expect(screen.getByText("Vault non configurée")).toBeInTheDocument();
  useNotes.setState({ status: "missing" });
  rerender(<ProjectNotes project={project} />);
  expect(screen.getByText("Vault non configurée")).toBeInTheDocument();
});

test("nouvelle note : créée dans le dossier puis ouverte dans la section Notes", async () => {
  render(<ProjectNotes project={project} />);
  await userEvent.click(screen.getByRole("button", { name: "Nouvelle note" }));
  await userEvent.type(screen.getByRole("textbox", { name: "Nom de la note" }), "plan.md{Enter}");
  expect(createNote).toHaveBeenCalledWith("Projets/quartz/plan.md");
  expect(useShell.getState().section).toBe("notes");
});

test("nouvelle note : nom vide ignoré, nom pris refusé", async () => {
  render(<ProjectNotes project={project} />);
  await userEvent.click(screen.getByRole("button", { name: "Nouvelle note" }));
  const field = screen.getByRole("textbox", { name: "Nom de la note" });
  await userEvent.type(field, "  {Enter}");
  expect(createNote).not.toHaveBeenCalled();
  await userEvent.type(field, "A{Enter}");
  expect(screen.getByText("Ce nom est déjà pris")).toBeInTheDocument();
  expect(createNote).not.toHaveBeenCalled();
});

test("Échap dans le champ : ferme le champ seulement", async () => {
  const reached = vi.fn();
  window.addEventListener("keydown", reached);
  render(<ProjectNotes project={project} />);
  await userEvent.click(screen.getByRole("button", { name: "Nouvelle note" }));
  fireEvent.keyDown(screen.getByRole("textbox", { name: "Nom de la note" }), { key: "Escape" });
  window.removeEventListener("keydown", reached);
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(reached).not.toHaveBeenCalledWith(expect.objectContaining({ key: "Escape" }));
});

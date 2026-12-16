import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { hideOverlay } from "../app/overlay";
import { Shell } from "../app/Shell";
import { useShell } from "../app/shell-store";
import { useMachineSettings } from "../settings/machine-store";
import { useNotes, type OpenNote } from "./notes-store";
import { NotesView } from "./NotesView";

vi.mock("../app/overlay", () => ({
  hideOverlay: vi.fn(() => Promise.resolve()),
  quitApp: vi.fn(() => Promise.resolve()),
  onOverlayShown: vi.fn(() => Promise.resolve(() => {})),
  onOpenSection: vi.fn(() => Promise.resolve(() => {})),
}));
vi.mock("../settings/api", () => ({
  getMachineSettings: vi.fn(() => new Promise(() => {})),
  getSessionInfo: vi.fn(() => new Promise(() => {})),
  pickFolder: vi.fn(() => Promise.resolve(null)),
  setPaths: vi.fn(),
}));
vi.mock("./api", async (orig) => ({ ...(await orig<typeof import("./api")>()), openAttachment: vi.fn() }));

const SETTINGS = { shortcut: null, autostart: true, hideOnBlur: true, vaultPath: "/media/cle/Class", projectsDir: null, projectPaths: {} };
const ENTRIES = [
  { path: "Cours", dir: true },
  { path: "Cours/Maths", dir: true },
  { path: "Cours/Maths/Intégrales.md", dir: false },
  { path: "Cours/Maths/Primitives.md", dir: false },
  { path: "Cours/Plan.md", dir: false },
  { path: "Inbox.md", dir: false },
];
const open = (p: Partial<OpenNote> = {}): OpenNote => ({
  path: "Cours/Maths/Intégrales.md",
  text: "voir [[Primitives]] et [[Absente]]",
  savedText: "voir [[Primitives]] et [[Absente]]",
  hash: "h1",
  crlf: false,
  bom: false,
  readOnly: false,
  conflict: false,
  deleted: false,
  saving: false,
  error: null,
  ...p,
});

const actions = {
  refresh: vi.fn(() => Promise.resolve()),
  open: vi.fn(() => Promise.resolve()),
  edit: vi.fn(),
  flush: vi.fn(() => Promise.resolve()),
  keepDisk: vi.fn(() => Promise.resolve()),
  keepMine: vi.fn(() => Promise.resolve()),
  recreate: vi.fn(() => Promise.resolve()),
  close: vi.fn(),
  createNote: vi.fn(() => Promise.resolve()),
  createDir: vi.fn(() => Promise.resolve()),
  trash: vi.fn(() => Promise.resolve()),
};

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  useMachineSettings.setState({ settings: SETTINGS });
  useShell.setState({ section: "notes", query: "", settingsTarget: null });
  useNotes.setState({ status: "ready", entries: ENTRIES, note: null, lastPath: null, creating: null, ...actions });
});

test("vault introuvable : message, chemin, Réessayer relance refresh", async () => {
  useNotes.setState({ status: "missing" });
  render(<NotesView />);
  expect(screen.getByText("Vault introuvable")).toBeVisible();
  expect(screen.getByText("/media/cle/Class")).toBeVisible();
  await userEvent.click(screen.getByRole("button", { name: "Réessayer" }));
  expect(actions.refresh).toHaveBeenCalled();
});

test("aucune vault : bouton Choisir la vault", () => {
  useNotes.setState({ status: "unset" });
  render(<NotesView />);
  expect(screen.getByRole("button", { name: "Choisir la vault" })).toBeVisible();
});

test("arborescence : dossiers repliables, clic sur une note l'ouvre", async () => {
  const user = userEvent.setup();
  render(<NotesView />);
  const tree = screen.getByRole("tree");
  expect(within(tree).queryByText("Intégrales")).toBeNull();
  await user.click(within(tree).getByRole("treeitem", { name: "Cours" }));
  await user.click(within(tree).getByRole("treeitem", { name: "Maths" }));
  await user.click(within(tree).getByRole("treeitem", { name: "Intégrales" }));
  expect(actions.open).toHaveBeenCalledWith("Cours/Maths/Intégrales.md");
});

test("la note ouverte est visible et surlignée dans l'arborescence", () => {
  useNotes.setState({ note: open() });
  render(<NotesView />);
  expect(screen.getByRole("treeitem", { name: "Intégrales" })).toHaveAttribute("aria-selected", "true");
});

test("état d'enregistrement : Modifié puis Enregistré", () => {
  useNotes.setState({ note: open({ text: "x" }) });
  const { rerender } = render(<NotesView />);
  expect(screen.getByText("Modifié")).toBeVisible();
  useNotes.setState({ note: open() });
  rerender(<NotesView />);
  expect(screen.getByText("Enregistré")).toBeVisible();
});

test("erreur d'enregistrement affichée", () => {
  useNotes.setState({ note: open({ text: "x", error: "Disque retiré" }) });
  render(<NotesView />);
  expect(screen.getByRole("alert")).toHaveTextContent("Disque retiré");
});

test("bandeau de conflit et ses deux choix", async () => {
  useNotes.setState({ note: open({ conflict: true }) });
  render(<NotesView />);
  expect(screen.getByText("Cette note a été modifiée ailleurs.")).toBeVisible();
  await userEvent.click(screen.getByRole("button", { name: "Garder la version du disque" }));
  expect(actions.keepDisk).toHaveBeenCalled();
  await userEvent.click(screen.getByRole("button", { name: "Garder la mienne" }));
  expect(actions.keepMine).toHaveBeenCalled();
});

test("bandeau de suppression : Recréer et Fermer", async () => {
  useNotes.setState({ note: open({ deleted: true }) });
  render(<NotesView />);
  await userEvent.click(screen.getByRole("button", { name: "Recréer" }));
  expect(actions.recreate).toHaveBeenCalled();
  await userEvent.click(screen.getByRole("button", { name: "Fermer" }));
  expect(actions.close).toHaveBeenCalled();
});

test("nouvelle note : champ en place, nom refusé puis accepté", async () => {
  const user = userEvent.setup();
  render(<NotesView />);
  await user.click(screen.getByRole("button", { name: "Nouvelle note" }));
  const field = screen.getByRole("textbox", { name: "Nom de la note" });
  await user.type(field, "a:b{Enter}");
  expect(screen.getByText(/Caractères interdits/)).toBeVisible();
  expect(actions.createNote).not.toHaveBeenCalled();
  await user.clear(field);
  await user.type(field, "Inbox{Enter}");
  expect(screen.getByText("Ce nom existe déjà")).toBeVisible();
  await user.clear(field);
  await user.type(field, "  Idée {Enter}");
  expect(actions.createNote).toHaveBeenCalledWith("Idée.md");
});

test("nouvelle note dans le dossier sélectionné", async () => {
  const user = userEvent.setup();
  render(<NotesView />);
  await user.click(screen.getByRole("treeitem", { name: "Cours" }));
  await user.click(screen.getByRole("button", { name: "Nouvelle note" }));
  await user.type(screen.getByRole("textbox", { name: "Nom de la note" }), "Idée{Enter}");
  expect(actions.createNote).toHaveBeenCalledWith("Cours/Idée.md");
});

test("nouveau dossier", async () => {
  const user = userEvent.setup();
  render(<NotesView />);
  await user.click(screen.getByRole("button", { name: "Nouveau dossier" }));
  await user.type(screen.getByRole("textbox", { name: "Nom du dossier" }), "Projets{Enter}");
  expect(actions.createDir).toHaveBeenCalledWith("Projets");
});

test("Échap dans le champ en place annule sans masquer Quartz", async () => {
  const user = userEvent.setup();
  render(<Shell />);
  await user.click(screen.getByRole("button", { name: "Nouvelle note" }));
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("textbox", { name: "Nom de la note" })).toBeNull();
  expect(hideOverlay).not.toHaveBeenCalled();
});

test("suppression d'un dossier : confirmation avec le nombre de notes", async () => {
  const user = userEvent.setup();
  render(<NotesView />);
  await user.click(screen.getByRole("button", { name: "Supprimer Cours" }));
  expect(screen.getByText("Supprimer Cours et ses 3 notes ?")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Supprimer" }));
  expect(actions.trash).toHaveBeenCalledWith("Cours");
});

test("suppression d'une note : confirmation simple", async () => {
  const user = userEvent.setup();
  render(<NotesView />);
  await user.click(screen.getByRole("button", { name: "Supprimer Inbox" }));
  expect(screen.getByText("Supprimer Inbox ?")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Annuler" }));
  expect(actions.trash).not.toHaveBeenCalled();
});

test("lien vers une note existante : ouverture", async () => {
  useNotes.setState({ note: open() });
  render(<NotesView />);
  await screen.findByText(/voir/);
  const { EditorView } = await import("@codemirror/view");
  const view = EditorView.findFromDOM(document.querySelector(".cm-content") as HTMLElement)!;
  view.dispatch({ selection: { anchor: 8 } });
  view.contentDOM.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true }));
  expect(actions.open).toHaveBeenCalledWith("Cours/Maths/Primitives.md");
});

test("lien vers une note absente : proposition de la créer", async () => {
  const user = userEvent.setup();
  useNotes.setState({ note: open() });
  render(<NotesView />);
  const { EditorView } = await import("@codemirror/view");
  const view = EditorView.findFromDOM(document.querySelector(".cm-content") as HTMLElement)!;
  view.dispatch({ selection: { anchor: 27 } });
  view.contentDOM.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true }));
  expect(await screen.findByText("Créer « Absente » ?")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Créer" }));
  expect(actions.createNote).toHaveBeenCalledWith("Absente.md");
});

test("pas de note ouverte : invitation", () => {
  render(<NotesView />);
  expect(screen.getByText("Choisissez une note ou créez-en une.")).toBeVisible();
});

test("on peut replier le dossier de la note ouverte", async () => {
  const user = userEvent.setup();
  useNotes.setState({ note: open() });
  render(<NotesView />);
  expect(screen.getByRole("treeitem", { name: "Intégrales" })).toBeVisible();
  await user.click(screen.getByRole("treeitem", { name: "Maths" }));
  expect(screen.queryByRole("treeitem", { name: "Intégrales" })).toBeNull();
});

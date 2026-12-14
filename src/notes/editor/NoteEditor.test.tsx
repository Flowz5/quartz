import { act, fireEvent, render } from "@testing-library/react";
import { EditorView } from "@codemirror/view";
import { undo } from "@codemirror/commands";
import { expect, test, vi } from "vitest";
import { NoteEditor } from "./NoteEditor";

const content = () => document.querySelector(".cm-content") as HTMLElement;
const view = () => EditorView.findFromDOM(content())!;

function setup(props: Partial<Parameters<typeof NoteEditor>[0]> = {}) {
  const onChange = vi.fn();
  const onOpenLink = vi.fn();
  const all = { path: "a.md", text: "Bonjour", readOnly: false, onChange, onOpenLink, ...props };
  const r = render(<NoteEditor {...all} />);
  return { ...r, onChange, onOpenLink, all };
}

test("affiche le texte et remonte les frappes", () => {
  const { onChange } = setup();
  expect(content()).toHaveTextContent("Bonjour");
  act(() => view().dispatch({ changes: { from: 7, insert: " !" } }));
  expect(onChange).toHaveBeenLastCalledWith("Bonjour !");
});

test("un texte venu de l'extérieur ne remonte pas en onChange", () => {
  const { rerender, onChange, all } = setup();
  rerender(<NoteEditor {...all} text="Autre" />);
  expect(content()).toHaveTextContent("Autre");
  expect(onChange).not.toHaveBeenCalled();
});

test("le texte renvoyé par onChange ne recrée pas le document", () => {
  const { rerender, all } = setup();
  act(() => view().dispatch({ changes: { from: 7, insert: "!" }, selection: { anchor: 8 } }));
  rerender(<NoteEditor {...all} text="Bonjour!" />);
  expect(view().state.selection.main.head).toBe(8);
});

test("changer de note repart d'un historique vierge", () => {
  const { rerender, all } = setup();
  act(() => view().dispatch({ changes: { from: 0, insert: "x" } }));
  rerender(<NoteEditor {...all} path="b.md" text="Note B" />);
  act(() => {
    undo(view());
  });
  expect(content()).toHaveTextContent("Note B");
});

test("lecture seule", () => {
  setup({ readOnly: true });
  expect(content()).toHaveAttribute("contenteditable", "false");
});

test("les liens sont décorés", () => {
  setup({ text: "voir [[Plan]]" });
  const link = document.querySelector(".cm-q-link");
  expect(link).toHaveTextContent("[[Plan]]");
});

test("Ctrl+Entrée dans un lien l'ouvre", () => {
  const { onOpenLink } = setup({ text: "voir [[Plan]]" });
  act(() => view().dispatch({ selection: { anchor: 8 } }));
  fireEvent.keyDown(content(), { key: "Enter", ctrlKey: true });
  expect(onOpenLink).toHaveBeenCalledWith(expect.objectContaining({ target: "Plan", embed: false }));
});

test("Ctrl+S enregistre", () => {
  const onSave = vi.fn();
  setup({ onSave });
  fireEvent.keyDown(content(), { key: "s", ctrlKey: true });
  expect(onSave).toHaveBeenCalledOnce();
});

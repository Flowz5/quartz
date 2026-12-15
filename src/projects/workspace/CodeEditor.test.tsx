import { act, fireEvent, render, waitFor } from "@testing-library/react";
import { syntaxTree } from "@codemirror/language";
import { EditorView } from "@codemirror/view";
import { expect, test, vi } from "vitest";
import { CodeEditor } from "./CodeEditor";

const content = () => document.querySelector(".cm-content") as HTMLElement;
const view = () => EditorView.findFromDOM(content())!;

function setup(props: Partial<Parameters<typeof CodeEditor>[0]> = {}) {
  const onChange = vi.fn();
  const onSave = vi.fn();
  const all = { path: "a.ts", text: "const a = 1;", language: "typescript" as const, onChange, onSave, ...props };
  const r = render(<CodeEditor {...all} />);
  return { ...r, onChange, onSave, all };
}

test("affiche le texte avec les numéros de ligne et remonte les frappes", () => {
  const { onChange } = setup();
  expect(content()).toHaveTextContent("const a = 1;");
  expect(document.querySelector(".cm-lineNumbers")).not.toBeNull();
  act(() => view().dispatch({ changes: { from: 12, insert: "\n" } }));
  expect(onChange).toHaveBeenLastCalledWith("const a = 1;\n");
});

test("Ctrl+S appelle onSave", () => {
  const { onSave } = setup();
  fireEvent.keyDown(content(), { key: "s", ctrlKey: true });
  expect(onSave).toHaveBeenCalled();
});

test("texte venu de l'extérieur : pas d'onChange", () => {
  const { rerender, onChange, all } = setup();
  rerender(<CodeEditor {...all} text="let b = 2;" />);
  expect(content()).toHaveTextContent("let b = 2;");
  expect(onChange).not.toHaveBeenCalled();
});

test("une parenthèse ouverte se ferme toute seule", () => {
  setup({ text: "" });
  act(() => {
    const v = view();
    v.focus();
    // Saisie simulée comme le ferait le clavier (passe par inputHandler).
    const handled = v.state.facet(EditorView.inputHandler).some((h) => h(v, 0, 0, "(", () => v.state.update({ changes: { from: 0, insert: "(" } })));
    if (!handled) v.dispatch({ changes: { from: 0, insert: "(" } });
  });
  expect(view().state.doc.toString()).toBe("()");
});

test("le langage est chargé puis appliqué", async () => {
  setup({ text: "fn main() {}", language: "rust", path: "main.rs" });
  await waitFor(() => expect(syntaxTree(view().state).length).toBeGreaterThan(0));
});

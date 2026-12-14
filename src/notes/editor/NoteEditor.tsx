import { Annotation, Compartment, EditorState, Prec } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { useEffect, useRef } from "react";
import { findLinks, type WikiLink } from "../links";
import { markdownStyle } from "./markdown-style";

interface NoteEditorProps {
  path: string;
  text: string;
  readOnly: boolean;
  onChange(text: string): void;
  onOpenLink(link: WikiLink): void;
  onSave?(): void;
}

/** Remplacement venu de l'extérieur (rechargement) : ne remonte pas en onChange. */
const external = Annotation.define<boolean>();

function linkAt(state: EditorState, pos: number): WikiLink | undefined {
  const line = state.doc.lineAt(pos);
  return findLinks(line.text)
    .map((l) => ({ ...l, from: l.from + line.from, to: l.to + line.from }))
    .find((l) => pos >= l.from && pos <= l.to);
}

export function NoteEditor({ path, text, readOnly, onChange, onOpenLink, onSave }: NoteEditorProps) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const editable = useRef(new Compartment());
  // Dernières props, lues par les extensions sans recréer l'éditeur.
  const props = useRef({ text, readOnly, onChange, onOpenLink, onSave });
  props.current = { text, readOnly, onChange, onOpenLink, onSave };

  // Un état neuf par note : historique d'annulation propre à chacune.
  useEffect(() => {
    const ro = props.current.readOnly;
    const v = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: props.current.text,
        extensions: [
          Prec.high(
            keymap.of([
              {
                key: "Mod-Enter",
                run: (ed) => {
                  const link = linkAt(ed.state, ed.state.selection.main.head);
                  if (!link) return false;
                  props.current.onOpenLink(link);
                  return true;
                },
              },
              {
                key: "Mod-s",
                preventDefault: true,
                run: () => {
                  props.current.onSave?.();
                  return true;
                },
              },
            ]),
          ),
          markdownStyle(),
          editable.current.of([EditorState.readOnly.of(ro), EditorView.editable.of(!ro)]),
          EditorView.domEventHandlers({
            mousedown(e, ed) {
              if (!(e.ctrlKey || e.metaKey)) return false;
              const pos = ed.posAtCoords({ x: e.clientX, y: e.clientY });
              const link = pos === null ? undefined : linkAt(ed.state, pos);
              if (!link) return false;
              e.preventDefault();
              props.current.onOpenLink(link);
              return true;
            },
          }),
          EditorView.updateListener.of((u) => {
            if (u.docChanged && !u.transactions.some((tr) => tr.annotation(external))) {
              props.current.onChange(u.state.doc.toString());
            }
          }),
        ],
      }),
    });
    view.current = v;
    return () => {
      v.destroy();
      view.current = null;
    };
  }, [path]);

  // Texte remplacé de l'extérieur (rechargement, choix « version du disque »).
  useEffect(() => {
    const v = view.current;
    if (!v || v.state.doc.toString() === text) return;
    const head = Math.min(v.state.selection.main.head, text.length);
    v.dispatch({
      changes: { from: 0, to: v.state.doc.length, insert: text },
      selection: { anchor: head },
      annotations: external.of(true),
    });
  }, [text]);

  useEffect(() => {
    view.current?.dispatch({
      effects: editable.current.reconfigure([EditorState.readOnly.of(readOnly), EditorView.editable.of(!readOnly)]),
    });
  }, [readOnly]);

  return <div ref={host} className="h-full min-h-0 overflow-hidden [&_.cm-editor]:h-full" />;
}

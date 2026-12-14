import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { markdown } from "@codemirror/lang-markdown";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { searchKeymap } from "@codemirror/search";
import type { Extension } from "@codemirror/state";
import { Decoration, EditorView, MatchDecorator, ViewPlugin, keymap, type DecorationSet, type ViewUpdate } from "@codemirror/view";
import { tags as t } from "@lezer/highlight";

export const CITRINE = "#E8B75A";

/** Source mise en forme : texte stylé, symboles Markdown visibles mais atténués. */
const highlight = HighlightStyle.define([
  { tag: t.heading1, fontSize: "1.5em", fontWeight: "700" },
  { tag: t.heading2, fontSize: "1.3em", fontWeight: "700" },
  { tag: t.heading3, fontSize: "1.15em", fontWeight: "700" },
  { tag: [t.heading4, t.heading5, t.heading6], fontWeight: "700" },
  { tag: t.strong, fontWeight: "700" },
  { tag: t.emphasis, fontStyle: "italic" },
  { tag: t.strikethrough, textDecoration: "line-through" },
  { tag: t.monospace, fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: "0.92em" },
  { tag: t.quote, color: "var(--q-text-2)", fontStyle: "italic" },
  // Marques # ** ` > - : visibles mais atténuées.
  { tag: [t.processingInstruction, t.contentSeparator], color: "var(--q-text-2)", opacity: "0.7" },
  { tag: [t.link, t.url], color: CITRINE },
]);

const theme = EditorView.theme(
  {
    "&": { height: "100%", color: "var(--q-text)", backgroundColor: "transparent", fontSize: "15px" },
    "&.cm-focused": { outline: "none" },
    ".cm-scroller": { fontFamily: "inherit", lineHeight: "1.6" },
    ".cm-content": { padding: "16px 24px", caretColor: "var(--q-accent)", maxWidth: "860px" },
    ".cm-cursor": { borderLeftColor: "var(--q-accent)" },
    "&.cm-focused .cm-selectionBackground, .cm-selectionBackground": {
      backgroundColor: "color-mix(in srgb, var(--q-accent) 25%, transparent)",
    },
    ".cm-q-link": { color: CITRINE, cursor: "pointer" },
    ".cm-q-link:hover": { textDecoration: "underline" },
    ".cm-panels": { backgroundColor: "var(--q-surface-2)", color: "var(--q-text)" },
  },
  { dark: true },
);

const linkMatcher = new MatchDecorator({
  regexp: /!?\[\[[^[\]\n]+?\]\]/g,
  decoration: Decoration.mark({ class: "cm-q-link" }),
});

/** Liens `[[...]]` colorés, calculés sur les lignes visibles. */
const links = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = linkMatcher.createDeco(view);
    }
    update(u: ViewUpdate) {
      this.decorations = linkMatcher.updateDeco(u, this.decorations);
    }
  },
  { decorations: (v) => v.decorations },
);

export function markdownStyle(): Extension[] {
  return [
    markdown(),
    syntaxHighlighting(highlight),
    theme,
    links,
    EditorView.lineWrapping,
    history(),
    keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap]),
  ];
}

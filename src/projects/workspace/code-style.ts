import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import type { Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { tags as t } from "@lezer/highlight";

/** Coloration au style Quartz : teintes des sections, sur le fond de l'overlay. */
const highlight = HighlightStyle.define([
  { tag: [t.keyword, t.controlKeyword, t.moduleKeyword, t.operatorKeyword, t.definitionKeyword], color: "#A98BE0" },
  { tag: [t.string, t.special(t.string), t.regexp], color: "#8FCBA6" },
  { tag: [t.number, t.bool, t.null, t.atom], color: "#D9925E" },
  { tag: [t.comment, t.lineComment, t.blockComment, t.docComment], color: "var(--q-text-2)", fontStyle: "italic" },
  { tag: [t.function(t.variableName), t.function(t.propertyName)], color: "#8AB8E0" },
  { tag: [t.typeName, t.className, t.namespace], color: "#E8B75A" },
  { tag: [t.tagName, t.heading], color: "#E8A3B8", fontWeight: "600" },
  { tag: [t.attributeName, t.propertyName], color: "#C7B8E8" },
  { tag: [t.meta, t.processingInstruction], color: "var(--q-text-2)" },
  { tag: t.invalid, color: "#E8A3B8" },
]);

const theme = EditorView.theme(
  {
    "&": { height: "100%", color: "var(--q-text)", backgroundColor: "transparent", fontSize: "13px" },
    "&.cm-focused": { outline: "none" },
    ".cm-scroller": { fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace", lineHeight: "1.55" },
    ".cm-content": { caretColor: "var(--q-accent)", padding: "8px 0" },
    ".cm-cursor": { borderLeftColor: "var(--q-accent)" },
    "&.cm-focused .cm-selectionBackground, .cm-selectionBackground": {
      backgroundColor: "color-mix(in srgb, var(--q-accent) 25%, transparent)",
    },
    ".cm-gutters": { backgroundColor: "transparent", color: "var(--q-text-2)", border: "none", opacity: "0.7" },
    ".cm-activeLine, .cm-activeLineGutter": { backgroundColor: "color-mix(in srgb, var(--q-text) 5%, transparent)" },
    ".cm-matchingBracket": { backgroundColor: "color-mix(in srgb, var(--q-accent) 30%, transparent)", outline: "none" },
    ".cm-selectionMatch": { backgroundColor: "color-mix(in srgb, var(--q-accent) 15%, transparent)" },
    ".cm-panels": { backgroundColor: "var(--q-surface-2)", color: "var(--q-text)" },
  },
  { dark: true },
);

export const codeStyle = (): Extension => [theme, syntaxHighlighting(highlight)];

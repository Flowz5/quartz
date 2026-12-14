import { Equal } from "lucide-react";
import type { MathJsInstance } from "mathjs";
import type { Provider, ScoredItem } from "../types";
import { evaluateCalc } from "./evaluate";
import { formatFr, formatPlain } from "./format";

// mathjs n'est chargé qu'au premier calcul : jamais dans le bundle principal.
let math: MathJsInstance | null = null;
let loading: Promise<MathJsInstance> | null = null;

function loadMath(): Promise<MathJsInstance> {
  loading ??= import("mathjs").then(({ create, all }) => (math = create(all)));
  return loading;
}

const copy = (text: string) => navigator.clipboard.writeText(text);

function results(m: MathJsInstance, text: string, forced: boolean): ScoredItem[] {
  const r = evaluateCalc(m, text, forced);
  if (!r) return [];
  const shown = formatFr(r);
  return [
    {
      id: "calc:result",
      volatile: true,
      title: `= ${shown}`,
      subtitle: "Calcul",
      icon: Equal,
      color: "var(--q-accent)",
      score: 1,
      positions: [],
      primary: { label: "Copier", keepQuery: true, feedback: "Copié", run: () => copy(shown) },
      secondary: [
        { label: "Copier avec un point", keepQuery: true, feedback: "Copié", run: () => copy(formatPlain(r)) },
      ],
    },
  ];
}

export const calcProvider: Provider = {
  id: "calc",
  group: "Calcul",
  prefix: "=",
  pinned: true,
  search(text, _ctx, forced) {
    if (text.trim() === "" || (!forced && !/\d/.test(text))) return [];
    if (math) return results(math, text, forced);
    return loadMath().then((m) => results(m, text, forced));
  },
};

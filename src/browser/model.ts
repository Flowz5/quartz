// Navigateur : saisie de la barre d'adresse et historique tenu par Quartz (pages + résultats).

export type Target = { kind: "url"; url: string } | { kind: "search"; query: string };

const SCHEME = /^[a-z][a-z0-9+.-]*:/i;
const LOCALHOST = /^localhost(:\d+)?(\/\S*)?$/i;
const DOMAIN = /^[^\s]+\.[^\s]+$/;

/** Adresse ou recherche ? Schéma → tel quel ; domaine ou localhost → https ; sinon recherche. */
export function toTarget(input: string): Target | null {
  const text = input.trim();
  if (!text) return null;
  if (SCHEME.test(text) && !/\s/.test(text) && !LOCALHOST.test(text)) return { kind: "url", url: text };
  if (LOCALHOST.test(text) || DOMAIN.test(text)) return { kind: "url", url: `https://${text}` };
  return { kind: "search", query: text };
}

/** Page de résultats DuckDuckGo (repli de la recherche). */
export const searchUrl = (q: string) => "https://duckduckgo.com/?q=" + encodeURIComponent(q);

export type Entry = { kind: "page"; url: string; title?: string } | { kind: "results"; query: string };

export interface History {
  entries: Entry[];
  index: number;
  /** Une page est en cours de chargement. */
  loading: boolean;
  /** Précédent/suivant vers une page : le prochain chargement n'ajoute pas d'entrée. */
  moving: boolean;
}

export const EMPTY_HISTORY: History = { entries: [], index: -1, loading: false, moving: false };

export type HistoryEvent =
  | { type: "started"; url: string }
  /** `provisional` : adresse changée avant que la page soit validée (redirection). */
  | { type: "url"; url: string; provisional?: boolean }
  | { type: "finished"; url: string }
  | { type: "title"; title: string }
  | { type: "results"; query: string }
  | { type: "move"; delta: -1 | 1 };

export const current = (h: History): Entry | null => h.entries[h.index] ?? null;

export const canGo = (h: History, delta: -1 | 1) => h.index + delta >= 0 && h.index + delta < h.entries.length;

const currentUrl = (h: History) => {
  const e = current(h);
  return e?.kind === "page" ? e.url : null;
};

function push(h: History, entry: Entry): History {
  const entries = [...h.entries.slice(0, h.index + 1), entry];
  return { ...h, entries, index: entries.length - 1 };
}

function patchCurrent(h: History, patch: Partial<Extract<Entry, { kind: "page" }>>): History {
  const e = current(h);
  if (e?.kind !== "page") return h;
  const entries = [...h.entries];
  entries[h.index] = { ...e, ...patch };
  return { ...h, entries };
}

export function reduce(h: History, ev: HistoryEvent): History {
  switch (ev.type) {
    case "started": {
      if (h.moving) return { ...h, moving: false, loading: true };
      const next = currentUrl(h) === ev.url ? h : push(h, { kind: "page", url: ev.url });
      return { ...next, loading: true };
    }
    case "url":
      if (currentUrl(h) === ev.url) return h;
      // Redirection (avant validation de la page) : l'entrée courante suit. Sinon : nouvelle
      // page (lien, adresse) ou navigation sans rechargement, nouvelle entrée — même si la
      // page précédente n'avait pas fini de charger.
      return ev.provisional ? patchCurrent(h, { url: ev.url }) : push(h, { kind: "page", url: ev.url });
    case "finished":
      return { ...patchCurrent(h, { url: ev.url }), loading: false };
    case "title":
      return patchCurrent(h, { title: ev.title });
    case "results":
      return push(h, { kind: "results", query: ev.query });
    case "move": {
      if (!canGo(h, ev.delta)) return h;
      const index = h.index + ev.delta;
      return { ...h, index, moving: h.entries[index].kind === "page" };
    }
  }
}

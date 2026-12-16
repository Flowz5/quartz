// Navigateur : saisie de la barre d'adresse et état de navigation de la page.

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

/** État de navigation de la page, tel que WebKit le donne (il fait foi). */
export interface PageState {
  url: string;
  title: string | null;
  canBack: boolean;
  canForward: boolean;
}

export const EMPTY_PAGE: PageState = { url: "", title: null, canBack: false, canForward: false };

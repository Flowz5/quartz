import { openUrl } from "@tauri-apps/plugin-opener";
import { create } from "zustand";
import * as api from "./api";
import { canGo, current, EMPTY_HISTORY, reduce, searchUrl, toTarget, type History, type HistoryEvent } from "./model";

export const LAST_KEY = "quartz.browser.last";

interface BrowserState {
  /** Page intégrée disponible ; null tant que Rust n'a pas répondu. */
  supported: boolean | null;
  history: History;
  /** Média coupé pour la session après un plantage. */
  mediaOff: boolean;
  /** La page a planté (média déjà coupé). */
  crashed: boolean;
  /** Incrémenté pour donner le focus à la barre d'adresse. */
  addressFocus: number;
  /** La page native existe (créée par la vue, qui seule connaît la zone). */
  created: boolean;
  /** Adresse à ouvrir dès que la vue crée la page. */
  pending: string | null;
  open(input: string): Promise<void>;
  /** Recherche sur le web, même si le texte ressemble à une adresse. */
  searchWeb(query: string): Promise<void>;
  back(): Promise<void>;
  forward(): Promise<void>;
  reload(): Promise<void>;
  external(): Promise<void>;
  apply(ev: HistoryEvent): void;
  setMediaOff(): void;
  setCrashed(): void;
  focusAddress(): void;
}

const log = (what: string) => (e: unknown) => console.error(`Navigateur, ${what} :`, e);

export const useBrowser = create<BrowserState>((set, get) => {
  async function move(delta: -1 | 1) {
    const h = get().history;
    if (!canGo(h, delta)) return;
    const next = reduce(h, { type: "move", delta });
    set({ history: next });
    const entry = current(next);
    if (entry?.kind === "page") await api.navigate(entry.url).catch(log("navigation"));
  }

  async function go(url: string) {
    if (get().supported === false) {
      await openUrl(url).catch(log("ouverture"));
      return;
    }
    localStorage.setItem(LAST_KEY, url);
    set({ crashed: false });
    if (!get().created) set({ pending: url });
    else await api.navigate(url).catch(log("navigation"));
  }

  return {
    supported: null,
    history: EMPTY_HISTORY,
    mediaOff: false,
    crashed: false,
    addressFocus: 0,
    created: false,
    pending: null,

    async open(input) {
      const target = toTarget(input);
      if (!target) return;
      await go(target.kind === "url" ? target.url : searchUrl(target.query));
    },

    async searchWeb(query) {
      if (query.trim()) await go(searchUrl(query.trim()));
    },

    back: () => move(-1),
    forward: () => move(1),

    async reload() {
      set({ crashed: false });
      await api.reload().catch(log("rechargement"));
    },

    async external() {
      const entry = current(get().history);
      if (entry?.kind === "page") await openUrl(entry.url).catch(log("ouverture"));
    },

    apply(ev) {
      const history = reduce(get().history, ev);
      set({ history });
      if (ev.type === "finished" && ev.url) localStorage.setItem(LAST_KEY, ev.url);
    },

    setMediaOff: () => set({ mediaOff: true }),
    setCrashed: () => set({ crashed: true }),
    focusAddress: () => set((s) => ({ addressFocus: s.addressFocus + 1 })),
  };
});

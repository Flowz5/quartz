import { openUrl } from "@tauri-apps/plugin-opener";
import { create } from "zustand";
import * as api from "./api";
import { EMPTY_PAGE, searchUrl, toTarget, type PageState } from "./model";

export const LAST_KEY = "quartz.browser.last";

interface BrowserState {
  /** Page intégrée disponible ; null tant que Rust n'a pas répondu. */
  supported: boolean | null;
  /** État de navigation reçu de la page (adresse, titre, précédent/suivant). */
  page: PageState;
  /** Une page est en cours de chargement. */
  loading: boolean;
  /** Accueil (favoris) affiché par-dessus : la page native est masquée. */
  home: boolean;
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
  /** Affiche l'accueil ; « Précédent » ou une ouverture le quittent. */
  goHome(): void;
  setPage(page: PageState): void;
  /** Début ou fin de chargement ; à la fin, l'adresse devient la dernière page. */
  setLoading(loading: boolean, url: string): void;
  setMediaOff(): void;
  setCrashed(): void;
  focusAddress(): void;
}

const log = (what: string) => (e: unknown) => console.error(`Navigateur, ${what} :`, e);

export const useBrowser = create<BrowserState>((set, get) => {
  async function go(url: string) {
    set({ home: false });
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
    page: EMPTY_PAGE,
    loading: false,
    home: false,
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

    async back() {
      // Sur l'accueil : retour à la page qu'on regardait, sans toucher à son historique.
      if (get().home) {
        if (get().created) set({ home: false });
        return;
      }
      if (!get().page.canBack) return;
      set({ crashed: false });
      await api.back().catch(log("précédent"));
    },

    async forward() {
      if (!get().page.canForward) return;
      set({ crashed: false });
      await api.forward().catch(log("suivant"));
    },

    async reload() {
      set({ crashed: false });
      await api.reload().catch(log("rechargement"));
    },

    async external() {
      const { url } = get().page;
      if (url) await openUrl(url).catch(log("ouverture"));
    },

    goHome: () => set({ home: true }),

    setPage: (page) => set({ page }),

    setLoading(loading, url) {
      set({ loading });
      if (!loading && url) localStorage.setItem(LAST_KEY, url);
    },

    setMediaOff: () => set({ mediaOff: true }),
    setCrashed: () => set({ crashed: true }),
    focusAddress: () => set((s) => ({ addressFocus: s.addressFocus + 1 })),
  };
});

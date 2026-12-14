import { create } from "zustand";
import {
  applyAccent,
  DEFAULT_ACCOUNT_SETTINGS,
  subscribeAccountSettings,
  type AccountSettings,
} from "./account-settings";
import { googleStatus, onUserChanged, type AccountUser } from "./auth-api";
import { authErrorMessage } from "./errors";
import { getFirebase } from "./firebase";

export interface AuthState {
  status: "unconfigured" | "loading" | "ready";
  user: AccountUser | null;
  /** Refresh token Google présent dans le trousseau de cette machine. */
  googleConnected: boolean;
  pending: "email" | "google" | null;
  error: string | null;
  /** Réglages « compte » ; valeurs par défaut tant que personne n'est connecté. */
  settings: AccountSettings;
  run(kind: "email" | "google", action: () => Promise<void>): Promise<void>;
}

const readGoogleStatus = () => googleStatus().catch(() => false);

export const useAuth = create<AuthState>((set) => ({
  status: "loading",
  user: null,
  googleConnected: false,
  pending: null,
  error: null,
  settings: DEFAULT_ACCOUNT_SETTINGS,
  async run(kind, action) {
    set({ pending: kind, error: null });
    try {
      await action();
    } catch (e) {
      set({ error: authErrorMessage(e) });
    } finally {
      set({ pending: null, googleConnected: await readGoogleStatus() });
    }
  },
}));

/** Branche l'état sur Firebase Auth. À appeler une fois au démarrage. */
export function initAuth(): void {
  if (!getFirebase()) {
    useAuth.setState({ status: "unconfigured" });
    return;
  }
  let unsubscribeSettings: (() => void) | null = null;
  onUserChanged(async (user) => {
    unsubscribeSettings?.();
    unsubscribeSettings = null;
    if (user) {
      unsubscribeSettings = subscribeAccountSettings(user.uid, (settings) => useAuth.setState({ settings }));
    } else {
      useAuth.setState({ settings: DEFAULT_ACCOUNT_SETTINGS });
    }
    const googleConnected = user ? await readGoogleStatus() : false;
    useAuth.setState({ user, googleConnected, status: "ready" });
  });
}

// L'accent suit les réglages du compte.
useAuth.subscribe((state, prev) => {
  if (state.settings.accent !== prev.settings.accent) applyAccent(state.settings.accent);
});

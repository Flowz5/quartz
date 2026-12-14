import { create } from "zustand";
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
  run(kind: "email" | "google", action: () => Promise<void>): Promise<void>;
}

const readGoogleStatus = () => googleStatus().catch(() => false);

export const useAuth = create<AuthState>((set) => ({
  status: "loading",
  user: null,
  googleConnected: false,
  pending: null,
  error: null,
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
  onUserChanged(async (user) => {
    const googleConnected = user ? await readGoogleStatus() : false;
    useAuth.setState({ user, googleConnected, status: "ready" });
  });
}

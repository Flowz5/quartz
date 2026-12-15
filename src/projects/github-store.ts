import { create } from "zustand";
import { useAuth } from "../account/auth-store";
import * as gh from "./github";

export interface GithubState {
  /** Jeton GitHub présent (et accepté) sur cette machine. */
  connected: boolean;
  /** Jeton refusé par GitHub : afficher « Reconnecter GitHub ». */
  lost: boolean;
  login: string | null;
  pending: { userCode: string; verificationUri: string } | "starting" | null;
  error: string | null;
  refresh(): Promise<void>;
  signIn(): Promise<void>;
  cancel(): Promise<void>;
  signOut(): Promise<void>;
}

const codeOf = (e: unknown) => (e as { code?: unknown } | null)?.code;

function message(e: unknown): string | null {
  const code = codeOf(e);
  if (code === "cancelled") return null;
  if (code === "expired") return "Code expiré, recommencez";
  if (code === "denied") return "Connexion refusée sur GitHub";
  const m = (e as { message?: unknown } | null)?.message;
  return typeof m === "string" && m ? m : String(e);
}

/** Jeton refusé ou absent : « Reconnecter » seulement si GitHub était connecté. */
const lose = () => useGithub.setState((s) => ({ connected: false, lost: s.lost || s.connected, login: null }));

export const useGithub = create<GithubState>((set, get) => ({
  connected: false,
  lost: false,
  login: null,
  pending: null,
  error: null,
  async refresh() {
    const present = await gh.status().catch(() => false);
    if (!present) {
      set({ connected: false, login: null });
      return;
    }
    set({ connected: true });
    try {
      const { login } = await gh.fetchUser(await gh.getToken());
      set({ login, lost: false });
    } catch (e) {
      // Hors ligne : on reste connecté, sans login affiché.
      if (codeOf(e) === "reconnect") lose();
    }
  },
  async signIn() {
    set({ pending: "starting", error: null });
    try {
      const code = await gh.deviceCode();
      set({ pending: { userCode: code.userCode, verificationUri: code.verificationUri } });
      void navigator.clipboard?.writeText(code.userCode).catch(() => {});
      await gh.waitForToken();
      set({ lost: false });
    } catch (e) {
      set({ error: message(e) });
    } finally {
      set({ pending: null });
      await get().refresh();
    }
  },
  async cancel() {
    await gh.cancel().catch(() => {});
  },
  async signOut() {
    try {
      await gh.signOut();
      set({ connected: false, lost: false, login: null, error: null });
    } catch (e) {
      set({ error: message(e) });
    }
  },
}));

/** Jeton GitHub ; un jeton absent ou refusé bascule l'interface sur « Reconnecter GitHub ». */
export async function githubToken(): Promise<string> {
  try {
    return await gh.getToken();
  } catch (e) {
    if (codeOf(e) === "reconnect") lose();
    throw e;
  }
}

/** À signaler quand l'API GitHub refuse le jeton (401). */
export function githubLost(): void {
  lose();
}

/** Relit l'état GitHub quand un utilisateur Quartz se connecte. À appeler une fois au démarrage. */
export function initGithub(): () => void {
  if (useAuth.getState().user) void useGithub.getState().refresh();
  return useAuth.subscribe((s, prev) => {
    if (s.user?.uid !== prev.user?.uid && s.user) void useGithub.getState().refresh();
  });
}

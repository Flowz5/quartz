import { beforeEach, expect, test, vi } from "vitest";
import * as authApi from "./auth-api";
import { googleAccessToken, initAuth, refreshGoogle, useAuth } from "./auth-store";
import { getFirebase } from "./firebase";
import { DEFAULT_ACCOUNT_SETTINGS, subscribeAccountSettings } from "./account-settings";

vi.mock("./firebase", () => ({ getFirebase: vi.fn() }));
vi.mock("./auth-api", () => ({
  onUserChanged: vi.fn(() => () => {}),
  googleStatus: vi.fn(),
  currentUser: vi.fn(() => null),
  getGoogleAccessToken: vi.fn(),
}));
vi.mock("./account-settings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./account-settings")>()),
  subscribeAccountSettings: vi.fn(() => unsubscribe),
}));
const unsubscribe = vi.hoisted(() => vi.fn());

const USER: authApi.AccountUser = { uid: "u1", email: "moi@x.fr", displayName: null, providers: ["google.com"] };
const INITIAL = useAuth.getState();

beforeEach(() => {
  vi.clearAllMocks();
  useAuth.setState(INITIAL, true);
  vi.mocked(authApi.googleStatus).mockResolvedValue(true);
});

test("sans configuration : status unconfigured", () => {
  vi.mocked(getFirebase).mockReturnValue(null);
  initAuth();
  expect(useAuth.getState().status).toBe("unconfigured");
  expect(authApi.onUserChanged).not.toHaveBeenCalled();
});

test("utilisateur reçu : status ready, googleConnected relu", async () => {
  vi.mocked(getFirebase).mockReturnValue({} as ReturnType<typeof getFirebase>);
  initAuth();
  const cb = vi.mocked(authApi.onUserChanged).mock.calls[0][0];
  cb(USER);
  await vi.waitFor(() => expect(useAuth.getState().status).toBe("ready"));
  expect(useAuth.getState().user).toEqual(USER);
  expect(useAuth.getState().googleConnected).toBe(true);
});

test("run : pending pendant l'action, puis null", async () => {
  let finish!: () => void;
  const p = useAuth.getState().run("google", () => new Promise<void>((r) => (finish = r)));
  expect(useAuth.getState().pending).toBe("google");
  finish();
  await p;
  expect(useAuth.getState().pending).toBeNull();
  expect(useAuth.getState().error).toBeNull();
  expect(authApi.googleStatus).toHaveBeenCalled();
});

test("run : erreur Rust denied → error affichable", async () => {
  await useAuth.getState().run("google", () => Promise.reject({ code: "denied", message: "Connexion Google refusée" }));
  expect(useAuth.getState().error).toBe("Connexion Google refusée");
  expect(useAuth.getState().pending).toBeNull();
});

test("run : annulation → error null", async () => {
  useAuth.setState({ error: "ancienne" });
  await useAuth.getState().run("google", () => Promise.reject({ code: "cancelled", message: "annulée" }));
  expect(useAuth.getState().error).toBeNull();
});

test("connexion : réglages suivis et accent appliqué ; déconnexion : défauts", async () => {
  vi.mocked(getFirebase).mockReturnValue({} as ReturnType<typeof getFirebase>);
  initAuth();
  const cb = vi.mocked(authApi.onUserChanged).mock.calls[0][0];
  cb(USER);
  await vi.waitFor(() => expect(subscribeAccountSettings).toHaveBeenCalledWith("u1", expect.any(Function)));
  vi.mocked(subscribeAccountSettings).mock.calls[0][1]({ ...DEFAULT_ACCOUNT_SETTINGS, accent: "citrine" });
  expect(useAuth.getState().settings).toEqual({ ...DEFAULT_ACCOUNT_SETTINGS, accent: "citrine" });
  expect(document.documentElement.style.getPropertyValue("--q-accent")).toBe("#E8B75A");
  cb(null);
  await vi.waitFor(() => expect(useAuth.getState().user).toBeNull());
  expect(unsubscribe).toHaveBeenCalled();
  expect(useAuth.getState().settings).toEqual(DEFAULT_ACCOUNT_SETTINGS);
  expect(document.documentElement.style.getPropertyValue("--q-accent")).toBe("#8AB8E0");
});

test("run : relit l'utilisateur courant (fournisseurs ajoutés par une liaison)", async () => {
  useAuth.setState({ user: { ...USER, providers: ["password"] } });
  vi.mocked(authApi.currentUser).mockReturnValue({ ...USER, providers: ["password", "google.com"] });
  await useAuth.getState().run("google", () => Promise.resolve());
  expect(useAuth.getState().user?.providers).toEqual(["password", "google.com"]);
});

test("googleAccessToken : reconnect → googleConnected false et erreur relancée", async () => {
  useAuth.setState({ googleConnected: true });
  const err = { code: "reconnect", message: "Accès Google expiré ou révoqué, reconnectez Google" };
  vi.mocked(authApi.getGoogleAccessToken).mockRejectedValue(err);
  await expect(googleAccessToken()).rejects.toEqual(err);
  expect(useAuth.getState().googleConnected).toBe(false);
});

test("refreshGoogle relit le trousseau", async () => {
  vi.mocked(authApi.googleStatus).mockResolvedValue(false);
  useAuth.setState({ googleConnected: true });
  await refreshGoogle();
  expect(useAuth.getState().googleConnected).toBe(false);
});

import { beforeEach, expect, test, vi } from "vitest";
import * as authApi from "./auth-api";
import { initAuth, useAuth } from "./auth-store";
import { getFirebase } from "./firebase";

vi.mock("./firebase", () => ({ getFirebase: vi.fn() }));
vi.mock("./auth-api", () => ({ onUserChanged: vi.fn(() => () => {}), googleStatus: vi.fn() }));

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

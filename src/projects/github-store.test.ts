import { beforeEach, expect, test, vi } from "vitest";
import * as gh from "./github";
import { githubToken, useGithub } from "./github-store";

vi.mock("./github", () => ({
  deviceCode: vi.fn(),
  waitForToken: vi.fn(),
  cancel: vi.fn(() => Promise.resolve()),
  status: vi.fn(),
  signOut: vi.fn(() => Promise.resolve()),
  getToken: vi.fn(),
  fetchUser: vi.fn(),
}));

const INITIAL = useGithub.getState();

beforeEach(() => {
  vi.clearAllMocks();
  useGithub.setState(INITIAL, true);
  Object.defineProperty(navigator, "clipboard", { value: { writeText: vi.fn(() => Promise.resolve()) }, configurable: true });
});

test("signIn : code affiché et copié, puis connecté avec le login", async () => {
  vi.mocked(gh.deviceCode).mockResolvedValue({ userCode: "WDJB-MJHT", verificationUri: "https://github.com/login/device", expiresIn: 900 });
  let finish!: () => void;
  vi.mocked(gh.waitForToken).mockReturnValue(new Promise<void>((r) => (finish = r)));
  vi.mocked(gh.status).mockResolvedValue(true);
  vi.mocked(gh.getToken).mockResolvedValue("gho_x");
  vi.mocked(gh.fetchUser).mockResolvedValue({ login: "Flowz5" });

  const done = useGithub.getState().signIn();
  await vi.waitFor(() => expect(useGithub.getState().pending).toEqual({ userCode: "WDJB-MJHT", verificationUri: "https://github.com/login/device" }));
  expect(navigator.clipboard.writeText).toHaveBeenCalledWith("WDJB-MJHT");
  finish();
  await done;
  expect(useGithub.getState()).toMatchObject({ pending: null, connected: true, login: "Flowz5", error: null });
});

test("code expiré : message, plus d'attente", async () => {
  vi.mocked(gh.deviceCode).mockResolvedValue({ userCode: "A", verificationUri: "u", expiresIn: 900 });
  vi.mocked(gh.waitForToken).mockRejectedValue({ code: "expired", message: "Code expiré, recommencez" });
  vi.mocked(gh.status).mockResolvedValue(false);
  await useGithub.getState().signIn();
  expect(useGithub.getState()).toMatchObject({ pending: null, connected: false, error: "Code expiré, recommencez" });
});

test("annulation : aucun message", async () => {
  vi.mocked(gh.deviceCode).mockResolvedValue({ userCode: "A", verificationUri: "u", expiresIn: 900 });
  vi.mocked(gh.waitForToken).mockRejectedValue({ code: "cancelled", message: "Connexion annulée" });
  vi.mocked(gh.status).mockResolvedValue(false);
  await useGithub.getState().signIn();
  expect(useGithub.getState()).toMatchObject({ pending: null, error: null });
});

test("githubToken : jeton refusé → déconnecté", async () => {
  useGithub.setState({ connected: true, login: "Flowz5" });
  vi.mocked(gh.getToken).mockRejectedValue({ code: "reconnect", message: "x" });
  await expect(githubToken()).rejects.toMatchObject({ code: "reconnect" });
  expect(useGithub.getState().connected).toBe(false);
});

test("refresh : login perdu (401) → déconnecté", async () => {
  vi.mocked(gh.status).mockResolvedValue(true);
  vi.mocked(gh.getToken).mockResolvedValue("gho_x");
  vi.mocked(gh.fetchUser).mockRejectedValue({ code: "reconnect" });
  await useGithub.getState().refresh();
  expect(useGithub.getState()).toMatchObject({ connected: false, lost: true });
});

test("signOut efface le jeton et l'état", async () => {
  useGithub.setState({ connected: true, login: "Flowz5" });
  await useGithub.getState().signOut();
  expect(gh.signOut).toHaveBeenCalled();
  expect(useGithub.getState()).toMatchObject({ connected: false, login: null });
});

test("githubToken sans connexion préalable : pas de « Reconnecter »", async () => {
  vi.mocked(gh.getToken).mockRejectedValue({ code: "reconnect", message: "x" });
  await expect(githubToken()).rejects.toMatchObject({ code: "reconnect" });
  expect(useGithub.getState()).toMatchObject({ connected: false, lost: false });
});

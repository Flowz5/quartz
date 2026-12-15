import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { useGithub } from "../projects/github-store";
import { GitHubRow } from "./GitHubRow";

vi.mock("../projects/github", () => ({}));

const INITIAL = useGithub.getState();
const signIn = vi.fn(() => Promise.resolve());
const cancel = vi.fn(() => Promise.resolve());
const signOut = vi.fn(() => Promise.resolve());

beforeEach(() => {
  vi.clearAllMocks();
  useGithub.setState({ ...INITIAL, signIn, cancel, signOut }, true);
});

test("non connecté : Connecter GitHub", async () => {
  render(<GitHubRow />);
  await userEvent.click(screen.getByRole("button", { name: "Connecter GitHub" }));
  expect(signIn).toHaveBeenCalled();
});

test("en attente : code, Copier et Annuler", async () => {
  Object.defineProperty(navigator, "clipboard", { value: { writeText: vi.fn(() => Promise.resolve()) }, configurable: true });
  useGithub.setState({ pending: { userCode: "WDJB-MJHT", verificationUri: "https://github.com/login/device" } });
  render(<GitHubRow />);
  expect(screen.getByText("WDJB-MJHT")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Copier" }));
  expect(navigator.clipboard.writeText).toHaveBeenCalledWith("WDJB-MJHT");
  await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
  expect(cancel).toHaveBeenCalled();
});

test("connecté : login et Déconnecter", async () => {
  useGithub.setState({ connected: true, login: "Flowz5" });
  render(<GitHubRow />);
  expect(screen.getByText("Flowz5")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Déconnecter" }));
  expect(signOut).toHaveBeenCalled();
});

test("jeton perdu : Reconnecter GitHub", async () => {
  useGithub.setState({ connected: false, lost: true });
  render(<GitHubRow />);
  await userEvent.click(screen.getByRole("button", { name: "Reconnecter GitHub" }));
  expect(signIn).toHaveBeenCalled();
});

test("erreur affichée", () => {
  useGithub.setState({ error: "Code expiré, recommencez" });
  render(<GitHubRow />);
  expect(screen.getByText("Code expiré, recommencez")).toBeInTheDocument();
});

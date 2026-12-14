import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { updateAccountSettings } from "./account-settings";
import { AppearanceGroup } from "./AppearanceGroup";
import { useAuth } from "./auth-store";

vi.mock("./firebase", () => ({ getFirebase: vi.fn(() => null) }));
vi.mock("./auth-api", () => ({ onUserChanged: vi.fn(), googleStatus: vi.fn() }));
vi.mock("./account-settings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./account-settings")>()),
  updateAccountSettings: vi.fn(() => Promise.resolve()),
}));

const INITIAL = useAuth.getState();

beforeEach(() => {
  vi.clearAllMocks();
  useAuth.setState({ ...INITIAL, status: "ready" }, true);
});

test("clic sur Améthyste → updateAccountSettings(uid, { accent: 'amethyste' })", async () => {
  useAuth.setState({ user: { uid: "u1", email: "moi@x.fr", displayName: null, providers: ["password"] } });
  render(<AppearanceGroup />);
  expect(screen.getByRole("radio", { name: "Quartz bleu" })).toHaveAttribute("aria-checked", "true");
  await userEvent.click(screen.getByRole("radio", { name: "Améthyste" }));
  expect(updateAccountSettings).toHaveBeenCalledWith("u1", { accent: "amethyste" });
});

test("déconnecté : invitation à se connecter, aucune pastille", () => {
  render(<AppearanceGroup />);
  expect(screen.getByText("Connectez-vous pour synchroniser l'apparence")).toBeInTheDocument();
  expect(screen.queryByRole("radio")).not.toBeInTheDocument();
});

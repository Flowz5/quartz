import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { AccountGroup } from "./AccountGroup";
import * as authApi from "./auth-api";
import { useAuth } from "./auth-store";

vi.mock("./firebase", () => ({ getFirebase: vi.fn() }));
vi.mock("../agenda/CalendarPicker", () => ({ CalendarPicker: () => <div>Choix des agendas</div> }));
vi.mock("./auth-api", () => ({
  onUserChanged: vi.fn(() => () => {}),
  signInWithEmail: vi.fn(() => Promise.resolve()),
  createAccount: vi.fn(() => Promise.resolve()),
  sendPasswordReset: vi.fn(() => Promise.resolve()),
  signInWithGoogle: vi.fn(() => Promise.resolve()),
  linkGoogle: vi.fn(() => Promise.resolve()),
  reconnectGoogle: vi.fn(() => Promise.resolve()),
  currentUser: vi.fn(() => null),
  cancelGoogle: vi.fn(() => Promise.resolve()),
  googleStatus: vi.fn(() => Promise.resolve(false)),
  signOut: vi.fn(() => Promise.resolve()),
}));

const INITIAL = useAuth.getState();
const EMAIL_USER: authApi.AccountUser = { uid: "u1", email: "moi@x.fr", displayName: null, providers: ["password"] };

beforeEach(() => {
  vi.clearAllMocks();
  useAuth.setState({ ...INITIAL, status: "ready" }, true);
});

test("déconnecté : connexion email appelle signInWithEmail(email, mdp)", async () => {
  render(<AccountGroup />);
  await userEvent.type(screen.getByLabelText("Email"), "moi@x.fr");
  await userEvent.type(screen.getByLabelText("Mot de passe"), "secret1");
  await userEvent.click(screen.getByRole("button", { name: "Se connecter" }));
  expect(authApi.signInWithEmail).toHaveBeenCalledWith("moi@x.fr", "secret1");
});

test("Entrée dans le mot de passe soumet le formulaire", async () => {
  render(<AccountGroup />);
  await userEvent.type(screen.getByLabelText("Email"), "moi@x.fr");
  await userEvent.type(screen.getByLabelText("Mot de passe"), "secret1{Enter}");
  expect(authApi.signInWithEmail).toHaveBeenCalledWith("moi@x.fr", "secret1");
});

test("Créer un compte appelle createAccount", async () => {
  render(<AccountGroup />);
  await userEvent.type(screen.getByLabelText("Email"), "moi@x.fr");
  await userEvent.type(screen.getByLabelText("Mot de passe"), "secret1");
  await userEvent.click(screen.getByRole("button", { name: "Créer un compte" }));
  expect(authApi.createAccount).toHaveBeenCalledWith("moi@x.fr", "secret1");
});

test("Mot de passe oublié : désactivé sans email, puis confirmation", async () => {
  render(<AccountGroup />);
  const reset = screen.getByRole("button", { name: "Mot de passe oublié" });
  expect(reset).toBeDisabled();
  await userEvent.type(screen.getByLabelText("Email"), "moi@x.fr");
  await userEvent.click(reset);
  expect(authApi.sendPasswordReset).toHaveBeenCalledWith("moi@x.fr");
  expect(await screen.findByText("Email de réinitialisation envoyé")).toBeInTheDocument();
});

test("Continuer avec Google → signInWithGoogle, puis attente avec Annuler → cancelGoogle", async () => {
  vi.mocked(authApi.signInWithGoogle).mockReturnValue(new Promise(() => {}));
  render(<AccountGroup />);
  await userEvent.click(screen.getByRole("button", { name: "Continuer avec Google" }));
  expect(authApi.signInWithGoogle).toHaveBeenCalled();
  expect(screen.getByText("En attente du navigateur…")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
  expect(authApi.cancelGoogle).toHaveBeenCalled();
});

test("compte email sans Google : bouton Lier un compte Google → linkGoogle", async () => {
  useAuth.setState({ user: EMAIL_USER });
  render(<AccountGroup />);
  expect(screen.getByText("moi@x.fr")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Lier un compte Google" }));
  expect(authApi.linkGoogle).toHaveBeenCalled();
});

test("Google fournisseur mais trousseau vide : bouton Reconnecter Google → reconnectGoogle", async () => {
  useAuth.setState({ user: { ...EMAIL_USER, providers: ["google.com"] }, googleConnected: false });
  render(<AccountGroup />);
  await userEvent.click(screen.getByRole("button", { name: "Reconnecter Google" }));
  expect(authApi.reconnectGoogle).toHaveBeenCalled();
  expect(authApi.signInWithGoogle).not.toHaveBeenCalled();
});

test("à l'affichage, l'état Google est relu dans le trousseau", async () => {
  vi.mocked(authApi.googleStatus).mockResolvedValue(false);
  useAuth.setState({ user: { ...EMAIL_USER, providers: ["google.com"] }, googleConnected: true });
  render(<AccountGroup />);
  expect(await screen.findByRole("button", { name: "Reconnecter Google" })).toBeInTheDocument();
});

test("connecté avec Google : « Connecté » et Se déconnecter → signOut", async () => {
  useAuth.setState({ user: { ...EMAIL_USER, providers: ["google.com"] }, googleConnected: true });
  render(<AccountGroup />);
  expect(screen.getByText("Connecté")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Se déconnecter" }));
  expect(authApi.signOut).toHaveBeenCalled();
});

test("erreur affichée en role=alert", () => {
  useAuth.setState({ error: "Connexion Google refusée" });
  render(<AccountGroup />);
  expect(screen.getByRole("alert")).toHaveTextContent("Connexion Google refusée");
});

test("non configuré : message et aucun champ", () => {
  useAuth.setState({ status: "unconfigured" });
  render(<AccountGroup />);
  expect(screen.getByText(/Comptes non configurés sur cette installation/)).toBeInTheDocument();
  expect(screen.queryByLabelText("Email")).not.toBeInTheDocument();
});

test("Échap dans un champ ne remonte pas jusqu'au shell (l'overlay reste affiché)", async () => {
  const onWindowKey = vi.fn();
  window.addEventListener("keydown", onWindowKey);
  render(<AccountGroup />);
  await userEvent.type(screen.getByLabelText("Email"), "{Escape}");
  window.removeEventListener("keydown", onWindowKey);
  expect(onWindowKey).not.toHaveBeenCalledWith(expect.objectContaining({ key: "Escape" }));
});

test("Google connecté : choix des agendas affichés ; sinon absent", () => {
  vi.mocked(authApi.googleStatus).mockResolvedValue(true);
  useAuth.setState({ user: { ...EMAIL_USER, providers: ["google.com"] }, googleConnected: true });
  const { unmount } = render(<AccountGroup />);
  expect(screen.getByText("Choix des agendas")).toBeInTheDocument();
  unmount();
  useAuth.setState({ user: EMAIL_USER, googleConnected: false });
  render(<AccountGroup />);
  expect(screen.queryByText("Choix des agendas")).toBeNull();
});

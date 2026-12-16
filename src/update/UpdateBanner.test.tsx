import { openUrl } from "@tauri-apps/plugin-opener";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { RELEASES_URL } from "./api";
import { UpdateBanner } from "./UpdateBanner";
import { useUpdate } from "./update-store";

vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn(() => Promise.resolve()) }));

const INITIAL = useUpdate.getState();
const install = vi.fn(async (_force?: boolean) => {});

beforeEach(() => {
  vi.clearAllMocks();
  useUpdate.setState({ ...INITIAL, install, current: "0.1.0", kind: "appimage" }, true);
});

test("rien sans nouvelle version", () => {
  const { container } = render(<UpdateBanner />);
  expect(container).toBeEmptyDOMElement();
});

test("AppImage : installer et redémarrer", async () => {
  useUpdate.setState({ available: "0.2.0" });
  render(<UpdateBanner />);
  expect(screen.getByText("Quartz 0.2.0 est disponible")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Installer et redémarrer" }));
  expect(install).toHaveBeenCalledWith();
});

test("paquet système : lien vers la Release, pas d'installation", async () => {
  useUpdate.setState({ available: "0.2.0", kind: "package" });
  render(<UpdateBanner />);
  expect(screen.queryByRole("button", { name: "Installer et redémarrer" })).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Voir la nouvelle version" }));
  expect(openUrl).toHaveBeenCalledWith(RELEASES_URL);
});

test("Plus tard masque le bandeau", async () => {
  useUpdate.setState({ available: "0.2.0" });
  render(<UpdateBanner />);
  await userEvent.click(screen.getByRole("button", { name: "Plus tard" }));
  expect(screen.queryByText("Quartz 0.2.0 est disponible")).toBeNull();
});

test("confirmation : brouillons de projet", async () => {
  useUpdate.setState({ available: "0.2.0", phase: "confirm", confirm: "drafts" });
  render(<UpdateBanner />);
  expect(screen.getByText("Des fichiers de projet ne sont pas enregistrés.")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Installer quand même" }));
  expect(install).toHaveBeenCalledWith(true);
  await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
  expect(useUpdate.getState().phase).toBe("idle");
});

test("téléchargement, installation, erreur", () => {
  useUpdate.setState({ available: "0.2.0", phase: "downloading", progress: 42 });
  const { rerender } = render(<UpdateBanner />);
  expect(screen.getByText("Téléchargement… 42 %")).toBeInTheDocument();
  useUpdate.setState({ progress: null });
  rerender(<UpdateBanner />);
  expect(screen.getByText("Téléchargement…")).toBeInTheDocument();
  useUpdate.setState({ phase: "installing" });
  rerender(<UpdateBanner />);
  expect(screen.getByText("Installation…")).toBeInTheDocument();
  useUpdate.setState({ phase: "error", error: "signature invalide" });
  rerender(<UpdateBanner />);
  expect(screen.getByText("Mise à jour impossible : signature invalide")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Plus tard" })).toBeInTheDocument();
});

test("confirmation : note impossible à enregistrer", () => {
  useUpdate.setState({ available: "0.2.0", phase: "confirm", confirm: "note" });
  render(<UpdateBanner />);
  expect(screen.getByText("La note ouverte n'a pas pu être enregistrée.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Installer quand même" })).toBeInTheDocument();
});

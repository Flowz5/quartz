import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { hideOverlay } from "./overlay";
import { Shell } from "./Shell";
import { useShell } from "./shell-store";

const mocks = vi.hoisted(() => ({
  shownCallback: () => {},
  openSectionCallback: (_id: string) => {},
}));

vi.mock("./overlay", () => ({
  hideOverlay: vi.fn(() => Promise.resolve()),
  onOverlayShown: vi.fn((cb: () => void) => {
    mocks.shownCallback = cb;
    return Promise.resolve(() => {});
  }),
  onOpenSection: vi.fn((cb: (id: string) => void) => {
    mocks.openSectionCallback = cb;
    return Promise.resolve(() => {});
  }),
}));

vi.mock("../settings/api", () => ({
  getMachineSettings: vi.fn(() => new Promise(() => {})),
  getSessionInfo: vi.fn(() => new Promise(() => {})),
}));

beforeEach(() => {
  localStorage.clear();
  useShell.setState({ section: "home", query: "" });
  vi.clearAllMocks();
});

test("la palette a le focus dès le montage (événement overlay-shown émis avant le chargement)", () => {
  render(<Shell />);
  expect(screen.getByRole("searchbox")).toHaveFocus();
});

test("Échap vide d'abord la saisie, puis masque", async () => {
  const user = userEvent.setup();
  render(<Shell />);
  const input = screen.getByRole("searchbox");
  await user.type(input, "echo");
  await user.keyboard("{Escape}");
  expect(input).toHaveValue("");
  expect(hideOverlay).not.toHaveBeenCalled();
  await user.keyboard("{Escape}");
  expect(hideOverlay).toHaveBeenCalledOnce();
});

test("cliquer sur une icône change de section", async () => {
  const user = userEvent.setup();
  render(<Shell />);
  await user.click(screen.getByRole("button", { name: "Agenda" }));
  expect(screen.getByRole("heading", { name: "Agenda" })).toBeInTheDocument();
});

test("Ctrl+K remet le focus dans la palette", async () => {
  const user = userEvent.setup();
  render(<Shell />);
  await user.click(screen.getByRole("button", { name: "Notes" }));
  await user.keyboard("{Control>}k{/Control}");
  expect(screen.getByRole("searchbox")).toHaveFocus();
});

test("overlay-shown donne le focus à la palette", async () => {
  const user = userEvent.setup();
  render(<Shell />);
  await user.click(screen.getByRole("button", { name: "Notes" }));
  await act(async () => mocks.shownCallback());
  expect(screen.getByRole("searchbox")).toHaveFocus();
});

test("open-section change de section", async () => {
  render(<Shell />);
  await act(async () => mocks.openSectionCallback("settings"));
  expect(screen.getByRole("heading", { name: "Paramètres" })).toBeInTheDocument();
});

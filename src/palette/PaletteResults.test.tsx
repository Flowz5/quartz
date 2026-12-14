import { act, fireEvent, render, screen } from "@testing-library/react";
import { Circle } from "lucide-react";
import { beforeEach, expect, test, vi } from "vitest";
import { useAuth } from "../account/auth-store";
import { Shell } from "../app/Shell";
import { useShell } from "../app/shell-store";
import { usePalette } from "./palette-store";
import type { PaletteItem, ScoredItem } from "./types";

const mocks = vi.hoisted(() => ({ resolvers: new Map<string, (items: unknown[]) => void>() }));

vi.mock("../app/overlay", () => ({
  hideOverlay: vi.fn(() => Promise.resolve()),
  quitApp: vi.fn(() => Promise.resolve()),
  onOverlayShown: vi.fn(() => Promise.resolve(() => {})),
  onOpenSection: vi.fn(() => Promise.resolve(() => {})),
}));

const item = (id: string, title: string): PaletteItem => ({
  id,
  title,
  icon: Circle,
  color: "red",
  primary: { label: "Ouvrir", run: () => {} },
});

vi.mock("./providers", () => ({
  PROVIDERS: [
    { id: "sync", group: "Sync", items: () => [item("a", "Alpha x"), item("b", "Beta x")] },
    {
      id: "async",
      group: "Async",
      pinned: true,
      search: (text: string) => new Promise((resolve) => mocks.resolvers.set(text, resolve)),
    },
  ],
}));

const scored = (id: string, title: string): ScoredItem => ({ ...item(id, title), score: 1, positions: [] });

beforeEach(() => {
  mocks.resolvers.clear();
  localStorage.clear();
  useShell.setState({ section: "home", query: "", settingsTarget: null });
  useAuth.setState({ status: "ready", user: null, googleConnected: false });
  usePalette.setState({ selectedId: null, secondary: null, flash: null });
});

test("la réponse d'une saisie périmée est ignorée", async () => {
  render(<Shell />);
  const input = screen.getByRole("searchbox");
  fireEvent.change(input, { target: { value: "12" } });
  fireEvent.change(input, { target: { value: "13" } });
  await act(async () => mocks.resolvers.get("13")!([scored("r13", "Résultat 13")]));
  await act(async () => mocks.resolvers.get("12")!([scored("r12", "Résultat 12")]));
  expect(screen.getByRole("option", { name: /Résultat 13/ })).toBeVisible();
  expect(screen.queryByRole("option", { name: /Résultat 12/ })).toBeNull();
});

test("un groupe asynchrone arrivé ne déplace pas la sélection", async () => {
  render(<Shell />);
  const input = screen.getByRole("searchbox");
  fireEvent.change(input, { target: { value: "x" } });
  fireEvent.keyDown(input, { key: "ArrowDown" });
  expect(screen.getByRole("option", { name: /Beta/ })).toHaveAttribute("aria-selected", "true");
  await act(async () => mocks.resolvers.get("x")!([scored("p", "Pinned x")]));
  expect(screen.getAllByRole("group")[0]).toHaveAttribute("aria-label", "Async");
  expect(screen.getByRole("option", { name: /Beta/ })).toHaveAttribute("aria-selected", "true");
});

test("sans résultat synchrone, le premier résultat asynchrone est sélectionné", async () => {
  render(<Shell />);
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "zz" } });
  await act(async () => mocks.resolvers.get("zz")!([scored("p", "Pinned")]));
  expect(screen.getByRole("option", { name: /Pinned/ })).toHaveAttribute("aria-selected", "true");
});

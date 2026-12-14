import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { DEFAULT_ACCOUNT_SETTINGS } from "../account/account-settings";
import { useAuth } from "../account/auth-store";
import { useShell } from "../app/shell-store";
import { useAgenda } from "./agenda-store";
import { initAgenda } from "./init";

const mocks = vi.hoisted(() => ({ shown: () => {} }));
vi.mock("../app/overlay", () => ({
  onOverlayShown: vi.fn((cb: () => void) => {
    mocks.shown = cb;
    return Promise.resolve(() => {});
  }),
}));
vi.mock("../account/auth-store", async () => {
  const { create } = await import("zustand");
  return { useAuth: create(() => ({})), googleAccessToken: vi.fn() };
});

const actions = { refresh: vi.fn(() => Promise.resolve()), resetFor: vi.fn() };
const settings = (o: Partial<typeof DEFAULT_ACCOUNT_SETTINGS> = {}) => ({ ...DEFAULT_ACCOUNT_SETTINGS, ...o });

let dispose: () => void = () => {};
beforeEach(() => {
  dispose();
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 14, 12));
  vi.clearAllMocks();
  useAuth.setState({ user: null, googleConnected: false, settings: settings() } as never);
  useShell.setState({ section: "home", query: "" });
  useAgenda.setState({ updatedAt: null, ...actions });
  dispose = initAgenda();
});
afterEach(() => vi.useRealTimers());

test("changement d'utilisateur : resetFor", () => {
  useAuth.setState({ user: { uid: "u1" } } as never);
  expect(actions.resetFor).toHaveBeenCalledWith("u1");
  useAuth.setState({ user: null } as never);
  expect(actions.resetFor).toHaveBeenLastCalledWith(null);
});

test("Google connecté : refresh", () => {
  useAuth.setState({ googleConnected: true } as never);
  expect(actions.refresh).toHaveBeenCalledOnce();
});

test("agenda ré-affiché : refresh ; agenda masqué : pas de refresh", () => {
  useAuth.setState({ settings: settings({ hiddenCalendars: ["a"] }) } as never);
  expect(actions.refresh).not.toHaveBeenCalled();
  useAuth.setState({ settings: settings({ hiddenCalendars: [] }) } as never);
  expect(actions.refresh).toHaveBeenCalledOnce();
  useAuth.setState({ settings: settings({ hiddenTaskLists: ["l"] }) } as never);
  useAuth.setState({ settings: settings({ hiddenTaskLists: [] }) } as never);
  expect(actions.refresh).toHaveBeenCalledTimes(2);
});

test("overlay affiché : refresh si plus de 60 s, sinon rien", async () => {
  await Promise.resolve();
  useAgenda.setState({ updatedAt: Date.now() - 30_000 });
  mocks.shown();
  expect(actions.refresh).not.toHaveBeenCalled();
  useAgenda.setState({ updatedAt: Date.now() - 61_000 });
  mocks.shown();
  expect(actions.refresh).toHaveBeenCalledOnce();
  useAgenda.setState({ updatedAt: null });
  mocks.shown();
  expect(actions.refresh).toHaveBeenCalledTimes(2);
});

test("section Agenda : refresh puis toutes les 5 min, arrêt en la quittant", () => {
  useShell.setState({ section: "agenda" });
  expect(actions.refresh).toHaveBeenCalledOnce();
  vi.advanceTimersByTime(5 * 60_000);
  expect(actions.refresh).toHaveBeenCalledTimes(2);
  useShell.setState({ section: "notes" });
  vi.advanceTimersByTime(10 * 60_000);
  expect(actions.refresh).toHaveBeenCalledTimes(2);
});

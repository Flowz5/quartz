import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { CHECK_INTERVAL, initUpdates } from "./init";
import { useUpdate } from "./update-store";

const INITIAL = useUpdate.getState();
const check = vi.fn(async (_manual: boolean) => {});

beforeEach(() => {
  vi.useFakeTimers();
  check.mockClear();
  useUpdate.setState({ ...INITIAL, check }, true);
});
afterEach(() => vi.useRealTimers());

test("vérifie au démarrage puis toutes les 6 h", async () => {
  useUpdate.setState({ kind: "appimage" });
  const stop = initUpdates();
  await vi.advanceTimersByTimeAsync(0);
  expect(check).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(CHECK_INTERVAL);
  expect(check).toHaveBeenCalledTimes(2);
  expect(CHECK_INTERVAL).toBe(21_600_000);
  stop();
});

test("binaire de développement : pas de vérification périodique", async () => {
  useUpdate.setState({ kind: "dev" });
  const stop = initUpdates();
  await vi.advanceTimersByTimeAsync(CHECK_INTERVAL * 2);
  expect(check).toHaveBeenCalledTimes(1);
  stop();
});

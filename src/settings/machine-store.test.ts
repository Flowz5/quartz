import { beforeEach, expect, test, vi } from "vitest";
import * as api from "./api";
import { useMachineSettings } from "./machine-store";

vi.mock("./api", () => ({ getMachineSettings: vi.fn() }));

const SETTINGS: api.MachineSettings = {
  shortcut: null, autostart: true, hideOnBlur: true, vaultPath: "/v", projectsDir: null, projectPaths: {},
};

beforeEach(() => useMachineSettings.setState({ settings: null }));

test("load lit les réglages de Rust", async () => {
  vi.mocked(api.getMachineSettings).mockResolvedValue(SETTINGS);
  await useMachineSettings.getState().load();
  expect(useMachineSettings.getState().settings).toEqual(SETTINGS);
});

test("set remplace les réglages", () => {
  useMachineSettings.getState().set(SETTINGS);
  expect(useMachineSettings.getState().settings).toEqual(SETTINGS);
});

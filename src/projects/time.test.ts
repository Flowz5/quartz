import { expect, test } from "vitest";
import { relativeTime } from "./time";

const NOW = new Date("2026-12-15T12:00:00Z");
const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString();
const MIN = 60_000;
const H = 60 * MIN;

test.each([
  [ago(30_000), "à l'instant"],
  [ago(5 * MIN), "il y a 5 min"],
  [ago(3 * H), "il y a 3 h"],
  [ago(26 * H), "hier"],
  [ago(4 * 24 * H), "il y a 4 jours"],
  ["2026-12-02T10:00:00Z", "2 déc."],
  ["2025-12-02T10:00:00Z", "2 déc. 2025"],
])("relativeTime(%s)", (iso, label) => expect(relativeTime(iso, NOW)).toBe(label));

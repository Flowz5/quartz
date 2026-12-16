import { expect, test } from "vitest";
import { isNewer } from "./version";

test("isNewer : version plus récente, avec ou sans v", () => {
  expect(isNewer("0.2.0", "0.1.0")).toBe(true);
  expect(isNewer("v0.10.0", "0.9.9")).toBe(true);
});

test("isNewer : égale, plus ancienne ou illisible", () => {
  expect(isNewer("0.1.0", "0.1.0")).toBe(false);
  expect(isNewer("0.0.9", "0.1.0")).toBe(false);
  expect(isNewer("abc", "0.1.0")).toBe(false);
});

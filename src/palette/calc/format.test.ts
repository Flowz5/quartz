import { expect, test } from "vitest";
import { formatFr, formatPlain } from "./format";

test("format français : virgule, espaces fines, 12 chiffres significatifs", () => {
  expect(formatFr({ value: 1234567.891, unit: null })).toBe("1 234 567,891");
  expect(formatFr({ value: 0.1 + 0.2, unit: null })).toBe("0,3");
  expect(formatFr({ value: 1 / 3, unit: null })).toBe("0,333333333333");
  expect(formatFr({ value: 212, unit: "degF" })).toBe("212 °F");
  expect(formatFr({ value: 3.5, unit: "miles" })).toBe("3,5 miles");
});

test("format brut : point, sans espaces", () => {
  expect(formatPlain({ value: 1234567.891, unit: null })).toBe("1234567.891");
  expect(formatPlain({ value: 1 / 3, unit: null })).toBe("0.333333333333");
  expect(formatPlain({ value: 0.1 + 0.2, unit: null })).toBe("0.3");
  expect(formatPlain({ value: 3.5, unit: "miles" })).toBe("3.5 miles");
  expect(formatPlain({ value: 212, unit: "degF" })).toBe("212 °F");
});

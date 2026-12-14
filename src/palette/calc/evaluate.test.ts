import { all, create } from "mathjs";
import { expect, test } from "vitest";
import { evaluateCalc } from "./evaluate";

const math = create(all);

test("opérations", () => {
  expect(evaluateCalc(math, "12*4.5+3", false)).toEqual({ value: 57, unit: null });
  expect(evaluateCalc(math, "4,5*2", false)).toEqual({ value: 9, unit: null });
  expect(evaluateCalc(math, "max(3;7)", false)!.value).toBe(7);
  expect(evaluateCalc(math, "-0*1", false)).toEqual({ value: 0, unit: null });
});

test("conversions", () => {
  const r = evaluateCalc(math, "5 km en miles", false)!;
  expect(r.value).toBeCloseTo(3.10686, 4);
  expect(r.unit).toMatch(/mile/);
  expect(evaluateCalc(math, "100 °C en °F", false)!.value).toBeCloseTo(212, 6);
  expect(evaluateCalc(math, "2 heures en minutes", false)!.value).toBeCloseTo(120, 6);
  expect(evaluateCalc(math, "5 km + 300 m", false)).toEqual({ value: 5.3, unit: "km" });
});

test("sans préfixe, une valeur seule ne donne rien ; avec, si", () => {
  expect(evaluateCalc(math, "2026", false)).toBeNull();
  expect(evaluateCalc(math, "4,5", false)).toBeNull();
  expect(evaluateCalc(math, "5 km", false)).toBeNull();
  expect(evaluateCalc(math, "2026", true)).toEqual({ value: 2026, unit: null });
});

test("invalide, non fini ou non numérique : rien", () => {
  for (const s of ["", "abc", "iphone 15", "3 notes", "1/0", "sqrt(-1)", "[1,2]", "12*", "pi"]) {
    expect(evaluateCalc(math, s, false)).toBeNull();
  }
  for (const s of ["", "abc", "1/0", "sqrt(-1)", "[1,2]", "12*"]) {
    expect(evaluateCalc(math, s, true)).toBeNull();
  }
});

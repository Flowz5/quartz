import type { MathJsInstance } from "mathjs";
import { toMathjs } from "./french";

export interface CalcResult {
  value: number;
  unit: string | null;
}

// Un nombre seul, éventuellement suivi d'un mot d'unité : pas un calcul sans le préfixe « = ».
const BARE_VALUE = /^-?[\d\s.,]+\s*[\p{L}°]*$/u;

/** Évalue une saisie de calcul ; `null` si ce n'est pas un calcul (ou s'il échoue). */
export function evaluateCalc(math: MathJsInstance, input: string, forced: boolean): CalcResult | null {
  const text = input.trim();
  if (text === "") return null;
  if (!forced && (!/\d/.test(text) || BARE_VALUE.test(text))) return null;
  let result: unknown;
  try {
    result = math.evaluate(toMathjs(text));
  } catch {
    return null;
  }
  if (typeof result === "number") {
    return Number.isFinite(result) ? { value: result === 0 ? 0 : result, unit: null } : null;
  }
  if (math.isUnit(result)) {
    const value = result.toNumeric();
    if (typeof value !== "number" || !Number.isFinite(value)) return null;
    return { value: value === 0 ? 0 : value, unit: result.formatUnits() };
  }
  return null;
}

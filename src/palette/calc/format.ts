import type { CalcResult } from "./evaluate";

const FR = new Intl.NumberFormat("fr-FR", { maximumSignificantDigits: 12 });
const UNIT_LABELS: Record<string, string> = { degC: "°C", degF: "°F" };

const withUnit = (n: string, unit: string | null) => (unit ? `${n} ${UNIT_LABELS[unit] ?? unit}` : n);

/** Format affiché : virgule décimale, espaces fines pour les milliers, 12 chiffres significatifs. */
export function formatFr(r: CalcResult): string {
  return withUnit(FR.format(r.value), r.unit);
}

/** Format à coller dans du code : point décimal, sans séparateur de milliers. */
export function formatPlain(r: CalcResult): string {
  return withUnit(String(Number(r.value.toPrecision(12))), r.unit);
}

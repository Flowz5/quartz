import { ACCENTS, type AccentId } from "../account/account-settings";

function rgb(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Distance RGB pondérée (« redmean »), proche de la perception sans conversion d'espace. */
function distance([r1, g1, b1]: [number, number, number], [r2, g2, b2]: [number, number, number]): number {
  const rm = (r1 + r2) / 2;
  const [dr, dg, db] = [r1 - r2, g1 - g2, b1 - b2];
  return (2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db;
}

/** Couleur d'accent Quartz la plus proche d'une couleur Google ; invalide → « quartz ». */
export function nearestAccent(hex: string): AccentId {
  const c = rgb(hex);
  if (!c) return "quartz";
  let best: AccentId = "quartz";
  let bestD = Infinity;
  for (const id of Object.keys(ACCENTS) as AccentId[]) {
    const d = distance(c, rgb(ACCENTS[id].hex)!);
    if (d < bestD) [best, bestD] = [id, d];
  }
  return best;
}

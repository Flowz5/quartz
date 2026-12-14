/** Correspondance floue maison de la palette : lettres dans l'ordre, bonus pour le début du
 *  texte, les débuts de mots et les lettres consécutives, malus pour les trous. */

const START_BONUS = 2;
const WORD_BONUS = 1.5;
const CONSECUTIVE_BONUS = 1.5;
const GAP_PENALTY = 0.1;
const MAX_GAP_PENALTY = 0.5;
const SEPARATORS = new Set([" ", "-", "·", "/", "(", ")", "_", ".", "›", ":"]);

/** Minuscules sans accents, caractère par caractère : même longueur que l'entrée. */
export function normalize(s: string): string {
  let out = "";
  for (const c of s) {
    const n = c.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    out += n.length === 1 ? n : c.length === 1 ? c.toLowerCase()[0] : c;
  }
  return out;
}

export function fuzzyMatch(query: string, text: string): { score: number; positions: number[] } | null {
  const q = normalize(query.replace(/\s+/g, ""));
  if (q.length === 0) return null;
  const t = normalize(text);
  const n = q.length;
  const m = t.length;
  if (n > m) return null;

  // best[i][j] : meilleur score avec q[i] placé en t[j] ; prev[i][j] : position de q[i-1].
  const best: number[][] = [];
  const prev: number[][] = [];
  for (let i = 0; i < n; i++) {
    best.push(Array.from({ length: m }, () => -Infinity));
    prev.push(Array.from({ length: m }, () => -1));
    for (let j = i; j < m; j++) {
      if (t[j] !== q[i]) continue;
      const boundary = j === 0 ? START_BONUS : SEPARATORS.has(t[j - 1]) ? WORD_BONUS : 0;
      if (i === 0) {
        best[i][j] = 1 + boundary;
        continue;
      }
      for (let k = i - 1; k < j; k++) {
        const before = best[i - 1][k];
        if (before === -Infinity) continue;
        const gap = j - k - 1;
        const step = gap === 0 ? 1 + Math.max(CONSECUTIVE_BONUS, boundary) : 1 + boundary - Math.min(gap * GAP_PENALTY, MAX_GAP_PENALTY);
        if (before + step > best[i][j]) {
          best[i][j] = before + step;
          prev[i][j] = k;
        }
      }
    }
  }

  let end = -1;
  for (let j = 0; j < m; j++) if (best[n - 1][j] > (end < 0 ? -Infinity : best[n - 1][end])) end = j;
  if (end < 0 || best[n - 1][end] === -Infinity) return null;

  const positions: number[] = [];
  for (let i = n - 1, j = end; i >= 0; j = prev[i][j], i--) positions.unshift(j);

  const max = 1 + START_BONUS + (n - 1) * (1 + Math.max(CONSECUTIVE_BONUS, WORD_BONUS));
  const score = Math.min(1, Math.max(0.01, best[n - 1][end] / max));
  return { score, positions };
}

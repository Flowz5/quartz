/** Lien `[[...]]` trouvé dans le texte (`from`/`to` couvrent tout le lien, `!` compris). */
export interface WikiLink {
  from: number;
  to: number;
  target: string;
  embed: boolean;
}

const LINK = /(!?)\[\[([^[\]\n]+?)\]\]/g;

export function findLinks(text: string): WikiLink[] {
  const out: WikiLink[] = [];
  for (const m of text.matchAll(LINK)) {
    const target = m[2].split("|")[0].split("#")[0].trim();
    if (target === "") continue;
    out.push({ from: m.index, to: m.index + m[0].length, target, embed: m[1] === "!" });
  }
  return out;
}

const dirOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf("/")));
const depth = (path: string) => path.split("/").length;

/** Résout une cible comme Obsidian : par nom de fichier (casse ignorée) ou par fin de chemin,
 *  en préférant le même dossier, puis le chemin le plus court, puis l'ordre alphabétique. */
export function resolveLink(target: string, fromPath: string, notePaths: string[]): string | null {
  const wanted = (/\.md$/i.test(target) ? target : `${target}.md`).toLowerCase();
  const candidates = notePaths.filter((p) => {
    const lower = p.toLowerCase();
    return lower === wanted || lower.endsWith(`/${wanted}`);
  });
  if (candidates.length === 0) return null;
  const here = dirOf(fromPath);
  const same = candidates.find((p) => dirOf(p) === here);
  if (same) return same;
  return [...candidates].sort((a, b) => depth(a) - depth(b) || a.localeCompare(b))[0];
}

// Favoris du navigateur : modèle et fonctions pures.

export interface Bookmark {
  id: string;
  title: string;
  url: string;
  /** Millisecondes ; 0 tant que l'horodatage du serveur n'est pas arrivé. */
  createdAt: number;
}

/** Document Firestore → favori ; null si invalide (titre ou adresse manquants). */
export function parseBookmark(id: string, data: unknown): Bookmark | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  if (typeof d.title !== "string" || !d.title.trim()) return null;
  if (typeof d.url !== "string" || !d.url.trim()) return null;
  const ts = d.createdAt as { toMillis?: () => number } | null | undefined;
  const createdAt = typeof ts?.toMillis === "function" ? ts.toMillis() : 0;
  return { id, title: d.title, url: d.url, createdAt };
}

function canonical(url: string): string {
  try {
    const u = new URL(url);
    // `URL` met déjà schéma et hôte en minuscules ; fragment ignoré, barre finale retirée du
    // chemin seulement (jamais de la requête : `?service=/` compte).
    return `${u.protocol}//${u.host}${u.pathname.replace(/\/$/, "")}${u.search}`;
  } catch {
    return url;
  }
}

/** Même page : fragment et barre finale du chemin ignorés ; la requête compte. */
export const sameUrl = (a: string, b: string) => canonical(a) === canonical(b);

export const findBookmark = (list: Bookmark[], url: string) => list.find((b) => sameUrl(b.url, url));

/** Dernier ajouté en premier ; ceux en attente du serveur (0) tout en tête. */
export function sortBookmarks(list: Bookmark[]): Bookmark[] {
  const key = (b: Bookmark) => (b.createdAt === 0 ? Infinity : b.createdAt);
  return [...list].sort((a, b) => key(b) - key(a));
}

/** Hôte sans `www.` (texte tel quel si l'adresse est invalide). */
export function siteOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

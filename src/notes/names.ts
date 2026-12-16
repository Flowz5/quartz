const FORBIDDEN = /[/\\:*?"<>|]/;

/** Nom de fichier d'une note : espaces de bord retirés, `.md` ajouté une seule fois. */
export function noteFileName(input: string): string {
  const name = input.trim();
  return /\.md$/i.test(name) ? name : `${name}.md`;
}

/** Message d'erreur pour un nom de note ou de dossier, ou `null` s'il convient.
 *  `siblings` : noms des entrées du même dossier (avec leur extension). */
export function validateName(input: string, siblings: string[]): string | null {
  const name = input.trim();
  if (name === "") return "Nom vide";
  if (FORBIDDEN.test(name)) return 'Caractères interdits : / \\ : * ? " < > |';
  if (name.startsWith(".")) return "Un nom ne peut pas commencer par un point";
  const lower = name.toLowerCase();
  const asNote = noteFileName(name).toLowerCase();
  if (siblings.some((s) => s.toLowerCase() === lower || s.toLowerCase() === asNote)) return "Ce nom existe déjà";
  return null;
}

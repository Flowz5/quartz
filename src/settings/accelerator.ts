type KeyInfo = Pick<KeyboardEvent, "ctrlKey" | "altKey" | "shiftKey" | "metaKey" | "code" | "key">;

const MODIFIER_CODE = /^(Control|Alt|Shift|Meta|OS)/;

/**
 * Accélérateur au format du plugin de raccourcis (`Ctrl+Alt+Shift+Super+<touche>`), ou `null` si
 * la touche pressée est elle-même un modificateur, ou s'il manque Ctrl, Alt ou Super (Shift seul
 * détournerait une simple majuscule dans tout le système).
 *
 * Pour les lettres, la touche vient de `key` (ce qui est tapé) et pas de `code` (position
 * physique) : le plugin résout la lettre selon la disposition du clavier, donc en AZERTY la
 * touche A a le code `KeyQ` mais doit être enregistrée comme `KeyA`.
 */
export function toAccelerator(e: KeyInfo): string | null {
  if (MODIFIER_CODE.test(e.code)) return null;
  if (!e.ctrlKey && !e.altKey && !e.metaKey) return null;
  const mods = [e.ctrlKey && "Ctrl", e.altKey && "Alt", e.shiftKey && "Shift", e.metaKey && "Super"].filter(
    (m): m is string => Boolean(m),
  );
  const key = /^[a-z]$/i.test(e.key) ? `Key${e.key.toUpperCase()}` : e.code;
  return [...mods, key].join("+");
}

/** `Ctrl+Alt+KeyK` → `Ctrl + Alt + K`. */
export function formatShortcut(accelerator: string): string {
  return accelerator
    .split("+")
    .map((part) => part.replace(/^Key(?=[A-Z]$)/, "").replace(/^Digit(?=\d$)/, ""))
    .join(" + ");
}

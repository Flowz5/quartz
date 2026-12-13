type KeyInfo = Pick<KeyboardEvent, "ctrlKey" | "altKey" | "shiftKey" | "metaKey" | "code">;

const MODIFIER_CODE = /^(Control|Alt|Shift|Meta|OS)/;

/**
 * Accélérateur au format du plugin de raccourcis (`Ctrl+Alt+Shift+Super+<code>`), ou `null`
 * si la combinaison n'a pas de modificateur ou si la touche pressée est elle-même un modificateur.
 */
export function toAccelerator(e: KeyInfo): string | null {
  if (MODIFIER_CODE.test(e.code)) return null;
  const mods = [e.ctrlKey && "Ctrl", e.altKey && "Alt", e.shiftKey && "Shift", e.metaKey && "Super"].filter(
    (m): m is string => Boolean(m),
  );
  if (mods.length === 0) return null;
  return [...mods, e.code].join("+");
}

/** `Ctrl+Alt+KeyK` → `Ctrl + Alt + K`. */
export function formatShortcut(accelerator: string): string {
  return accelerator
    .split("+")
    .map((part) => part.replace(/^Key(?=[A-Z]$)/, "").replace(/^Digit(?=\d$)/, ""))
    .join(" + ");
}

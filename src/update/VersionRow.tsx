import { BUTTON } from "../settings/ShortcutField";
import { Row } from "../settings/ui";
import { useUpdate } from "./update-store";

/** Ligne « Version » de Paramètres > Général, avec la recherche manuelle. */
export function VersionRow() {
  const { current, kind, available, manual, check } = useUpdate();
  if (!current) return null;
  const dev = kind === "dev";
  const status =
    manual === "checking"
      ? "Recherche…"
      : manual === "failed"
        ? "Vérification impossible"
        : available
          ? `Quartz ${available} est disponible`
          : manual === "uptodate"
            ? "Quartz est à jour"
            : null;
  return (
    <Row label={dev ? `Version ${current} (développement)` : `Version ${current}`}>
      {!dev && (
        <div className="flex items-center gap-3">
          {status && <span className="text-xs text-q-text-2">{status}</span>}
          <button type="button" className={BUTTON} disabled={manual === "checking"} onClick={() => void check(true)}>
            Rechercher une mise à jour
          </button>
        </div>
      )}
    </Row>
  );
}

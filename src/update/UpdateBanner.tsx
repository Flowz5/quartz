import { openUrl } from "@tauri-apps/plugin-opener";
import { Download } from "lucide-react";
import { BUTTON } from "../settings/ShortcutField";
import { RELEASES_URL } from "./api";
import { useUpdate } from "./update-store";

/** Bandeau persistant en bas de l'overlay quand une nouvelle version est publiée. */
export function UpdateBanner() {
  const { available, dismissed, kind, phase, confirm, progress, error, install, cancel, dismiss } = useUpdate();
  if (!available || dismissed) return null;

  let text = `Quartz ${available} est disponible`;
  let actions: { label: string; run(): void }[] = [];
  const later = { label: "Plus tard", run: dismiss };
  if (phase === "confirm") {
    text =
      confirm === "note" ? "La note ouverte n'a pas pu être enregistrée." : "Des fichiers de projet ne sont pas enregistrés.";
    actions = [
      { label: "Installer quand même", run: () => void install(true) },
      { label: "Annuler", run: cancel },
    ];
  } else if (phase === "downloading") {
    text = progress === null ? "Téléchargement…" : `Téléchargement… ${progress} %`;
  } else if (phase === "installing") {
    text = "Installation…";
  } else if (phase === "error") {
    text = `Mise à jour impossible : ${error}`;
    actions = [later];
  } else if (kind === "package") {
    actions = [{ label: "Voir la nouvelle version", run: () => void openUrl(RELEASES_URL) }, later];
  } else {
    actions = [{ label: "Installer et redémarrer", run: () => void install() }, later];
  }

  return (
    <div role="status" className="flex shrink-0 items-center gap-3 border-t border-q-border bg-q-surface-2 px-4 py-2 text-sm text-q-text">
      <Download size={16} strokeWidth={1.75} className="shrink-0 text-q-text-2" />
      <span className="min-w-0 flex-1 truncate">{text}</span>
      {actions.map((a) => (
        <button key={a.label} type="button" className={BUTTON} onClick={a.run}>
          {a.label}
        </button>
      ))}
    </div>
  );
}

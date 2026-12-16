import { Copy } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { AccountGroup } from "../account/AccountGroup";
import { AppearanceGroup } from "../account/AppearanceGroup";
import { getSection } from "../app/sections";
import { useShell } from "../app/shell-store";
import * as api from "./api";
import { useMachineSettings } from "./machine-store";
import { BUTTON, ShortcutField } from "./ShortcutField";
import { Group, Row, Switch } from "./ui";
import { waylandHelp } from "./wayland-help";
import { VersionRow } from "../update/VersionRow";

function WaylandHelpBlock({ compositor }: { compositor: api.SessionInfo["compositor"] }) {
  const help = waylandHelp(compositor);
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex max-w-xl flex-col gap-2 py-3">
      <p className="text-sm text-q-text">
        Wayland ne permet pas à Quartz d'enregistrer un raccourci global. Associez{" "}
        <code className="whitespace-nowrap rounded bg-q-bg px-1 text-xs">quartz --toggle</code> à un raccourci de{" "}
        {help.title} :
      </p>
      <ul className="list-disc pl-5 text-xs text-q-text-2">
        {help.steps.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ul>
      {help.snippet && (
        <div className="relative">
          <pre className="overflow-x-auto rounded-md border border-q-border bg-q-bg p-3 text-xs text-q-text">
            {help.snippet}
          </pre>
          <button
            type="button"
            className={`${BUTTON} absolute top-2 right-2 flex items-center gap-1`}
            onClick={() => navigator.clipboard.writeText(help.snippet!).then(() => setCopied(true))}
          >
            <Copy size={14} strokeWidth={1.75} />
            Copier
          </button>
          {copied && <span className="text-xs text-q-text-2">Copié</span>}
        </div>
      )}
    </div>
  );
}

export function SettingsView() {
  // Partagés avec la palette (« Choisir la vault » les modifie aussi).
  const settings = useMachineSettings((s) => s.settings);
  const setSettings = useMachineSettings((s) => s.set);
  const [session, setSession] = useState<api.SessionInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([api.getMachineSettings(), api.getSessionInfo()]).then(([s, i]) => {
      setSettings(s);
      setSession(i);
    }, (e: unknown) => setError(String(e)));
  }, [setSettings]);

  // Applique une modification ; l'affichage suit la valeur renvoyée par Rust.
  const apply = useCallback((p: Promise<api.MachineSettings>) => p.then(setSettings), [setSettings]);
  const run = useCallback(
    (p: Promise<api.MachineSettings>) => apply(p).then(() => setError(null), (e: unknown) => setError(String(e))),
    [apply],
  );
  const onShortcut = useCallback((acc: string) => apply(api.setShortcut(acc)), [apply]);
  const onReset = useCallback(() => apply(api.setShortcut(null)), [apply]);

  // Défilement jusqu'au groupe demandé par la palette, une fois les réglages affichés.
  // Pendant une recherche, l'onglet est caché : on attend qu'il réapparaisse.
  const target = useShell((s) => s.settingsTarget);
  const searching = useShell((s) => s.query.trim() !== "");
  const ready = settings !== null && session !== null && !searching;
  useEffect(() => {
    if (!target || !ready) return;
    document.getElementById(`settings-${target}`)?.scrollIntoView({ block: "start" });
    useShell.getState().clearSettingsTarget();
  }, [target, ready]);

  const color = getSection("settings").color;
  if (!settings || !session) {
    return (
      <section className="flex flex-1 flex-col gap-1 p-6">
        <h1 className="text-lg font-semibold" style={{ color }}>Paramètres</h1>
        {error && <p role="alert" className="text-sm text-[#E8A3B8]">{error}</p>}
      </section>
    );
  }

  async function choose(field: "vaultPath" | "projectsDir") {
    const picked = await api.pickFolder();
    if (!picked || !settings) return;
    await run(api.setPaths({ vaultPath: settings.vaultPath, projectsDir: settings.projectsDir, [field]: picked }));
  }

  return (
    <section className="flex flex-1 flex-col gap-6 overflow-auto p-6">
      <h1 className="text-lg font-semibold" style={{ color }}>Paramètres</h1>
      {error && <p role="alert" className="text-sm text-[#E8A3B8]">{error}</p>}

      <Group id="general" title="Général">
        {session.wayland ? (
          <WaylandHelpBlock compositor={session.compositor} />
        ) : (
          <Row label="Raccourci global" hint="Affiche ou masque Quartz">
            <ShortcutField value={settings.shortcut ?? session.defaultShortcut} onChange={onShortcut} onReset={onReset} />
          </Row>
        )}
        <Row label="Démarrer avec la session" hint="Quartz se lance caché à l'ouverture de session">
          <Switch label="Démarrer avec la session" checked={settings.autostart} onChange={(v) => run(api.setAutostart(v))} />
        </Row>
        <Row label="Masquer quand Quartz perd le focus" hint="Clic dans une autre fenêtre">
          <Switch
            label="Masquer quand Quartz perd le focus"
            checked={settings.hideOnBlur}
            onChange={(v) => run(api.setHideOnBlur(v))}
          />
        </Row>
        <VersionRow />
      </Group>

      <Group id="chemins" title="Chemins">
        {(
          [
            ["vaultPath", "Vault Obsidian"],
            ["projectsDir", "Dossier des projets"],
          ] as const
        ).map(([field, label]) => (
          <Row key={field} label={label}>
            <div className="flex items-center gap-3">
              <span className="max-w-72 truncate text-sm text-q-text-2">{settings[field] ?? "Non défini"}</span>
              <button type="button" className={BUTTON} onClick={() => choose(field)}>
                Choisir…
              </button>
            </div>
          </Row>
        ))}
      </Group>

      <AccountGroup />

      <AppearanceGroup />
    </section>
  );
}

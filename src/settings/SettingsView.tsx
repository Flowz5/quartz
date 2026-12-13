import { Copy } from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { getSection } from "../app/sections";
import * as api from "./api";
import { BUTTON, ShortcutField } from "./ShortcutField";
import { waylandHelp } from "./wayland-help";

function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange(v: boolean): void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-5 w-9 shrink-0 rounded-full border border-q-border transition-colors ${checked ? "bg-q-accent" : "bg-q-surface-2"}`}
    >
      <span
        className={`absolute top-0.5 size-3.5 rounded-full bg-q-text transition-all ${checked ? "left-[18px]" : "left-0.5"}`}
      />
    </button>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-6 border-b border-q-border py-3 last:border-b-0">
      <div className="flex flex-col">
        <span className="text-sm text-q-text">{label}</span>
        {hint && <span className="text-xs text-q-text-2">{hint}</span>}
      </div>
      <div className="flex shrink-0 items-center">{children}</div>
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col">
      <h2 className="mb-1 text-xs font-semibold uppercase tracking-wide text-q-text-2">{title}</h2>
      <div className="rounded-[10px] border border-q-border bg-q-surface-2/40 px-4">{children}</div>
    </section>
  );
}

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
  const [settings, setSettings] = useState<api.MachineSettings | null>(null);
  const [session, setSession] = useState<api.SessionInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([api.getMachineSettings(), api.getSessionInfo()]).then(([s, i]) => {
      setSettings(s);
      setSession(i);
    }, (e: unknown) => setError(String(e)));
  }, []);

  // Applique une modification ; l'affichage suit la valeur renvoyée par Rust.
  const apply = useCallback((p: Promise<api.MachineSettings>) => p.then(setSettings), []);
  const run = useCallback(
    (p: Promise<api.MachineSettings>) => apply(p).then(() => setError(null), (e: unknown) => setError(String(e))),
    [apply],
  );
  const onShortcut = useCallback((acc: string) => apply(api.setShortcut(acc)), [apply]);
  const onReset = useCallback(() => apply(api.setShortcut(null)), [apply]);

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

      <Group title="Général">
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
      </Group>

      <Group title="Chemins">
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
    </section>
  );
}

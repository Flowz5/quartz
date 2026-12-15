import { X } from "lucide-react";
import { BUTTON } from "../../settings/ShortcutField";
import { tabLabels } from "./model";
import { useWorkspace } from "./workspace-store";

const TAB = "group flex items-center gap-1.5 border-r border-q-border px-3 py-1.5 text-[13px]";

export function TabBar() {
  const tabs = useWorkspace((s) => s.tabs);
  const active = useWorkspace((s) => s.active);
  const closing = useWorkspace((s) => s.closing);
  const { activate, requestClose, close, cancelClose } = useWorkspace.getState();
  const labels = tabLabels(tabs.map((t) => t.path));
  const tone = (on: boolean) => (on ? "bg-q-surface-2 text-q-text" : "text-q-text-2 hover:text-q-text");

  return (
    <>
      <div role="tablist" className="flex shrink-0 overflow-x-auto border-b border-q-border">
        <button type="button" role="tab" aria-label="Aperçu" aria-selected={active === null} className={`${TAB} ${tone(active === null)}`} onClick={() => void activate(null)}>
          Aperçu
        </button>
        {tabs.map((t) => {
          const label = labels[t.path];
          const on = active === t.path;
          return (
            <div key={t.path} className={`${TAB} ${tone(on)}`} title={t.path}>
              <button
                type="button"
                role="tab"
                aria-label={t.draft !== null ? `${label}, modifié` : label}
                aria-selected={on}
                className="flex items-center gap-1.5"
                onClick={() => void activate(t.path)}
              >
                {label}
                {t.draft !== null && <span aria-hidden="true">●</span>}
              </button>
              <button
                type="button"
                aria-label={`Fermer ${label}`}
                className={`rounded p-0.5 hover:bg-q-surface ${on ? "" : "opacity-0 group-hover:opacity-100 focus:opacity-100"}`}
                onClick={() => requestClose(t.path)}
              >
                <X size={12} />
              </button>
            </div>
          );
        })}
      </div>
      {closing && (
        <div className="flex items-center gap-3 border-b border-q-border bg-q-surface-2/60 px-4 py-2 text-sm text-q-text">
          Fermer sans enregistrer ?
          <button type="button" className={BUTTON} onClick={() => close(closing)}>
            Fermer
          </button>
          <button type="button" className={BUTTON} onClick={cancelClose}>
            Annuler
          </button>
        </div>
      )}
    </>
  );
}

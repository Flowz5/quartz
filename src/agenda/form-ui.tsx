import type { ReactNode } from "react";
import { AgendaError } from "./google";

export const FIELD =
  "w-full rounded-md border border-q-border bg-q-bg px-2.5 py-1 text-sm text-q-text outline-none focus:border-[#A98BE0] disabled:opacity-60";

/** Fond et cadre communs aux fiches et formulaires de l'agenda. */
export function Sheet({ label, onClose, children }: { label: string; onClose(): void; children: ReactNode }) {
  return (
    <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/30" onClick={onClose}>
      <div
        role="dialog"
        aria-label={label}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[85%] w-[28rem] flex-col gap-3 overflow-y-auto rounded-[12px] border border-q-border bg-q-surface p-4 shadow-xl outline-none"
      >
        {children}
      </div>
    </div>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-xs text-q-text-2">
      {label}
      {children}
    </label>
  );
}

/** Message d'un refus de Google, ou « Hors ligne ». */
export function writeError(e: unknown, verb = "enregistrement"): string {
  if (e instanceof AgendaError && e.kind === "network") return `Hors ligne : ${verb} impossible`;
  return e instanceof Error && e.message ? e.message : `Échec de l'${verb}`;
}

/** Bascule Événement / Tâche, à la création seulement. */
export function KindSwitch({ kind, onTask, onEvent }: { kind: "event" | "task"; onTask?(): void; onEvent?(): void }) {
  const cls = (on: boolean) => `rounded px-2.5 py-0.5 text-xs ${on ? "bg-q-surface-2 text-q-text" : "text-q-text-2 hover:text-q-text"}`;
  return (
    <div className="flex self-start rounded-md border border-q-border p-0.5">
      <button type="button" aria-pressed={kind === "event"} className={cls(kind === "event")} onClick={onEvent}>
        Événement
      </button>
      <button type="button" aria-pressed={kind === "task"} className={cls(kind === "task")} onClick={onTask}>
        Tâche
      </button>
    </div>
  );
}

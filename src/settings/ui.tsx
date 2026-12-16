import type { ReactNode } from "react";

export function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange(v: boolean): void }) {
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

export function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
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

export function Group({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
  return (
    <section id={id ? `settings-${id}` : undefined} className="flex scroll-mt-6 flex-col">
      <h2 className="mb-1 text-xs font-semibold uppercase tracking-wide text-q-text-2">{title}</h2>
      <div className="rounded-[10px] border border-q-border bg-q-surface-2/40 px-4">{children}</div>
    </section>
  );
}

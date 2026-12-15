import { openUrl } from "@tauri-apps/plugin-opener";
import { Check, Circle, RefreshCw, X } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { useShell } from "../../app/shell-store";
import { BUTTON } from "../../settings/ShortcutField";
import { useGit } from "../git-store";
import { useGithub } from "../github-store";
import type { Project } from "../model";
import type { Checks } from "../pulls";
import { relativeTime } from "../time";

export const GREEN = "#8FCBA6";
export const AMBER = "#E8B75A";
export const ROSE_STATE = "#E8A3B8";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-1">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-q-text-2">{title}</h3>
      {children}
    </section>
  );
}

function AheadBehind({ ahead, behind }: { ahead: number; behind: number }) {
  return (
    <>
      {ahead > 0 && <span className="text-q-text-2">↑{ahead}</span>}
      {behind > 0 && <span style={{ color: AMBER }}>↓{behind}</span>}
    </>
  );
}

function ChecksIcon({ checks }: { checks: Checks }) {
  if (checks === "success") return <Check size={14} aria-label="Vérifications réussies" style={{ color: GREEN }} />;
  if (checks === "failure") return <X size={14} aria-label="Vérifications en échec" style={{ color: ROSE_STATE }} />;
  if (checks === "pending") return <Circle size={10} fill={AMBER} aria-label="Vérifications en cours" style={{ color: AMBER }} />;
  return <span className="w-3.5" />;
}

const modifiedLabel = (n: number) => (n === 0 ? "Aucune modification" : n === 1 ? "1 fichier modifié" : `${n} fichiers modifiés`);

/** Sections Git et GitHub de l'Aperçu (dossier du projet présent sur la machine). */
export function GitOverview({ project }: { project: Project }) {
  const { info, error, fetching, fetchedAt, fetchError, pulls, pullsError } = useGit();
  const connected = useGithub((s) => s.connected);
  const now = new Date(Date.now());

  useEffect(() => {
    void useGit.getState().load(project.id, project.repo);
  }, [project.id, project.repo]);

  if (info === undefined) return error ? <p className="text-sm text-q-text-2">{error}</p> : null;
  if (info === null) return <p className="text-sm text-q-text-2">Ce dossier n'est pas un dépôt Git.</p>;

  const fetchLabel = fetching
    ? "Récupération…"
    : fetchError
      ? `Récupération impossible : ${fetchError}`
      : fetchedAt !== null
        ? `Récupéré ${relativeTime(new Date(fetchedAt).toISOString(), now)}`
        : "Jamais récupéré";
  const commitUrl = (hash: string) => (project.repo ? `https://github.com/${project.repo}/commit/${hash}` : null);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <strong className="font-semibold text-q-text">{info.branch ?? info.head ?? "(aucun commit)"}</strong>
          <AheadBehind ahead={info.ahead} behind={info.behind} />
          {info.upstream ? <span className="text-q-text-2">{info.upstream}</span> : <span className="text-q-text-2">sans suivi</span>}
          <span aria-hidden="true" className="text-q-text-2">·</span>
          <span className="text-q-text-2">{modifiedLabel(Object.keys(info.changes).length)}</span>
        </div>
        <div className="flex items-center gap-2 text-xs text-q-text-2">
          <span>{fetchLabel}</span>
          <button
            type="button"
            className="flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-q-surface-2 hover:text-q-text disabled:opacity-50"
            disabled={fetching}
            onClick={() => void useGit.getState().fetchRemote(true)}
          >
            <RefreshCw size={12} />
            Actualiser
          </button>
        </div>
      </div>

      {project.repo && (
        <Section title="Pull requests">
          {!connected ? (
            <button type="button" className={`${BUTTON} self-start`} onClick={() => useShell.getState().openSettings("comptes")}>
              Connecter GitHub pour voir les pull requests
            </button>
          ) : pullsError ? (
            <p className="text-sm text-q-text-2">{pullsError}</p>
          ) : pulls === null ? null : pulls.length === 0 ? (
            <p className="text-sm text-q-text-2">Aucune pull request ouverte</p>
          ) : (
            <ul aria-label="Pull requests" className="flex flex-col">
              {pulls.map((p) => (
                <li key={p.number}>
                  <button
                    type="button"
                    className="flex w-full items-center gap-2 rounded px-1.5 py-1 text-left text-sm hover:bg-q-surface-2"
                    onClick={() => void openUrl(p.url)}
                  >
                    <ChecksIcon checks={p.checks} />
                    <span className="text-q-text-2">#{p.number}</span>
                    <span className="min-w-0 flex-1 truncate text-q-text">{p.title}</span>
                    {p.draft && <span className="rounded border border-q-border px-1 text-xs text-q-text-2">Brouillon</span>}
                    <span className="truncate text-xs text-q-text-2">{`${p.head} → ${p.base}`}</span>
                    {p.updatedAt && <span className="shrink-0 text-xs text-q-text-2">{relativeTime(p.updatedAt, now)}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}

      {info.branches.length > 0 && (
        <Section title="Branches">
          <ul aria-label="Branches" className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {info.branches.map((b) => (
              <li key={b.name} className="flex items-center gap-1.5">
                <span className={b.current ? "font-semibold text-q-text" : "text-q-text-2"}>{b.name}</span>
                {b.upstream ? <AheadBehind ahead={b.ahead} behind={b.behind} /> : <span className="text-xs text-q-text-2 opacity-70">sans suivi</span>}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {info.commits.length > 0 && (
        <Section title="Derniers commits">
          <ul aria-label="Derniers commits" className="flex flex-col text-sm">
            {info.commits.map((c) => {
              const url = commitUrl(c.hash);
              return (
                <li key={c.hash} className="flex items-center gap-3 px-1.5 py-0.5">
                  {url ? (
                    <button type="button" className="font-mono text-xs text-q-text-2 hover:underline" onClick={() => void openUrl(url)}>
                      {c.short}
                    </button>
                  ) : (
                    <span className="font-mono text-xs text-q-text-2">{c.short}</span>
                  )}
                  <span className="min-w-0 flex-1 truncate text-q-text">{c.subject}</span>
                  <span className="shrink-0 text-xs text-q-text-2">{`${c.author} · ${relativeTime(c.date, now)}`}</span>
                </li>
              );
            })}
          </ul>
        </Section>
      )}
    </div>
  );
}

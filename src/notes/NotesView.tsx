import { useMemo, useState } from "react";
import { getSection } from "../app/sections";
import * as settingsApi from "../settings/api";
import { useMachineSettings } from "../settings/machine-store";
import { BUTTON } from "../settings/ShortcutField";
import { openAttachment, vaultErrorMessage } from "./api";
import { NoteEditor } from "./editor/NoteEditor";
import { resolveLink, type WikiLink } from "./links";
import { noteFileName } from "./names";
import { isDirty, useNotes } from "./notes-store";
import { NoteTree } from "./NoteTree";

const dirOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf("/")));

function Banner({ text, children }: { text: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 border-b border-q-border bg-[#E8B75A]/10 px-4 py-2 text-sm text-q-text">
      <span className="flex-1">{text}</span>
      {children}
    </div>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">{children}</div>;
}

async function chooseVault() {
  const picked = await settingsApi.pickFolder();
  if (!picked) return;
  const current = useMachineSettings.getState().settings;
  useMachineSettings.getState().set(await settingsApi.setPaths({ vaultPath: picked, projectsDir: current?.projectsDir ?? null }));
}

function Editor() {
  const note = useNotes((s) => s.note);
  const entries = useNotes((s) => s.entries);
  const { edit, flush, keepDisk, keepMine, recreate, close, open, createNote } = useNotes.getState();
  const [missing, setMissing] = useState<string | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);
  const notePaths = useMemo(() => entries.filter((e) => !e.dir).map((e) => e.path), [entries]);

  if (!note) return <Centered><p className="text-sm text-q-text-2">Choisissez une note ou créez-en une.</p></Centered>;

  async function openLink(link: WikiLink) {
    if (!note) return;
    setLinkError(null);
    const attachment = link.embed || (/\.[^/.]+$/.test(link.target) && !/\.md$/i.test(link.target));
    if (attachment) {
      const here = dirOf(note.path);
      const candidates = [...new Set([here ? `${here}/${link.target}` : link.target, link.target])];
      for (const c of candidates) {
        try {
          await openAttachment(c);
          return;
        } catch {
          /* candidat suivant */
        }
      }
      setLinkError(`Pièce jointe introuvable : ${link.target}`);
      return;
    }
    const target = resolveLink(link.target, note.path, notePaths);
    if (target) void open(target);
    else setMissing(link.target);
  }

  const status = note.readOnly
    ? "Lecture seule"
    : note.saving
      ? "Enregistrement…"
      : isDirty(note)
        ? "Modifié"
        : "Enregistré";

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="flex items-center gap-3 border-b border-q-border px-4 py-2">
        <span className="min-w-0 flex-1 truncate text-sm text-q-text-2">
          {note.path.replace(/\.md$/i, "").split("/").join(" / ")}
        </span>
        {note.error ? (
          <span role="alert" className="shrink-0 text-xs text-[#E8A3B8]">{note.error}</span>
        ) : (
          <span className="shrink-0 text-xs text-q-text-2">{status}</span>
        )}
      </div>
      {note.conflict && (
        <Banner text="Cette note a été modifiée ailleurs.">
          <button type="button" className={BUTTON} onClick={() => void keepDisk()}>Garder la version du disque</button>
          <button type="button" className={BUTTON} onClick={() => void keepMine()}>Garder la mienne</button>
        </Banner>
      )}
      {note.deleted && (
        <Banner text="Cette note a été supprimée ailleurs.">
          <button type="button" className={BUTTON} onClick={() => void recreate()}>Recréer</button>
          <button type="button" className={BUTTON} onClick={close}>Fermer</button>
        </Banner>
      )}
      {missing && (
        <Banner text={`Créer « ${missing} » ?`}>
          <button
            type="button"
            className={BUTTON}
            onClick={() => {
              const path = noteFileName(missing);
              setMissing(null);
              createNote(path).catch((e: unknown) => setLinkError(vaultErrorMessage(e)));
            }}
          >
            Créer
          </button>
          <button type="button" className={BUTTON} onClick={() => setMissing(null)}>Annuler</button>
        </Banner>
      )}
      {linkError && <Banner text={linkError}><button type="button" className={BUTTON} onClick={() => setLinkError(null)}>Fermer</button></Banner>}
      <div className="min-h-0 flex-1">
        <NoteEditor
          path={note.path}
          text={note.text}
          readOnly={note.readOnly}
          onChange={edit}
          onOpenLink={(l) => void openLink(l)}
          onSave={() => void flush()}
        />
      </div>
    </div>
  );
}

export function NotesView() {
  const status = useNotes((s) => s.status);
  const vaultPath = useMachineSettings((s) => s.settings?.vaultPath ?? null);
  const color = getSection("notes").color;

  if (status === "loading") return <Centered><p className="text-sm text-q-text-2">Chargement…</p></Centered>;
  if (status === "unset") {
    return (
      <Centered>
        <p className="text-sm text-q-text">Aucune vault choisie</p>
        <button type="button" className={BUTTON} onClick={() => void chooseVault()}>Choisir la vault</button>
      </Centered>
    );
  }
  if (status === "missing") {
    return (
      <Centered>
        <p className="text-sm font-semibold" style={{ color }}>Vault introuvable</p>
        {vaultPath && <p className="text-xs text-q-text-2">{vaultPath}</p>}
        <button type="button" className={BUTTON} onClick={() => void useNotes.getState().refresh()}>Réessayer</button>
      </Centered>
    );
  }
  const vaultName = vaultPath ? vaultPath.replace(/[/\\]+$/, "").split(/[/\\]/).pop() ?? "" : "";
  return (
    <section className="flex min-h-0 flex-1">
      <NoteTree vaultName={vaultName} />
      <Editor />
    </section>
  );
}

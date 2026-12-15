import { Check, ChevronLeft, Circle, Loader2, MinusCircle, X } from "lucide-react";
import { useState } from "react";
import { useShell } from "../../app/shell-store";
import { useCardKeys } from "../../app/use-card-keys";
import { useMachineSettings } from "../../settings/machine-store";
import { BUTTON } from "../../settings/ShortcutField";
import { useGithub } from "../github-store";
import { notesDirFor, shortPath } from "../model";
import { useProjects } from "../projects-store";
import { ROSE, useHome } from "../ui";
import { useCreate, type CreateForm, type StepState } from "./create-store";
import { STEPS, TEMPLATES, nameError, type Template } from "./model";

const INPUT = "rounded-md border border-q-border bg-q-surface px-2 py-1 text-sm text-q-text outline-none focus:border-q-accent";
const LABEL = "w-36 shrink-0 text-sm text-q-text-2";

const STATE_LABEL: Record<StepState, string> = {
  pending: "en attente",
  running: "en cours",
  done: "faite",
  failed: "échouée",
  skipped: "ignorée",
};

function StepIcon({ state }: { state: StepState }) {
  if (state === "running") return <Loader2 size={14} className="animate-spin text-q-text-2" />;
  if (state === "done") return <Check size={14} style={{ color: "#8FCBA6" }} />;
  if (state === "failed") return <X size={14} style={{ color: ROSE }} />;
  if (state === "skipped") return <MinusCircle size={14} className="text-q-text-2" />;
  return <Circle size={14} className="text-q-text-2 opacity-50" />;
}

function Steps() {
  const steps = useCreate((s) => s.steps);
  const error = useCreate((s) => s.error);
  const projectId = useCreate((s) => s.projectId);
  const running = Object.values(steps).includes("running");
  const failed = Object.values(steps).includes("failed");
  const finished = steps.list === "done";

  function close() {
    useCreate.getState().close();
    useProjects.getState().back();
  }

  return (
    <div className="flex flex-col gap-4 px-6 py-4">
      <ol aria-label="Étapes" className="flex flex-col gap-2">
        {STEPS.map(({ id, label }) => (
          <li key={id} aria-label={`${label} : ${STATE_LABEL[steps[id]]}`} className="flex flex-col gap-1 text-sm">
            <div className="flex items-center gap-2">
              <StepIcon state={steps[id]} />
              <span className={steps[id] === "pending" ? "text-q-text-2" : "text-q-text"}>{label}</span>
              {steps[id] === "skipped" && <span className="text-xs text-q-text-2">ignorée : vault non configurée</span>}
            </div>
            {steps[id] === "failed" && error && (
              <p role="alert" className="pl-6 text-xs" style={{ color: ROSE }}>
                {error}
              </p>
            )}
          </li>
        ))}
      </ol>
      {finished && <p className="text-sm text-q-text">Projet créé</p>}
      {!running && (failed || finished) && (
        <div className="flex gap-2">
          {failed && (
            <button type="button" className={BUTTON} onClick={() => void useCreate.getState().retry()}>
              Réessayer
            </button>
          )}
          {finished && projectId && (
            <button
              type="button"
              className={BUTTON}
              onClick={() => {
                useCreate.getState().close();
                useProjects.getState().open(projectId);
              }}
            >
              Ouvrir le projet
            </button>
          )}
          <button type="button" className={BUTTON} onClick={close}>
            Fermer
          </button>
        </div>
      )}
    </div>
  );
}

function Form() {
  const login = useGithub((s) => s.login);
  const projectsDir = useMachineSettings((s) => s.settings?.projectsDir ?? null);
  const checking = useCreate((s) => s.checking);
  const formError = useCreate((s) => s.formError);
  const home = useHome();
  const [form, setForm] = useState<CreateForm>({ name: "", description: "", private: true, template: "node", notesDir: "" });
  const [notesEdited, setNotesEdited] = useState(false);
  const invalid = form.name ? nameError(form.name) : null;
  const canCreate = form.name !== "" && !invalid && !checking;

  function submit() {
    if (canCreate) void useCreate.getState().start({ ...form, notesDir: form.notesDir.trim() || notesDirFor(form.name) });
  }
  useCardKeys(() => useProjects.getState().back(), submit);

  return (
    <form
      className="flex flex-col gap-3 px-6 py-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <label className="flex items-center gap-3">
        <span className={LABEL}>Nom</span>
        <input
          aria-label="Nom"
          autoFocus
          className={`${INPUT} w-72`}
          value={form.name}
          onChange={(e) => {
            const name = e.target.value;
            setForm((f) => ({ ...f, name, notesDir: notesEdited ? f.notesDir : name ? notesDirFor(name) : "" }));
          }}
        />
      </label>
      {invalid && <p className="pl-39 text-xs" style={{ color: ROSE }}>{invalid}</p>}
      {form.name && !invalid && projectsDir && (
        <p className="pl-39 text-xs text-q-text-2">{`${shortPath(projectsDir, home)}/${form.name} · github.com/${login ?? "…"}/${form.name}`}</p>
      )}
      <label className="flex items-center gap-3">
        <span className={LABEL}>Description</span>
        <input aria-label="Description" className={`${INPUT} flex-1`} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
      </label>
      <fieldset className="flex items-center gap-3">
        <legend className="sr-only">Visibilité</legend>
        <span className={LABEL} aria-hidden="true">
          Visibilité
        </span>
        {[
          { label: "Privé", value: true },
          { label: "Public", value: false },
        ].map((o) => (
          <label key={o.label} className="flex items-center gap-1.5 text-sm text-q-text">
            <input type="radio" name="visibility" checked={form.private === o.value} onChange={() => setForm((f) => ({ ...f, private: o.value }))} />
            {o.label}
          </label>
        ))}
      </fieldset>
      <label className="flex items-center gap-3">
        <span className={LABEL}>.gitignore</span>
        <select aria-label=".gitignore" className={INPUT} value={form.template} onChange={(e) => setForm((f) => ({ ...f, template: e.target.value as Template }))}>
          {TEMPLATES.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>
      </label>
      <label className="flex items-center gap-3">
        <span className={LABEL}>Dossier de notes</span>
        <input
          aria-label="Dossier de notes"
          className={`${INPUT} w-72`}
          value={form.notesDir}
          onChange={(e) => {
            setNotesEdited(true);
            setForm((f) => ({ ...f, notesDir: e.target.value }));
          }}
        />
      </label>
      {formError && (
        <p role="alert" className="text-sm" style={{ color: ROSE }}>
          {formError}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" className={BUTTON} disabled={!canCreate}>
          Créer
        </button>
        <button type="button" className={BUTTON} onClick={() => useProjects.getState().back()}>
          Annuler
        </button>
      </div>
    </form>
  );
}

/** Écran « Créer un projet » : formulaire, puis étapes de la création. */
export function CreateProject() {
  const connected = useGithub((s) => s.connected);
  const started = useCreate((s) => s.form !== null);

  return (
    <section aria-label="Créer un projet" className="flex min-h-0 flex-1 flex-col overflow-auto">
      <header className="flex items-center gap-2 border-b border-q-border px-4 py-2">
        <button type="button" className={`${BUTTON} flex items-center gap-1`} onClick={() => useProjects.getState().back()}>
          <ChevronLeft size={14} />
          Projets
        </button>
        <h1 className="flex-1 text-base font-semibold" style={{ color: ROSE }}>
          Créer un projet
        </h1>
      </header>
      {started ? <StepsWithEscape /> : connected ? <Form /> : <NeedsGithub />}
    </section>
  );
}

function StepsWithEscape() {
  // La création continue en arrière-plan : Échap revient seulement à la liste.
  useCardKeys(() => useProjects.getState().back());
  return <Steps />;
}

function NeedsGithub() {
  useCardKeys(() => useProjects.getState().back());
  return (
    <div className="flex flex-col items-start gap-2 px-6 py-4 text-sm text-q-text-2">
      La création d'un projet passe par GitHub.
      <button type="button" className={BUTTON} onClick={() => useShell.getState().openSettings("comptes")}>
        Connecter GitHub
      </button>
    </div>
  );
}

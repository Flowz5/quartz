import { useGithub } from "../projects/github-store";
import { BUTTON } from "../settings/ShortcutField";
import { Row } from "../settings/ui";

/** Paramètres > Comptes : connexion GitHub par code (device flow). */
export function GitHubRow() {
  const { connected, lost, login, pending, error, signIn, cancel, signOut } = useGithub();

  let content;
  if (pending === "starting") {
    content = <span className="text-sm text-q-text-2">Demande d'un code…</span>;
  } else if (pending) {
    content = (
      <div className="flex flex-col items-end gap-2">
        <span className="font-mono text-lg tracking-widest text-q-text">{pending.userCode}</span>
        <span className="text-xs text-q-text-2">À saisir sur {pending.verificationUri.replace(/^https:\/\//, "")}</span>
        <div className="flex gap-2">
          <button type="button" className={BUTTON} onClick={() => void navigator.clipboard.writeText(pending.userCode)}>
            Copier
          </button>
          <button type="button" className={BUTTON} onClick={() => void cancel()}>
            Annuler
          </button>
        </div>
      </div>
    );
  } else if (connected) {
    content = (
      <div className="flex items-center gap-3">
        {login && (
          <span className="text-sm text-q-text-2">
            Connecté en tant que <strong className="font-semibold text-q-text">{login}</strong>
          </span>
        )}
        <button type="button" className={BUTTON} onClick={() => void signOut()}>
          Déconnecter
        </button>
      </div>
    );
  } else {
    content = (
      <button type="button" className={BUTTON} onClick={() => void signIn()}>
        {lost ? "Reconnecter GitHub" : "Connecter GitHub"}
      </button>
    );
  }

  return (
    <Row label="GitHub" hint="Projets et dépôts">
      <div className="flex flex-col items-end gap-1">
        {content}
        {error && (
          <span role="alert" className="text-xs text-[#E8A3B8]">
            {error}
          </span>
        )}
      </div>
    </Row>
  );
}

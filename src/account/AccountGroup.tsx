import { LogIn } from "lucide-react";
import { useEffect, useState, type FormEvent, type KeyboardEvent } from "react";
import { CalendarPicker } from "../agenda/CalendarPicker";
import { BUTTON } from "../settings/ShortcutField";
import { Group, Row } from "../settings/ui";
import { GitHubRow } from "./GitHubRow";
import * as authApi from "./auth-api";
import { refreshGoogle, useAuth } from "./auth-store";

const INPUT =
  "w-64 rounded-md border border-q-border bg-q-bg px-2.5 py-1 text-sm text-q-text outline-none focus:border-q-accent";

/** Échap dans un champ : quitte le champ sans masquer l'overlay (le shell écoute sur window). */
function keepEscape(e: KeyboardEvent<HTMLInputElement>) {
  if (e.key === "Escape") {
    e.stopPropagation();
    e.currentTarget.blur();
  }
}

function SignInForm() {
  const run = useAuth((s) => s.run);
  const pending = useAuth((s) => s.pending);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  function submit(e: FormEvent) {
    e.preventDefault();
    setNotice(null);
    void run("email", () => authApi.signInWithEmail(email, password));
  }

  if (pending === "google") {
    return (
      <Row label="En attente du navigateur…" hint="Terminez la connexion dans l'onglet ouvert">
        <button type="button" className={BUTTON} onClick={() => void authApi.cancelGoogle()}>
          Annuler
        </button>
      </Row>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col">
      <Row label="Email">
        <input
          aria-label="Email"
          type="email"
          autoComplete="email"
          className={INPUT}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          onKeyDown={keepEscape}
        />
      </Row>
      <Row label="Mot de passe">
        <input
          aria-label="Mot de passe"
          type="password"
          autoComplete="current-password"
          className={INPUT}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          onKeyDown={keepEscape}
        />
      </Row>
      <div className="flex flex-wrap items-center gap-2 border-b border-q-border py-3">
        <button type="submit" className={BUTTON} disabled={pending !== null}>
          Se connecter
        </button>
        <button
          type="button"
          className={BUTTON}
          disabled={pending !== null}
          onClick={() => {
            setNotice(null);
            void run("email", () => authApi.createAccount(email, password));
          }}
        >
          Créer un compte
        </button>
        <button
          type="button"
          className="text-sm text-q-text-2 underline-offset-2 hover:underline disabled:opacity-50 disabled:no-underline"
          disabled={!email || pending !== null}
          onClick={() =>
            void run("email", async () => {
              await authApi.sendPasswordReset(email);
              setNotice("Email de réinitialisation envoyé");
            })
          }
        >
          Mot de passe oublié
        </button>
        {notice && (
          <span role="status" className="text-xs text-q-text-2">
            {notice}
          </span>
        )}
      </div>
      <div className="py-3">
        <button
          type="button"
          className={`${BUTTON} flex items-center gap-2`}
          disabled={pending !== null}
          onClick={() => void run("google", authApi.signInWithGoogle)}
        >
          <LogIn size={14} strokeWidth={1.75} />
          Continuer avec Google
        </button>
      </div>
    </form>
  );
}

function GoogleRow({ user }: { user: authApi.AccountUser }) {
  const run = useAuth((s) => s.run);
  const pending = useAuth((s) => s.pending);
  const googleConnected = useAuth((s) => s.googleConnected);
  const isProvider = user.providers.includes("google.com");

  let content;
  if (pending === "google") {
    content = (
      <div className="flex items-center gap-3">
        <span className="text-sm text-q-text-2">En attente du navigateur…</span>
        <button type="button" className={BUTTON} onClick={() => void authApi.cancelGoogle()}>
          Annuler
        </button>
      </div>
    );
  } else if (isProvider && googleConnected) {
    content = <span className="text-sm text-q-text-2">Connecté</span>;
  } else if (isProvider) {
    content = (
      <button type="button" className={BUTTON} onClick={() => void run("google", authApi.reconnectGoogle)}>
        Reconnecter Google
      </button>
    );
  } else {
    content = (
      <button type="button" className={BUTTON} onClick={() => void run("google", authApi.linkGoogle)}>
        Lier un compte Google
      </button>
    );
  }
  return (
    <>
      <Row label="Google" hint="Agenda et tâches">
        {content}
      </Row>
      {googleConnected && (
        <Row label="Agendas affichés" hint="Synchronisés avec votre compte">
          <CalendarPicker />
        </Row>
      )}
    </>
  );
}

export function AccountGroup() {
  const status = useAuth((s) => s.status);
  const user = useAuth((s) => s.user);
  const error = useAuth((s) => s.error);
  const run = useAuth((s) => s.run);

  // L'accès Google a pu être perdu depuis le dernier affichage (révocation, trousseau vidé).
  useEffect(() => {
    if (user) void refreshGoogle();
  }, [user]);

  let body;
  if (status === "unconfigured") {
    body = (
      <p className="py-3 text-sm text-q-text-2">Comptes non configurés sur cette installation (voir docs/comptes.md)</p>
    );
  } else if (status === "loading") {
    body = <p className="py-3 text-sm text-q-text-2">Chargement…</p>;
  } else if (!user) {
    body = <SignInForm />;
  } else {
    body = (
      <>
        <Row label={user.displayName ?? user.email ?? "Compte Quartz"} hint={user.displayName ? (user.email ?? undefined) : undefined}>
          <button type="button" className={BUTTON} onClick={() => void run("email", authApi.signOut)}>
            Se déconnecter
          </button>
        </Row>
        <GoogleRow user={user} />
        <GitHubRow />
      </>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <Group id="comptes" title="Comptes">{body}</Group>
      {error && (
        <p role="alert" className="text-sm text-[#E8A3B8]">
          {error}
        </p>
      )}
    </div>
  );
}

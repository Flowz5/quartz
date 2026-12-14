const FIREBASE: Record<string, string> = {
  "auth/invalid-credential": "Email ou mot de passe incorrect",
  "auth/wrong-password": "Email ou mot de passe incorrect",
  "auth/user-not-found": "Email ou mot de passe incorrect",
  "auth/email-already-in-use": "Un compte existe déjà avec cet email",
  "auth/weak-password": "Mot de passe trop court (6 caractères minimum)",
  "auth/invalid-email": "Adresse email invalide",
  "auth/missing-password": "Mot de passe manquant",
  "auth/network-request-failed": "Pas de connexion internet",
  "auth/credential-already-in-use": "Ce compte Google est déjà lié à un autre compte Quartz",
  "auth/provider-already-linked": "Un compte Google est déjà lié à ce compte",
  "auth/user-mismatch": "Ce compte Google n'est pas celui lié à votre compte Quartz",
  "auth/too-many-requests": "Trop de tentatives, réessayez plus tard",
};

/** Message à afficher pour une erreur Firebase ou Rust (`GoogleError`) ; `null` pour une annulation. */
export function authErrorMessage(e: unknown): string | null {
  if (typeof e === "string") return e;
  if (typeof e !== "object" || e === null) return String(e);
  const { code, message } = e as { code?: unknown; message?: unknown };
  if (code === "cancelled") return null;
  if (typeof code === "string") {
    if (FIREBASE[code]) return FIREBASE[code];
    // Erreurs Rust : code sans préfixe « auth/ », message déjà en français.
    if (!code.startsWith("auth/") && typeof message === "string") return message;
    return `Erreur inattendue : ${code}`;
  }
  return typeof message === "string" ? message : String(e);
}

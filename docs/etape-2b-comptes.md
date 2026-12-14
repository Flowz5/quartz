# Étape 2b — Comptes : plan d'implémentation

> **Pour les agents :** sous-skill requis : superpowers:subagent-driven-development (recommandé) ou superpowers:executing-plans, tâche par tâche. Les étapes utilisent des cases à cocher (`- [ ]`) pour le suivi.

**Objectif :** se connecter à Quartz avec un compte Firebase (email + mot de passe, ou Google via le navigateur système), garder le refresh token Google dans le trousseau, et synchroniser les réglages « compte » entre machines via Firestore. Les premiers réglages synchronisés sont ceux du groupe Apparence.

**Architecture :**
- **Rust** gère tout ce qui touche à Google OAuth (`src-tauri/src/google/`) :
  - la boucle locale `127.0.0.1` et le PKCE ;
  - l'échange du code et le rafraîchissement des jetons ;
  - le trousseau, via la crate `keyring`.
- Le refresh token **ne quitte jamais Rust**. Le front ne reçoit que le jeton d'identité et un jeton d'accès, qu'il passe à Firebase (`signInWithCredential` ou `linkWithCredential`).
- **Le front** utilise le SDK JS `firebase` :
  - Auth, persistée en IndexedDB ;
  - Firestore, avec cache local persistant.
  
  Il passe par un adaptateur (`src/account/auth-api.ts`) qui est simulé dans les tests.
- Les réglages « compte » sont dans le document `users/{uid}/settings/account`. Un chemin à 3 segments serait une collection, d'où le document `account`.
- Quartz reste **utilisable sans compte** : tout ce qui est local marche comme avant.

**Stack :** existante, plus :
- côté npm : `firebase` ;
- côté Rust : `keyring` (Secret Service sous Linux, Credential Manager sous Windows), `ureq` (HTTP), `sha2`, `base64`, `rand`, `url` et `tauri-plugin-opener` (ouverture du navigateur système depuis Rust) ;
- en build : `dotenvy`.

**Spec :** [`docs/plan.md`](plan.md), §5.9 (groupes Comptes et Apparence) et §5.10.

## Contraintes globales

- Aucun emoji dans l'interface (icônes `lucide-react`), interface en français.
- La configuration est dans **`.env.local` à la racine**, ignoré par git (`*.local`). Un `.env.example` versionné liste les clés :
  - `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID` et `VITE_FIREBASE_APP_ID` (lus par Vite) ;
  - `QUARTZ_GOOGLE_CLIENT_ID` et `QUARTZ_GOOGLE_CLIENT_SECRET` (lus **uniquement** par `build.rs`, via `cargo:rustc-env`, puis `option_env!` : jamais exposés au front).
- Une configuration absente ne doit pas faire échouer le build. Elle donne un état « non configuré », affiché dans le groupe Comptes.
- Les scopes Google sont exactement : `openid email profile https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/tasks`. La demande inclut `access_type=offline` et `prompt=consent`, pour toujours recevoir un refresh token.
- Redirection : `http://127.0.0.1:{port}/`, avec un port libre choisi par l'OS (bind sur le port `0`). Délai d'attente : **5 minutes**.
- Trousseau : service `dev.flowz5.quartz`, entrée `google-refresh-token`. Une seule session Google par machine.
- Erreurs Google côté Rust : `#[derive(Serialize)] #[serde(rename_all = "camelCase")] struct GoogleError { code: GoogleErrorCode, message: String }`, où `code` vaut l'un de `cancelled`, `denied`, `timeout`, `notConfigured`, `keyring`, `network`, `reconnect` ou `other`. `message` est en français.
- Firestore : seul `users/{uid}/**` est lisible et modifiable, et uniquement par `uid`. Les règles sont dans `firestore.rules`, à la racine.
- **Hors périmètre** :
  - la connexion GitHub (device flow) est déplacée à l'étape 6 (Projets), où elle sert ;
  - la clé API de recherche, les favoris et le CSS par site vont à l'étape 7 (Navigateur) ;
  - le choix des agendas affichés va à l'étape 5 (Agenda).
- Branche : `feature/comptes`, créée depuis `develop`. Commits au format `type: Message en français`, **sans attribution Claude**.

## Points de vigilance pour la revue

1. **Onglet du navigateur fermé ou connexion abandonnée** : le groupe Comptes affiche « En attente du navigateur… » avec un bouton Annuler. Au bout de 5 minutes, l'attente s'arrête avec le code `timeout`. Relancer une connexion annule la précédente. Testé en Task 2 (`wait_for_code`).
2. **Refus sur l'écran de consentement** (`?error=access_denied`) : le code est `denied`, le message est « Connexion Google refusée », et l'overlay réapparaît. Testé en Tasks 1 et 3.
3. **Trousseau indisponible** (aucun Secret Service) : la connexion Google échoue avec le code `keyring` et le message « Trousseau système indisponible ». On ne reste pas connecté à moitié. Testé en Task 3 (message) ; à vérifier à la main en coupant `gnome-keyring`.
4. **Démarrage hors ligne** : l'utilisateur reste connecté (cache Auth) et l'accent synchronisé s'applique depuis le cache Firestore, sans bandeau d'erreur. Testé en Task 5 (document absent ou illisible → valeurs par défaut) ; à vérifier à la main.
5. **Accès Google révoqué** (depuis le compte Google) : `google_access_token` renvoie `reconnect` et supprime l'entrée du trousseau. Le groupe Comptes affiche alors « Reconnecter Google ». Testé en Task 1 (`invalid_grant`) et en Task 4.

---

### Task 1 : OAuth Google, logique pure (Rust)

**Fichiers :**
- Créer : `src-tauri/src/google/mod.rs` (déclare `oauth`), `src-tauri/src/google/oauth.rs`
- Modifier : `src-tauri/Cargo.toml` (`sha2`, `base64`, `rand`, `url`, `serde_json` déjà présent), `src-tauri/src/lib.rs` (`mod google;`)

**Interfaces :**
- Produit (dans `oauth.rs`) :
  ```rust
  pub const SCOPES: &str = "openid email profile https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/tasks";
  pub enum GoogleErrorCode { Cancelled, Denied, Timeout, NotConfigured, Keyring, Network, Reconnect, Other }  // Serialize camelCase
  pub struct GoogleError { pub code: GoogleErrorCode, pub message: String }   // + GoogleError::new(code, msg)
  pub fn random_token() -> String;                         // 32 octets aléatoires, base64url sans padding (verifier, state)
  pub fn pkce_challenge(verifier: &str) -> String;         // base64url(sha256(verifier)) sans padding
  pub fn auth_url(client_id: &str, redirect_uri: &str, challenge: &str, state: &str) -> String;
  pub enum Callback { Code(String), Ignore }                // Ignore : autre chemin que « / » (favicon…)
  pub fn parse_callback(request_line: &str, expected_state: &str) -> Result<Callback, GoogleError>;
  pub struct TokenResponse { pub access_token: String, pub expires_in: u64, pub id_token: Option<String>, pub refresh_token: Option<String> }
  pub fn parse_token_response(status: u16, body: &str) -> Result<TokenResponse, GoogleError>;
  ```

- [ ] **Étape 1 : écrire les tests qui échouent** (`#[cfg(test)]` dans `oauth.rs`)

```rust
#[test] fn pkce_vecteur() { assert_eq!(pkce_challenge("dBjjuSRMhMfTDsWEfHgaPsCD9iV5NVGsZu3kjpPjeHg"), "pcnNT5FYbJV2e4J6PjAzpzEILQkLyo-EXnRAuOoVEMQ"); }
#[test] fn jeton_aleatoire() { let a = random_token(); assert_eq!(a.len(), 43); assert_ne!(a, random_token()); assert!(!a.contains(['+', '/', '='])); }
#[test] fn url_complete() {
    let u = url::Url::parse(&auth_url("cid", "http://127.0.0.1:5000/", "chal", "st")).unwrap();
    let q: std::collections::HashMap<_, _> = u.query_pairs().into_owned().collect();
    assert_eq!(u.as_str().split('?').next(), Some("https://accounts.google.com/o/oauth2/v2/auth"));
    assert_eq!(q["client_id"], "cid"); assert_eq!(q["redirect_uri"], "http://127.0.0.1:5000/");
    assert_eq!(q["response_type"], "code"); assert_eq!(q["scope"], SCOPES);
    assert_eq!(q["code_challenge"], "chal"); assert_eq!(q["code_challenge_method"], "S256");
    assert_eq!(q["state"], "st"); assert_eq!(q["access_type"], "offline"); assert_eq!(q["prompt"], "consent");
}
#[test] fn callback_code() { assert!(matches!(parse_callback("GET /?state=st&code=4%2F0Ab&scope=x HTTP/1.1", "st"), Ok(Callback::Code(c)) if c == "4/0Ab")); }
#[test] fn callback_favicon_ignore() { assert!(matches!(parse_callback("GET /favicon.ico HTTP/1.1", "st"), Ok(Callback::Ignore))); }
#[test] fn callback_refus() { assert_eq!(parse_callback("GET /?error=access_denied&state=st HTTP/1.1", "st").unwrap_err().code, GoogleErrorCode::Denied); }
#[test] fn callback_mauvais_state() { assert_eq!(parse_callback("GET /?state=autre&code=c HTTP/1.1", "st").unwrap_err().code, GoogleErrorCode::Other); }
#[test] fn callback_sans_code() { assert_eq!(parse_callback("GET /?state=st HTTP/1.1", "st").unwrap_err().code, GoogleErrorCode::Other); }
#[test] fn jetons_ok() {
    let t = parse_token_response(200, r#"{"access_token":"a","expires_in":3599,"id_token":"i","refresh_token":"r"}"#).unwrap();
    assert_eq!((t.access_token.as_str(), t.expires_in, t.id_token.as_deref(), t.refresh_token.as_deref()), ("a", 3599, Some("i"), Some("r")));
}
#[test] fn jetons_invalid_grant() { assert_eq!(parse_token_response(400, r#"{"error":"invalid_grant"}"#).unwrap_err().code, GoogleErrorCode::Reconnect); }
#[test] fn jetons_autre_erreur() { assert_eq!(parse_token_response(401, r#"{"error":"invalid_client"}"#).unwrap_err().code, GoogleErrorCode::Other); }
#[test] fn jetons_corps_illisible() { assert_eq!(parse_token_response(200, "<html>").unwrap_err().code, GoogleErrorCode::Other); }
```

`GoogleErrorCode` dérive `PartialEq` et `Debug`.

- [ ] **Étape 2 : vérifier l'échec** : `cargo test --manifest-path src-tauri/Cargo.toml google` → ÉCHEC
- [ ] **Étape 3 : implémenter.** Utiliser `url::form_urlencoded` pour construire la requête et pour lire celle de la ligne `GET`. Messages :
  - `Denied` : « Connexion Google refusée » ;
  - state différent : « Réponse de Google inattendue, réessayez » ;
  - `Reconnect` : « Accès Google expiré ou révoqué, reconnectez Google ».
- [ ] **Étape 4 : vérifier le succès** : `cargo test --manifest-path src-tauri/Cargo.toml` → OK
- [ ] **Étape 5 : commit** : `feat: OAuth Google (PKCE, URL, réponses)`

---

### Task 2 : Connexion Google, trousseau et commandes (Rust)

**Fichiers :**
- Créer : `src-tauri/src/google/flow.rs` (boucle locale), `src-tauri/src/google/secrets.rs` (trousseau), `src-tauri/src/google/commands.rs`, `.env.example`
- Modifier : `src-tauri/build.rs`, `src-tauri/Cargo.toml` (`keyring`, `ureq`, `tauri-plugin-opener`, build-dep `dotenvy`), `src-tauri/src/lib.rs` (plugin opener, `manage(GoogleState::default())`, commandes), `src-tauri/capabilities/default.json` si le plugin l'exige

**Interfaces :**
- Consomme : tout `oauth.rs` (Task 1), `overlay::show`
- Produit :
  ```rust
  // flow.rs
  pub fn wait_for_code(listener: &TcpListener, state: &str, cancel: &AtomicBool, deadline: Instant) -> Result<String, GoogleError>;
  // secrets.rs : service "dev.flowz5.quartz", entrée "google-refresh-token" ; toute erreur keyring → code Keyring, « Trousseau système indisponible : {e} »
  pub fn store_refresh_token(t: &str) -> Result<(), GoogleError>;
  pub fn load_refresh_token() -> Result<Option<String>, GoogleError>;   // entrée absente → Ok(None)
  pub fn delete_refresh_token() -> Result<(), GoogleError>;            // entrée absente → Ok(())
  // commands.rs
  #[derive(Default)] pub struct GoogleState { cancel: Mutex<Option<Arc<AtomicBool>>>, access: Mutex<Option<(String, Instant)>> }
  #[derive(Serialize)] #[serde(rename_all = "camelCase")] pub struct GoogleCredential { pub id_token: String, pub access_token: String }
  #[tauri::command] pub async fn google_sign_in(app: AppHandle, state: State<'_, GoogleState>) -> Result<GoogleCredential, GoogleError>;
  #[tauri::command] pub fn google_cancel(state: State<GoogleState>);
  #[tauri::command] pub async fn google_access_token(state: State<'_, GoogleState>) -> Result<String, GoogleError>;
  #[tauri::command] pub fn google_status() -> Result<bool, GoogleError>;              // entrée présente dans le trousseau
  #[tauri::command] pub async fn google_sign_out(state: State<'_, GoogleState>) -> Result<(), GoogleError>;
  ```

- [ ] **Étape 1 : écrire les tests qui échouent** (`flow.rs`, avec un vrai `TcpListener` sur `127.0.0.1:0` et un client dans un thread)

```rust
#[test] fn recoit_le_code_apres_un_favicon() { /* client : GET /favicon.ico, puis GET /?state=st&code=c → Ok("c") ; chaque réponse est une page HTML 200 */ }
#[test] fn annulation() { /* un thread met cancel à true après 100 ms, sans client → Err(code Cancelled) en moins d'une seconde */ }
#[test] fn delai_depasse() { /* deadline = maintenant + 200 ms, sans client → Err(code Timeout) */ }
#[test] fn refus_renvoie_denied_et_une_page() { /* GET /?error=access_denied&state=st → Err(Denied) ; le client lit une réponse « HTTP/1.1 200 » */ }
```

- [ ] **Étape 2 : vérifier l'échec** : `cargo test --manifest-path src-tauri/Cargo.toml flow` → ÉCHEC
- [ ] **Étape 3 : implémenter.**
  - **`wait_for_code`** : listener non bloquant, avec une boucle qui vérifie `cancel` et `deadline` toutes les 100 ms. Chaque connexion est lue jusqu'à la première ligne.
    - `Ignore` : on répond, puis on continue d'attendre.
    - Code ou erreur : on répond avec une page HTML sobre aux couleurs de Quartz, puis on renvoie le résultat. Texte de la page : « Connexion réussie. Vous pouvez fermer cet onglet et revenir à Quartz. », ou le message d'erreur.
  - **`google_sign_in`** :
    1. Annuler le flux en cours et en créer un nouveau.
    2. `NotConfigured` si `option_env!("QUARTZ_GOOGLE_CLIENT_ID")` ou `option_env!("QUARTZ_GOOGLE_CLIENT_SECRET")` manque. Message : « Connexion Google non configurée (voir docs/comptes.md) ».
    3. Lancer `bind` sur `127.0.0.1:0`, puis ouvrir `auth_url` avec `app.opener().open_url`.
    4. Faire tourner `wait_for_code` dans `tauri::async_runtime::spawn_blocking`.
    5. Une fois le code reçu, ou en cas d'erreur autre que `Cancelled`, appeler `overlay::show`.
    6. Échanger le code (POST `https://oauth2.googleapis.com/token`, `grant_type=authorization_code`, avec `code_verifier` et `redirect_uri`). `id_token` et `refresh_token` sont tous deux exigés, sinon on renvoie `Other`.
    7. Lancer `store_refresh_token` **avant** de renvoyer le résultat. Mettre en cache le jeton d'accès, avec expiration à `now + expires_in`.
  - **HTTP** : `ureq` avec `http_status_as_error(false)` pour lire le corps des 400. Une erreur de transport donne le code `Network` et le message « Google injoignable, vérifiez la connexion ».
  - **`google_access_token`** : utilise le cache s'il expire dans plus de 60 s. Sinon, il rafraîchit (`grant_type=refresh_token`). Sur `Reconnect`, il appelle `delete_refresh_token` et vide le cache. Sans entrée dans le trousseau, il renvoie `Reconnect`.
  - **`google_sign_out`** : révoque le jeton sans attendre de succès (POST `https://oauth2.googleapis.com/revoke`), puis supprime l'entrée du trousseau et vide le cache.
  - **`build.rs`** : avant `tauri_build::build()`, lit `../.env.local` s'il existe, avec `dotenvy::from_path_iter`. Il émet `cargo:rustc-env=K=V` pour les seules clés commençant par `QUARTZ_`, et `cargo:rerun-if-changed=../.env.local`.
  - **`.env.example`** : les six clés des Contraintes globales, avec des valeurs vides.
- [ ] **Étape 4 : vérifier le succès** : `cargo test --manifest-path src-tauri/Cargo.toml && cargo clippy --manifest-path src-tauri/Cargo.toml -- -D warnings` → OK
- [ ] **Étape 5 : vérifier à la main** (nécessite la configuration de `docs/comptes.md`, déjà faite avec l'utilisateur). Dans la console du build de debug :
  1. `await window.__TAURI_INTERNALS__.invoke("google_sign_in")` → le navigateur s'ouvre ; après le consentement, l'overlay revient et la promesse renvoie `{ idToken, accessToken }`.
  2. `secret-tool search service dev.flowz5.quartz` montre l'entrée.
  3. `invoke("google_access_token")` renvoie un jeton.
- [ ] **Étape 6 : commit** : `feat: Connexion Google en boucle locale et trousseau`

---

### Task 3 : Firebase et état du compte (front)

**Fichiers :**
- Créer : `src/account/config.ts`, `src/account/firebase.ts`, `src/account/auth-api.ts`, `src/account/errors.ts`, `src/account/auth-store.ts`
- Test : `src/account/config.test.ts`, `src/account/errors.test.ts`, `src/account/auth-store.test.ts`
- Modifier : `package.json` (`firebase`), `src-tauri/tauri.conf.json` (CSP : ajouter `https://*.googleapis.com` à `connect-src`), `src/main.tsx` (appel de `initAuth()`)

**Interfaces :**
- Consomme : commandes `google_*` (Task 2)
- Produit :
  ```ts
  // config.ts
  export function firebaseConfigFromEnv(env: Record<string, string | undefined>): FirebaseOptions | null; // null si une des 4 clés VITE_FIREBASE_* manque ou est vide
  // firebase.ts : initialisation paresseuse, null si non configuré
  export function getFirebase(): { auth: Auth; db: Firestore } | null;
  //   initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] })
  //   initializeFirestore(app, { localCache: persistentLocalCache() })
  // auth-api.ts (seul module qui touche firebase/auth et invoke google_*)
  export type Provider = "password" | "google.com";
  export interface AccountUser { uid: string; email: string | null; displayName: string | null; providers: Provider[] }
  export function onUserChanged(cb: (u: AccountUser | null) => void): () => void;
  export function signInWithEmail(email: string, password: string): Promise<void>;
  export function createAccount(email: string, password: string): Promise<void>;
  export function sendPasswordReset(email: string): Promise<void>;
  export function signInWithGoogle(): Promise<void>;   // google_sign_in → GoogleAuthProvider.credential(idToken, accessToken) → signInWithCredential
  export function linkGoogle(): Promise<void>;         // idem → linkWithCredential(auth.currentUser, …)
  export function cancelGoogle(): Promise<void>;
  export function googleStatus(): Promise<boolean>;
  export function signOut(): Promise<void>;            // google_sign_out (best effort) puis signOut Firebase
  // errors.ts
  export function authErrorMessage(e: unknown): string | null;   // null = rien à afficher (annulation)
  // auth-store.ts (zustand)
  export interface AuthState {
    status: "unconfigured" | "loading" | "ready"; user: AccountUser | null; googleConnected: boolean;
    pending: "email" | "google" | null; error: string | null;
    run(kind: "email" | "google", action: () => Promise<void>): Promise<void>; // pending, puis error = authErrorMessage(e), puis googleConnected relu
  }
  export const useAuth: UseBoundStore<StoreApi<AuthState>>;
  export function initAuth(): void;   // getFirebase() null → "unconfigured" ; sinon onUserChanged → user, googleStatus, status "ready"
  ```
  Si `signInWithGoogle` ou `linkGoogle` échoue **après** que Rust a rendu les jetons, `auth-api` appelle `google_sign_out` avant de relancer l'erreur, pour ne pas laisser de jeton orphelin dans le trousseau.

- [ ] **Étape 1 : écrire les tests qui échouent**

```ts
// config.test.ts
test("config complète", ...);          // 4 clés → { apiKey, authDomain, projectId, appId }
test("clé manquante ou vide → null", ...);

// errors.test.ts : table des messages
test.each([
  [{ code: "auth/invalid-credential" }, "Email ou mot de passe incorrect"],
  [{ code: "auth/email-already-in-use" }, "Un compte existe déjà avec cet email"],
  [{ code: "auth/weak-password" }, "Mot de passe trop court (6 caractères minimum)"],
  [{ code: "auth/invalid-email" }, "Adresse email invalide"],
  [{ code: "auth/network-request-failed" }, "Pas de connexion internet"],
  [{ code: "auth/credential-already-in-use" }, "Ce compte Google est déjà lié à un autre compte Quartz"],
  [{ code: "auth/too-many-requests" }, "Trop de tentatives, réessayez plus tard"],
  [{ code: "denied", message: "Connexion Google refusée" }, "Connexion Google refusée"],   // erreur Rust : on reprend message
  [{ code: "keyring", message: "Trousseau système indisponible : x" }, "Trousseau système indisponible : x"],
  [{ code: "cancelled", message: "…" }, null],
  ["chaîne brute", "chaîne brute"],
])("%o → %s", (e, msg) => expect(authErrorMessage(e)).toBe(msg));
test("code inconnu → message générique « Erreur inattendue : {code} »", ...);

// auth-store.test.ts (vi.mock("./auth-api"), vi.mock("./firebase"))
test("sans configuration : status unconfigured", ...);
test("utilisateur reçu : status ready, googleConnected relu", ...);
test("run : pending pendant l'action, puis null", ...);
test("run : erreur Rust denied → error affichable", ...);
test("run : annulation → error null", ...);
```

- [ ] **Étape 2 : vérifier l'échec** : `npm run test` → ÉCHEC
- [ ] **Étape 3 : implémenter.** `providers` est tiré de `user.providerData[].providerId`, en gardant seulement les deux valeurs connues.
- [ ] **Étape 4 : vérifier le succès** : `npm run test && npm run lint && npx tsc --noEmit` → OK
- [ ] **Étape 5 : commit** : `feat: Firebase Auth et état du compte`

---

### Task 4 : Groupe Comptes dans les Paramètres

**Fichiers :**
- Créer : `src/settings/ui.tsx` (y déplacer `Switch`, `Row` et `Group` depuis `SettingsView.tsx`), `src/account/AccountGroup.tsx`
- Modifier : `src/settings/SettingsView.tsx` (ajout de `<AccountGroup />` après Chemins)
- Test : `src/account/AccountGroup.test.tsx`

**Interfaces :**
- Consomme : `useAuth` et les fonctions de `auth-api` (Task 3), `BUTTON` (`ShortcutField.tsx`)
- Produit : `export function AccountGroup(): JSX.Element`. Affichage selon l'état :
  - **`unconfigured`** : une ligne « Comptes non configurés sur cette installation (voir docs/comptes.md) ».
  - **Déconnecté** :
    - champs Email et Mot de passe ;
    - boutons « Se connecter » et « Créer un compte » ;
    - lien « Mot de passe oublié » (désactivé sans email) ;
    - séparateur, puis bouton « Continuer avec Google » (icône `LogIn`).
  - **`pending === "google"`** : « En attente du navigateur… » et un bouton « Annuler » (`cancelGoogle`).
  - **Connecté** :
    - nom ou email ;
    - ligne « Google » avec l'une des valeurs suivantes :
      - « Connecté », si `google.com` fait partie des fournisseurs et que `googleConnected` est vrai ;
      - un bouton « Reconnecter Google », si `google.com` est un fournisseur mais que `googleConnected` est faux ;
      - un bouton « Lier un compte Google », si `google.com` n'est pas un fournisseur ;
    - bouton « Se déconnecter ».
  - **`error`** : affiché sous le groupe (`role="alert"`). Après un `sendPasswordReset` réussi : « Email de réinitialisation envoyé ».
  - Le formulaire se soumet avec `Entrée`. `Échap` dans un champ ne doit pas masquer l'overlay, comme pour le champ raccourci.

- [ ] **Étape 1 : écrire les tests qui échouent** (`vi.mock("./auth-api")`, état posé avec `useAuth.setState`)

```tsx
test("déconnecté : connexion email appelle signInWithEmail(email, mdp)", ...);
test("Entrée dans le mot de passe soumet le formulaire", ...);
test("Continuer avec Google → signInWithGoogle, puis attente avec Annuler → cancelGoogle", ...);
test("compte email sans Google : bouton Lier un compte Google → linkGoogle", ...);
test("Google fournisseur mais trousseau vide : bouton Reconnecter Google → signInWithGoogle", ...);
test("connecté avec Google : « Connecté » et Se déconnecter → signOut", ...);
test("erreur affichée en role=alert", ...);
test("non configuré : message et aucun champ", ...);
```

- [ ] **Étape 2 : vérifier l'échec** → ÉCHEC
- [ ] **Étape 3 : implémenter**, dans le style des groupes existants. Les champs ont un fond `q-bg` et une bordure `q-border`, avec un focus à l'accent.
- [ ] **Étape 4 : vérifier le succès** : `npm run test && npm run lint && npx tsc --noEmit` → OK
- [ ] **Étape 5 : vérifier à la main**, dans le build de debug :
  1. Créer un compte email, puis redémarrer Quartz → toujours connecté.
  2. Lier Google → « Connecté ».
  3. Se déconnecter, puis « Continuer avec Google » → retour au même compte.
  4. Refuser sur l'écran Google → « Connexion Google refusée ».
  5. Fermer l'onglet, puis cliquer sur Annuler → retour au formulaire, sans message.
- [ ] **Étape 6 : commit** : `feat: Groupe Comptes (email, Google, liaison, déconnexion)`

---

### Task 5 : Réglages « compte » synchronisés et groupe Apparence

**Fichiers :**
- Créer : `src/account/account-settings.ts`, `src/account/AppearanceGroup.tsx`, `firestore.rules`
- Modifier : `src/account/auth-store.ts` (abonnement aux réglages à la connexion, désabonnement à la déconnexion), `src/settings/SettingsView.tsx` (ajout de `<AppearanceGroup />` après Comptes)
- Test : `src/account/account-settings.test.ts`, `src/account/AppearanceGroup.test.tsx`

**Interfaces :**
- Consomme : `getFirebase`, `useAuth` (Task 3), `Group` et `Row` (`src/settings/ui.tsx`)
- Produit :
  ```ts
  export const ACCENTS = {
    quartz: { label: "Quartz bleu", hex: "#8AB8E0" }, citrine: { label: "Citrine", hex: "#E8B75A" },
    amethyste: { label: "Améthyste", hex: "#A98BE0" }, rose: { label: "Quartz rose", hex: "#E8A3B8" },
    prasiolite: { label: "Prasiolite", hex: "#8FCBA6" }, rutile: { label: "Quartz rutile", hex: "#D9925E" },
  } as const;
  export type AccentId = keyof typeof ACCENTS;
  export interface AccountSettings { accent: AccentId }
  export const DEFAULT_ACCOUNT_SETTINGS: AccountSettings;            // { accent: "quartz" }
  export function parseAccountSettings(data: unknown): AccountSettings;  // champ absent ou inconnu → défaut, champ par champ
  export function applyAccent(id: AccentId): void;                   // document.documentElement.style.setProperty("--q-accent", hex)
  export function subscribeAccountSettings(uid: string, cb: (s: AccountSettings) => void): () => void; // onSnapshot sur users/{uid}/settings/account
  export function updateAccountSettings(uid: string, patch: Partial<AccountSettings>): Promise<void>;  // setDoc(..., { merge: true })
  ```
  `useAuth` gagne `settings: AccountSettings` (défaut tant que personne n'est connecté). À chaque changement, `applyAccent(settings.accent)` est appelé. À la déconnexion, on revient aux valeurs par défaut.
  `AppearanceGroup` contient une ligne « Couleur d'accent » avec 6 pastilles (`role="radio"`, `aria-label` = libellé). Il n'apparaît que si l'utilisateur est connecté. Sinon, il affiche une ligne « Connectez-vous pour synchroniser l'apparence ».

- [ ] **Étape 1 : écrire les tests qui échouent**

```ts
test("document absent → défaut", () => expect(parseAccountSettings(undefined)).toEqual(DEFAULT_ACCOUNT_SETTINGS));
test("accent inconnu → défaut", () => expect(parseAccountSettings({ accent: "vert" }).accent).toBe("quartz"));
test("accent valide conservé, champ inconnu ignoré", () => expect(parseAccountSettings({ accent: "citrine", foo: 1 })).toEqual({ accent: "citrine" }));
test("applyAccent pose --q-accent", ...);
// AppearanceGroup.test.tsx (vi.mock("./account-settings", partiel : updateAccountSettings simulé))
test("clic sur Améthyste → updateAccountSettings(uid, { accent: 'amethyste' })", ...);
test("déconnecté : invitation à se connecter, aucune pastille", ...);
```

- [ ] **Étape 2 : vérifier l'échec** → ÉCHEC
- [ ] **Étape 3 : implémenter.** Le snapshot est la seule source d'affichage : écriture optimiste via le cache local de Firestore, sans état en double. Une erreur de `onSnapshot` (règles, réseau) est écrite dans le log et laisse les derniers réglages connus. `firestore.rules` :
  ```
  rules_version = '2';
  service cloud.firestore {
    match /databases/{database}/documents {
      match /users/{uid}/{document=**} {
        allow read, write: if request.auth != null && request.auth.uid == uid;
      }
    }
  }
  ```
- [ ] **Étape 4 : vérifier le succès** : `npm run test && npm run lint && npx tsc --noEmit` → OK
- [ ] **Étape 5 : vérifier à la main** :
  1. Choisir Citrine → l'accent change tout de suite, et le document apparaît dans la console Firestore.
  2. Redémarrer Quartz sans réseau (`nmcli networking off`) → toujours connecté, accent Citrine, aucune erreur.
  3. Réactiver le réseau.
- [ ] **Étape 6 : commit** : `feat: Réglages compte synchronisés (couleur d'accent)`

---

### Task 6 : Documentation

**Fichiers :**
- Créer : `docs/comptes.md`
- Modifier : `docs/plan.md` (§8 : lien vers ce plan ; GitHub déplacé à l'étape 6 ; clé de recherche, favoris et CSS à l'étape 7 ; agendas affichés à l'étape 5), `README.md` (section « Configuration des comptes » renvoyant à `docs/comptes.md`)

- [ ] **Étape 1 : écrire `docs/comptes.md`** :
  1. **Google Cloud, projet `quartz-9fbf7`** :
     - écran de consentement OAuth : scopes de la contrainte globale, statut « En production », non vérifié ;
     - identifiant OAuth de type « Application de bureau ».
  2. **Firebase** :
     - Authentication : fournisseurs Email/Mot de passe et Google, avec l'ID client de bureau ajouté dans « Ajouter des ID client d'autres projets à la liste d'autorisation » ;
     - application Web enregistrée, d'où viennent les valeurs `VITE_FIREBASE_*` ;
     - règles Firestore : coller `firestore.rules`.
  3. **`.env.local`** : copier `.env.example` et le remplir. Un changement de `QUARTZ_*` demande de recompiler.
  4. **Dépannage** :
     - avertissement « Google n'a pas validé cette application » : cliquer sur « Paramètres avancés », puis « Accéder à Quartz » ;
     - trousseau indisponible : lancer `gnome-keyring` ou KWallet ;
     - accès révoqué : « Reconnecter Google ».
- [ ] **Étape 2 : mettre à jour `docs/plan.md` §8 et `README.md`**
- [ ] **Étape 3 : vérifier** : `npm run test && npm run lint && npx tsc --noEmit && cargo test --manifest-path src-tauri/Cargo.toml && cargo clippy --manifest-path src-tauri/Cargo.toml -- -D warnings` → OK
- [ ] **Étape 4 : commit** : `docs: Configuration des comptes`

---

**Checklist manuelle de fin d'étape** (build de debug) :
- vérifications manuelles des Tasks 2, 4 et 5 ;
- `gnome-keyring` arrêté → « Continuer avec Google » affiche « Trousseau système indisponible… », et on reste déconnecté ;
- accès révoqué depuis https://myaccount.google.com/permissions → `invoke("google_access_token")` renvoie `reconnect`, et le groupe Comptes affiche « Reconnecter Google » ;
- aucune erreur CSP dans la console.

**Fin de l'étape 2b :** `npm run test`, `npm run lint`, `cargo test` et `cargo clippy` passent ; la checklist manuelle est OK ; PR `feature/comptes` → `develop` (merge après ta validation).

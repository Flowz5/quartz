import { invoke } from "@tauri-apps/api/core";
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  linkWithCredential,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithCredential,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  type Auth,
  type OAuthCredential,
  type User,
} from "firebase/auth";
import { getFirebase } from "./firebase";

export type Provider = "password" | "google.com";

export interface AccountUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  providers: Provider[];
}

interface GoogleCredential {
  idToken: string;
  accessToken: string;
}

function auth(): Auth {
  const fb = getFirebase();
  if (!fb) throw new Error("Comptes non configurés sur cette installation");
  return fb.auth;
}

function toAccountUser(u: User): AccountUser {
  const providers = u.providerData
    .map((p) => p.providerId)
    .filter((id): id is Provider => id === "password" || id === "google.com");
  return { uid: u.uid, email: u.email, displayName: u.displayName, providers };
}

export function onUserChanged(cb: (u: AccountUser | null) => void): () => void {
  return onAuthStateChanged(auth(), (u) => cb(u ? toAccountUser(u) : null));
}

export async function signInWithEmail(email: string, password: string): Promise<void> {
  await signInWithEmailAndPassword(auth(), email, password);
}

export async function createAccount(email: string, password: string): Promise<void> {
  await createUserWithEmailAndPassword(auth(), email, password);
}

export function sendPasswordReset(email: string): Promise<void> {
  return sendPasswordResetEmail(auth(), email);
}

/** Connexion Google côté Rust (navigateur système), puis passage du jeton à Firebase.
 *  Si Firebase refuse, le jeton déjà rangé dans le trousseau est retiré. */
async function withGoogle(use: (cred: OAuthCredential) => Promise<unknown>): Promise<void> {
  const { idToken, accessToken } = await invoke<GoogleCredential>("google_sign_in");
  try {
    await use(GoogleAuthProvider.credential(idToken, accessToken));
  } catch (e) {
    await invoke("google_sign_out").catch(() => {});
    throw e;
  }
}

export function signInWithGoogle(): Promise<void> {
  return withGoogle((cred) => signInWithCredential(auth(), cred));
}

export function linkGoogle(): Promise<void> {
  return withGoogle((cred) => {
    const user = auth().currentUser;
    if (!user) throw new Error("Aucun compte connecté");
    return linkWithCredential(user, cred);
  });
}

export function cancelGoogle(): Promise<void> {
  return invoke("google_cancel");
}

export function googleStatus(): Promise<boolean> {
  return invoke<boolean>("google_status");
}

export async function signOut(): Promise<void> {
  await invoke("google_sign_out").catch(() => {});
  await firebaseSignOut(auth());
}

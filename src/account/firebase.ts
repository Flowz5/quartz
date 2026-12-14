import { initializeApp } from "firebase/app";
import { browserLocalPersistence, indexedDBLocalPersistence, initializeAuth, type Auth } from "firebase/auth";
import { initializeFirestore, persistentLocalCache, type Firestore } from "firebase/firestore";
import { firebaseConfigFromEnv } from "./config";

let instance: { auth: Auth; db: Firestore } | null | undefined;

/** Initialisation paresseuse ; `null` si Firebase n'est pas configuré sur cette installation. */
export function getFirebase(): { auth: Auth; db: Firestore } | null {
  if (instance !== undefined) return instance;
  const config = firebaseConfigFromEnv(import.meta.env);
  if (!config) return (instance = null);
  const app = initializeApp(config);
  const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
  auth.languageCode = "fr";
  const db = initializeFirestore(app, { localCache: persistentLocalCache() });
  return (instance = { auth, db });
}

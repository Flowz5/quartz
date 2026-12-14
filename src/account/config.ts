import type { FirebaseOptions } from "firebase/app";

const KEYS = {
  apiKey: "VITE_FIREBASE_API_KEY",
  authDomain: "VITE_FIREBASE_AUTH_DOMAIN",
  projectId: "VITE_FIREBASE_PROJECT_ID",
  appId: "VITE_FIREBASE_APP_ID",
} as const;

/** Configuration Firebase tirée de `.env.local` ; `null` si une clé manque (comptes non configurés). */
export function firebaseConfigFromEnv(env: Record<string, string | undefined>): FirebaseOptions | null {
  const config: Record<string, string> = {};
  for (const [field, key] of Object.entries(KEYS)) {
    const value = env[key];
    if (!value) return null;
    config[field] = value;
  }
  return config as FirebaseOptions;
}

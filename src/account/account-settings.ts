import { doc, onSnapshot, setDoc } from "firebase/firestore";
import { getFirebase } from "./firebase";

export const ACCENTS = {
  quartz: { label: "Quartz bleu", hex: "#8AB8E0" },
  citrine: { label: "Citrine", hex: "#E8B75A" },
  amethyste: { label: "Améthyste", hex: "#A98BE0" },
  rose: { label: "Quartz rose", hex: "#E8A3B8" },
  prasiolite: { label: "Prasiolite", hex: "#8FCBA6" },
  rutile: { label: "Quartz rutile", hex: "#D9925E" },
} as const;

export type AccentId = keyof typeof ACCENTS;

/** Réglages « compte », synchronisés via Firestore (users/{uid}/settings/account). */
export interface AccountSettings {
  accent: AccentId;
  /** Agendas Google masqués (un nouvel agenda est donc affiché par défaut). */
  hiddenCalendars: string[];
  /** Listes Google Tasks masquées. */
  hiddenTaskLists: string[];
}

export const DEFAULT_ACCOUNT_SETTINGS: AccountSettings = { accent: "quartz", hiddenCalendars: [], hiddenTaskLists: [] };

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

const isAccent = (v: unknown): v is AccentId => typeof v === "string" && Object.keys(ACCENTS).includes(v);

/** Lit le document tel qu'il est stocké ; champ absent ou invalide → valeur par défaut, champ par champ. */
export function parseAccountSettings(data: unknown): AccountSettings {
  const d = (typeof data === "object" && data !== null ? data : {}) as Record<string, unknown>;
  return {
    accent: isAccent(d.accent) ? d.accent : DEFAULT_ACCOUNT_SETTINGS.accent,
    hiddenCalendars: strings(d.hiddenCalendars),
    hiddenTaskLists: strings(d.hiddenTaskLists),
  };
}

export function applyAccent(id: AccentId): void {
  document.documentElement.style.setProperty("--q-accent", ACCENTS[id].hex);
}

function settingsDoc(uid: string) {
  const fb = getFirebase();
  if (!fb) throw new Error("Comptes non configurés sur cette installation");
  return doc(fb.db, "users", uid, "settings", "account");
}

/** Suit le document (cache local d'abord, hors ligne compris). Une erreur garde les derniers réglages connus. */
export function subscribeAccountSettings(uid: string, cb: (s: AccountSettings) => void): () => void {
  return onSnapshot(
    settingsDoc(uid),
    (snap) => cb(parseAccountSettings(snap.data())),
    (e) => console.error("Réglages du compte illisibles :", e),
  );
}

export function updateAccountSettings(uid: string, patch: Partial<AccountSettings>): Promise<void> {
  return setDoc(settingsDoc(uid), patch, { merge: true });
}

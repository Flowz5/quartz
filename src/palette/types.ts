import type { LucideIcon } from "lucide-react";
import type { AccountUser } from "../account/auth-api";
import type { Bookmark } from "../browser/bookmarks";
import type { VaultStatus } from "../notes/notes-store";
import type { Project } from "../projects/model";
import type { MachineSettings } from "../settings/api";

export interface PaletteAction {
  /** « Ouvrir », « Copier »… */
  label: string;
  run(): void | Promise<void>;
  /** La saisie est conservée après l'action (copies). */
  keepQuery?: boolean;
  /** Indication brève affichée si keepQuery (« Copié »). */
  feedback?: string;
}

export interface PaletteItem {
  /** Stable : « section:agenda », « settings:comptes », « action:sign-out ». */
  id: string;
  title: string;
  subtitle?: string;
  /** Cachés, cherchés comme le titre. */
  keywords?: string[];
  icon: LucideIcon;
  /** Couleur CSS de la section. */
  color: string;
  primary: PaletteAction;
  secondary?: PaletteAction[];
  /** Jamais enregistré dans l'historique (résultat calculé à la volée). */
  volatile?: boolean;
}

export interface ScoredItem extends PaletteItem {
  score: number;
  /** Positions dans `title` ; [] si la correspondance vient d'un mot-clé. */
  positions: number[];
}

export interface PaletteContext {
  auth: { status: "unconfigured" | "loading" | "ready"; user: AccountUser | null; googleConnected: boolean };
  machine: MachineSettings | null;
  /** État de la vault et chemins des notes (`.md`). */
  notes: { status: VaultStatus; paths: string[] };
  /** Projets de la liste (vide sans compte Quartz). */
  projects: Project[];
  /** Favoris du navigateur (vide sans compte Quartz). */
  bookmarks: Bookmark[];
}

export interface Provider {
  id: string;
  /** Titre du groupe affiché. */
  group: string;
  /** « = » pour le calcul. */
  prefix?: string;
  /** Groupe toujours en tête quand il a des résultats. */
  pinned?: boolean;
  items?(ctx: PaletteContext): PaletteItem[];
  search?(text: string, ctx: PaletteContext, forced: boolean): ScoredItem[] | Promise<ScoredItem[]>;
}

export interface ResultGroup {
  providerId: string;
  title: string;
  items: ScoredItem[];
}

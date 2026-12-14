import { FolderTree, Palette, SlidersHorizontal, UserRound, type LucideIcon } from "lucide-react";
import { getSection } from "../../app/sections";
import { useShell, type SettingsGroupId } from "../../app/shell-store";
import type { Provider } from "../types";

const GROUPS: { id: SettingsGroupId; title: string; icon: LucideIcon; keywords: string[] }[] = [
  { id: "general", title: "Général", icon: SlidersHorizontal, keywords: ["raccourci", "démarrage", "focus"] },
  { id: "chemins", title: "Chemins", icon: FolderTree, keywords: ["vault", "dossier", "projets"] },
  { id: "comptes", title: "Comptes", icon: UserRound, keywords: ["google", "connexion", "email"] },
  { id: "apparence", title: "Apparence", icon: Palette, keywords: ["couleur", "accent", "thème"] },
];

export const settingsProvider: Provider = {
  id: "settings",
  group: "Paramètres",
  items: () =>
    GROUPS.map((g) => ({
      id: `settings:${g.id}`,
      title: g.title,
      subtitle: "Paramètres",
      keywords: g.keywords,
      icon: g.icon,
      color: getSection("settings").color,
      primary: { label: "Ouvrir", run: () => useShell.getState().openSettings(g.id) },
    })),
};

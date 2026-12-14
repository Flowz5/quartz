import { Calendar, FileText, Folder, Globe, Search, SlidersHorizontal, type LucideIcon } from "lucide-react";

export type SectionId = "home" | "notes" | "agenda" | "projects" | "browser" | "settings";

export interface Section {
  id: SectionId;
  label: string;
  color: string;
  icon: LucideIcon;
  placement: "top" | "bottom";
}

export const SECTIONS: readonly Section[] = [
  { id: "home", label: "Accueil", color: "var(--q-accent)", icon: Search, placement: "top" },
  { id: "notes", label: "Notes", color: "#E8B75A", icon: FileText, placement: "top" },
  { id: "agenda", label: "Agenda", color: "#A98BE0", icon: Calendar, placement: "top" },
  { id: "projects", label: "Projets", color: "#E8A3B8", icon: Folder, placement: "top" },
  { id: "browser", label: "Navigateur", color: "#8FCBA6", icon: Globe, placement: "top" },
  { id: "settings", label: "Paramètres", color: "#A39FAD", icon: SlidersHorizontal, placement: "bottom" },
];

export function getSection(id: SectionId): Section {
  const section = SECTIONS.find((s) => s.id === id);
  if (!section) throw new Error(`Section inconnue : ${id}`);
  return section;
}

import { SECTIONS, type SectionId } from "../../app/sections";
import { useShell } from "../../app/shell-store";
import type { Provider } from "../types";

const KEYWORDS: Partial<Record<SectionId, string[]>> = {
  home: ["palette", "recherche"],
  settings: ["réglages", "préférences", "options"],
};

export const sectionsProvider: Provider = {
  id: "sections",
  group: "Sections",
  items: () =>
    SECTIONS.map((s) => ({
      id: `section:${s.id}`,
      title: s.label,
      keywords: KEYWORDS[s.id],
      icon: s.icon,
      color: s.color,
      primary: { label: "Ouvrir", run: () => useShell.getState().setSection(s.id) },
    })),
};

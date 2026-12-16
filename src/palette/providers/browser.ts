import { openUrl } from "@tauri-apps/plugin-opener";
import { Globe, Search } from "lucide-react";
import { useShell } from "../../app/shell-store";
import { useBrowser } from "../../browser/browser-store";
import { searchUrl, toTarget } from "../../browser/model";
import type { Provider, ScoredItem } from "../types";

const PRASIOLITE = "#8FCBA6";

/** Recherche sur le web et adresses, dans la section Navigateur (ou le navigateur système). */
export const browserProvider: Provider = {
  id: "browser",
  group: "Web",
  search(text) {
    const query = text.trim();
    if (!query) return [];
    const base = { color: PRASIOLITE, volatile: true, score: 0, positions: [] };
    const items: ScoredItem[] = [];
    const target = toTarget(query);
    if (target?.kind === "url") {
      items.push({
        ...base,
        id: "web:open",
        title: `Ouvrir ${query}`,
        subtitle: target.url,
        icon: Globe,
        primary: {
          label: "Ouvrir",
          run: async () => {
            useShell.getState().setSection("browser");
            await useBrowser.getState().open(target.url);
          },
        },
        secondary: [{ label: "Ouvrir dans le navigateur", run: () => openUrl(target.url) }],
      });
    }
    items.push({
      ...base,
      id: "web:search",
      title: `Rechercher sur le web : ${query}`,
      icon: Search,
      primary: {
        label: "Rechercher",
        run: async () => {
          useShell.getState().setSection("browser");
          await useBrowser.getState().searchWeb(query);
        },
      },
      secondary: [{ label: "Ouvrir dans le navigateur", run: () => openUrl(searchUrl(query)) }],
    });
    return items;
  },
};

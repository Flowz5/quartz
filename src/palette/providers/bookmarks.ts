import { openUrl } from "@tauri-apps/plugin-opener";
import { Star } from "lucide-react";
import { useShell } from "../../app/shell-store";
import { siteOf } from "../../browser/bookmarks";
import { useBrowser } from "../../browser/browser-store";
import type { PaletteItem, Provider } from "../types";

const PRASIOLITE = "#8FCBA6";

/** Favoris du navigateur : ouverts dans Quartz, le navigateur système, ou copiés. */
export const bookmarksProvider: Provider = {
  id: "bookmarks",
  group: "Favoris",
  items(ctx) {
    return ctx.bookmarks.map(
      (b): PaletteItem => ({
        id: `bookmark:${b.id}`,
        title: b.title,
        subtitle: siteOf(b.url),
        keywords: ["favori", b.url],
        icon: Star,
        color: PRASIOLITE,
        primary: {
          label: "Ouvrir",
          run: async () => {
            useShell.getState().setSection("browser");
            await useBrowser.getState().open(b.url);
          },
        },
        secondary: [
          { label: "Ouvrir dans le navigateur", run: () => openUrl(b.url) },
          {
            label: "Copier l'adresse",
            keepQuery: true,
            feedback: "Copié",
            run: () => navigator.clipboard.writeText(b.url),
          },
        ],
      }),
    );
  },
};

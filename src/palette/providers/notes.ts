import { FileText, Inbox } from "lucide-react";
import { useShell } from "../../app/shell-store";
import { appendInbox } from "../../notes/api";
import { useNotes } from "../../notes/notes-store";
import { usePalette } from "../palette-store";
import type { PaletteItem, Provider, ScoredItem } from "../types";

const CITRINE = "#E8B75A";

const dirOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf("/")));
const titleOf = (path: string) => path.slice(path.lastIndexOf("/") + 1).replace(/\.md$/i, "");

/** Notes de la vault, cherchées par titre (préfixe « n »). */
export const notesProvider: Provider = {
  id: "notes",
  group: "Notes",
  prefix: "n",
  items(ctx) {
    if (ctx.notes.status !== "ready") return [];
    const vault = ctx.machine?.vaultPath?.replace(/[/\\]+$/, "") ?? "";
    return ctx.notes.paths.map((path): PaletteItem => {
      const dir = dirOf(path);
      return {
        id: `note:${path}`,
        title: titleOf(path),
        subtitle: dir || undefined,
        keywords: dir ? dir.split("/") : undefined,
        icon: FileText,
        color: CITRINE,
        primary: {
          label: "Ouvrir",
          run: async () => {
            useShell.getState().setSection("notes");
            await useNotes.getState().open(path);
          },
        },
        secondary: [
          {
            label: "Copier le chemin",
            keepQuery: true,
            feedback: "Copié",
            run: () => navigator.clipboard.writeText(`${vault}/${path}`),
          },
        ],
      };
    });
  },
};

/** Note rapide (préfixe « n+ ») : une ligne ajoutée à Inbox.md. */
export const inboxProvider: Provider = {
  id: "inbox",
  group: "Note rapide",
  prefix: "n+",
  pinned: true,
  search(text, ctx, forced) {
    if (!forced || text === "") return [];
    const base = { icon: Inbox, color: CITRINE, volatile: true, score: 1, positions: [] };
    if (ctx.notes.status !== "ready") {
      return [{ ...base, id: "inbox:missing", title: "Vault introuvable", primary: { label: "Indisponible", run: () => {} } }];
    }
    const item: ScoredItem = {
      ...base,
      id: "inbox:add",
      title: `Ajouter à Inbox : ${text}`,
      primary: {
        label: "Ajouter",
        run: async () => {
          await appendInbox(text);
          usePalette.getState().showFlash("Ajouté à Inbox");
        },
      },
    };
    return [item];
  },
};

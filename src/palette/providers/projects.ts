import { Folder, FolderGit2, FolderPlus } from "lucide-react";
import { useShell } from "../../app/shell-store";
import { useProjects } from "../../projects/projects-store";
import type { PaletteItem, Provider } from "../types";

const ROSE = "#E8A3B8";

/** Projets de la liste, l'ajout et la création d'un projet. */
export const projectsProvider: Provider = {
  id: "projects",
  group: "Projets",
  items(ctx) {
    if (!ctx.auth.user) return [];
    const items = ctx.projects.map(
      (p): PaletteItem => ({
        id: `project:${p.id}`,
        title: p.name,
        subtitle: p.repo ?? undefined,
        keywords: ["projet", ...(p.repo ? [p.repo] : [])],
        icon: Folder,
        color: ROSE,
        primary: {
          label: "Ouvrir",
          run: () => {
            useShell.getState().setSection("projects");
            useProjects.getState().open(p.id);
          },
        },
      }),
    );
    items.push({
      id: "action:project-add",
      title: "Ajouter un projet",
      keywords: ["projet", "github", "dépôt", "cloner"],
      icon: FolderPlus,
      color: ROSE,
      primary: {
        label: "Ouvrir",
        run: () => {
          useShell.getState().setSection("projects");
          void useProjects.getState().openAdd();
        },
      },
    });
    items.push({
      id: "action:project-create",
      title: "Créer un projet",
      keywords: ["projet", "nouveau", "github", "dépôt", "créer"],
      icon: FolderGit2,
      color: ROSE,
      primary: {
        label: "Ouvrir",
        run: () => {
          useShell.getState().setSection("projects");
          useProjects.getState().openCreate();
        },
      },
    });
    return items;
  },
};

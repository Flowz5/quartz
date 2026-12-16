import { calcProvider } from "../calc/provider";
import type { Provider } from "../types";
import { actionsProvider } from "./actions";
import { bookmarksProvider } from "./bookmarks";
import { browserProvider } from "./browser";
import { entryProvider } from "./agenda";
import { inboxProvider, notesProvider } from "./notes";
import { projectsProvider } from "./projects";
import { sectionsProvider } from "./sections";
import { settingsProvider } from "./settings";

/** Registre de la palette : ajouter une fonctionnalité, c'est ajouter un fournisseur ici. */
export const PROVIDERS: Provider[] = [
  calcProvider,
  sectionsProvider,
  settingsProvider,
  actionsProvider,
  // « n+ » avant « n » : les préfixes sont essayés dans l'ordre du registre.
  inboxProvider,
  notesProvider,
  projectsProvider,
  entryProvider,
  bookmarksProvider,
  // En dernier : ne passe jamais devant les résultats locaux.
  browserProvider,
];

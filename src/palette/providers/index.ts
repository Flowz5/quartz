import { calcProvider } from "../calc/provider";
import type { Provider } from "../types";
import { actionsProvider } from "./actions";
import { sectionsProvider } from "./sections";
import { settingsProvider } from "./settings";

/** Registre de la palette : ajouter une fonctionnalité, c'est ajouter un fournisseur ici. */
export const PROVIDERS: Provider[] = [calcProvider, sectionsProvider, settingsProvider, actionsProvider];

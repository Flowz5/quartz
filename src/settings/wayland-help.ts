import type { SessionInfo } from "./api";

export interface WaylandHelp {
  title: string;
  steps: string[];
  snippet: string | null;
}

const HYPRLAND_SNIPPET = `-- Quartz : afficher / masquer
hl.bind("CTRL + SUPER + space", hl.dsp.exec_cmd("quartz --toggle"))

-- Quartz : overlay flottant, centré, fond assombri
hl.window_rule({
    name  = "quartz-overlay",
    match = { class = "^quartz$" },

    float       = true,
    center      = true,
    pin         = true,
    dim_around  = true,
    border_size = 0,
    no_shadow   = true,
})

-- Quartz : démarrage avec la session (à mettre avec les autres lancements)
hl.exec_cmd("quartz --hidden")`;

/** Aide pour associer `quartz --toggle` à un raccourci du compositeur. */
export function waylandHelp(compositor: SessionInfo["compositor"]): WaylandHelp {
  switch (compositor) {
    case "hyprland":
      return {
        title: "Hyprland",
        steps: [
          "Ajoutez ces lignes à ~/.config/hypr/hyprland.lua, puis lancez hyprctl reload.",
          "Hyprland ne lit pas ~/.config/autostart : le démarrage avec la session passe par la dernière ligne.",
        ],
        snippet: HYPRLAND_SNIPPET,
      };
    case "gnome":
      return {
        title: "GNOME",
        steps: [
          "Paramètres → Clavier → Raccourcis clavier → Raccourcis personnalisés → +",
          "Nom : Quartz",
          "Commande : quartz --toggle",
          "Raccourci : Ctrl + Super + Espace",
        ],
        snippet: null,
      };
    case "kde":
      return {
        title: "KDE Plasma",
        steps: [
          "Configuration du système → Clavier → Raccourcis → Ajouter une nouvelle → Commande ou script",
          "Commande : quartz --toggle",
          "Raccourci : Ctrl + Meta + Espace",
        ],
        snippet: null,
      };
    default:
      return {
        title: "Compositeur Wayland",
        steps: ["Associez la commande quartz --toggle à un raccourci de votre compositeur."],
        snippet: null,
      };
  }
}

# Quartz sous Linux / Wayland

## Pourquoi pas de raccourci natif sous Wayland

Sous X11 et Windows, Quartz enregistre lui-même son raccourci global (`Ctrl+Super+Espace` sous Linux, `Ctrl+Alt+Espace` sous Windows). Wayland interdit à une appli d'écouter le clavier quand elle n'a pas le focus : c'est le compositeur qui gère les raccourcis.

Quand Quartz détecte une session Wayland (`XDG_SESSION_TYPE=wayland` ou `WAYLAND_DISPLAY` défini), il n'enregistre donc aucun raccourci et écrit dans son journal :

```
Wayland détecté : associez « quartz --toggle » à un raccourci de votre compositeur
```

Il suffit de lier un raccourci du compositeur à la commande `quartz --toggle`. Si Quartz tourne déjà, la commande bascule la fenêtre existante (instance unique). Sinon, elle le lance et l'affiche.

Options de la ligne de commande :

| Commande | Effet |
| --- | --- |
| `quartz` | Lance Quartz (ou affiche la fenêtre s'il tourne déjà) |
| `quartz --toggle` | Affiche ou masque la fenêtre |
| `quartz --hidden` | Lance Quartz sans afficher la fenêtre (démarrage automatique) |

## Hyprland

Sans règle, Hyprland traite Quartz comme une fenêtre normale et la range dans le tiling. Il faut des règles de fenêtre pour qu'il se superpose comme un overlay. La classe de la fenêtre est `quartz`.

### Configuration Lua (Hyprland 0.57+)

Testé sur Hyprland 0.57.2. À ajouter dans `~/.config/hypr/hyprland.lua` :

```lua
-- Quartz : afficher / masquer
hl.bind("CTRL + SUPER + space", hl.dsp.exec_cmd("quartz --toggle"))

-- Quartz : overlay flottant, centré, sur tous les espaces de travail, fond assombri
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
```

Puis `hyprctl reload`. Pour essayer la règle sans modifier la config (elle saute au prochain reload) :

```sh
hyprctl eval 'hl.window_rule({ name = "quartz-overlay", match = { class = "^quartz$" }, float = true, center = true, pin = true, dim_around = true, border_size = 0, no_shadow = true })'
```

Ce que fait chaque règle :

- `float` : la fenêtre sort du tiling. Quartz fixe lui-même sa taille (70 % × 75 % de l'écran, entre 900×600 et 1400×900), voir la limite multi-écrans ci-dessous.
- `center` : Hyprland la centre sur l'écran courant, en tenant compte des barres (Caelestia, Waybar…).
- `pin` : elle reste visible si l'on change d'espace de travail.
- `dim_around` : le reste de l'écran est assombri.
- `border_size = 0`, `no_shadow` : le panneau arrondi de Quartz dessine déjà sa propre bordure.

**Flou :** la fenêtre est transparente autour du panneau arrondi. Si le flou est activé dans `decoration.blur`, Hyprland floute l'arrière-plan du panneau sans autre réglage.

### Ancienne syntaxe (`hyprland.conf`)

Les versions de Hyprland qui utilisent `hyprland.conf` ont une syntaxe différente, qui a changé selon les versions. L'équivalent est un `bind = CTRL SUPER, SPACE, exec, quartz --toggle` plus des règles `windowrule` pour la classe `quartz` (`float`, `center`, `pin`, `dimaround`, `noborder`, `noshadow`). Vérifiez les noms exacts dans le [wiki de Hyprland](https://wiki.hypr.land/Configuring/Window-Rules/) pour votre version.

### Limite : plusieurs écrans sous Wayland

Wayland ne donne pas aux applis la position du curseur. Quartz ne peut donc pas savoir sur quel écran il va s'ouvrir : il calcule sa taille pour l'écran placé à l'origine (en haut à gauche de la disposition), et c'est Hyprland (`center`) qui l'ouvre sur l'écran actif. Si vos écrans ont des tailles logiques différentes, la taille de l'overlay est celle de l'écran d'origine. Sous X11 et Windows, l'overlay est bien dimensionné et centré sur l'écran du curseur.

## GNOME

Paramètres → Clavier → Raccourcis clavier → Raccourcis personnalisés → `+` :

- Nom : `Quartz`
- Commande : `quartz --toggle`
- Raccourci : `Ctrl+Super+Espace`

## KDE Plasma

Configuration du système → Clavier → Raccourcis → Ajouter une nouvelle → Commande ou script :

- Commande : `quartz --toggle`
- Raccourci : `Ctrl+Meta+Espace`

## Dépannage

**Fenêtre blanche ou vide** (certains pilotes graphiques, notamment NVIDIA) : lancer Quartz avec

```sh
WEBKIT_DISABLE_DMABUF_RENDERER=1 quartz
```

Sous Hyprland, mettre la variable dans la commande du bind : `exec_cmd("env WEBKIT_DISABLE_DMABUF_RENDERER=1 quartz --toggle")`.

**L'icône n'apparaît pas dans la barre système** : il faut une barre compatible StatusNotifierItem (Caelestia, Waybar avec le module `tray`, KDE, GNOME avec l'extension AppIndicator). Clic gauche : affiche Quartz ; clic droit : menu.

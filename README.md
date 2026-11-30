# Squircle Corners

A GNOME Shell extension (GNOME 51) that gives every window squircle (superellipse) corners and a
shadow in the same shape: GTK 3 and 4, libadwaita, Chromium, Electron, Firefox, X11 apps.

- **Works with wobbly windows.** The corner is a shader on the window's own surface, inside any
  effect on the window: Compiz windows effect bends the rounded window instead of cutting it, and
  there is no separate shadow actor left behind.
- **Follows the theme.** Where the theme's corner is rounder than the squircle the window is filled
  out, where it is squarer it is cut; the theme's border and the colours along the window's edges
  are carried round the new corner, so the outline keeps the theme's colour.
- **Shadow in the corner's shape**, in the room the app leaves round its window (GTK, Chromium,
  Electron and Firefox do). X11 apps that draw their own frame and shadow without telling the
  compositor where the window is (e.g. Avalonia apps) are found from the window's alpha.
- Maximized, fullscreen and tiled windows keep square corners (and no extra rendering pass).

## Settings

Corner radius and smoothing (0: circular arc, 1: squircle), an outline in the window's own colour,
the shadow for focused and unfocused windows, and a list of apps to leave alone. Changes apply at
once.

The defaults are Rounded Window Corners Reborn's look with radius 18 and smoothing 1.

## Install

Arch Linux: `gnome-shell-extension-squircle-corners` in the AUR. Elsewhere: copy
`squircle-corners@gaou-piou` to `~/.local/share/gnome-shell/extensions/`, run
`glib-compile-schemas` in its `schemas/` directory, log out and in, and enable it.

Do not use it together with Rounded Window Corners Reborn or another extension that rounds windows.

## License

GPL-3.0-or-later. The corner's shape and the radius / smoothing settings follow Rounded Window
Corners Reborn (GPL-3.0).

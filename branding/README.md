# Meno visual identity exports

The supplied raster references show two distinct marks: Meno Corp uses a folded blue M ribbon, while the Meno product uses a four-part check/diamond. Both are kept separate. `menocorp-reference-mark.png` preserves the exact ribbon shape extracted from the supplied board. `generate.py` embeds that raster artwork in each SVG variant; `render.cjs` exports PNGs. These are faithful raster-backed assets, not an original vector master. Replace the source with Meno Corp’s vector artwork when available.

## Use

| Asset | Use |
|---|---|
| `menocorp-mark-colour.svg` | Meno Corp company mark on clear light or dark surfaces |
| `meno-product-mark-colour.svg` | Meno product mark for Studio and onboarding |
| `meno-product-app-icon-light.svg`, `meno-product-app-icon-dark.svg` | Product app and favicon tiles |
| `menocorp-mark-white.svg` | Reversed mark on dark or blue surfaces |
| `menocorp-mark-navy.svg` | Single-colour mark on light surfaces |
| `menocorp-lockup-dark.svg` | Company signature with descriptor on dark surfaces |
| `menocorp-lockup-light.svg` | Company signature with descriptor on light surfaces |
| `menocorp-header-dark.svg`, `menocorp-header-light.svg` | Compact signatures for navigation and footers |
| `meno-app-icon-light.svg` | Default Meno app icon and favicon |
| `meno-app-icon-dark.svg` | Alternate dark app tile |
| `*.png` | Raster exports; app icons include 32, 64, 128, 256, 512 and 1024 pixels |

Primary colours: Deep Navy `#00091F`, Signal Blue `#005EF7`, Sky Blue `#0D8CFD`, Ice Blue `#C2D9FD`, White `#FFFFFF`. Keep clear space around the mark at least one quarter of its height. Do not stretch, rotate, recolour arbitrarily, or place the pale portion over a light background without a tile. The product name is **Meno** and uses the four-part mark; the company signature reads **Meno Corp** and uses the folded M. Legal text may use **MenoCorp**.

Regenerate with `python3 branding/generate.py && node branding/render.cjs`. The PNG renderer uses Sharp. Desktop and mobile launch icons are generated from `meno-app-icon-light-1024.png` with the Tauri CLI.

# Studio site preview

This folder preserves the source for the published Meno Studio landing page. It keeps the original hero and visual design, adds a soft animated hero atmosphere, a workflow illustration, selectable source footage, an illustrated concept film, more editorial links, and motion that respects reduced-motion settings.

The static site is assembled separately from the Vite product build:

1. Run `npm run build` at the project root.
2. Copy `marketing/studio-preview/index.html`, `landing-more.css`, `landing-more.js`, `effects-sheet.png`, `fonts/`, and `assets/` into the root of a static output directory.
3. Copy `dist/landing/`, `dist/brand/`, `dist/media/`, and `dist/assets/` into that output directory. Keep the preview's `index.html` and `landing-*` assets if names collide.
4. In the copied `landing/**/*.html` files only, change `href="/landing/"` to `href="/"` so the editorial pages return to this preview's home page.
5. Serve the output directory and verify `/`, `/landing/features/`, `/landing/blog/`, and `/studio/`. The `/studio/` preview is deployed from its separate build and is not assembled here.

The three selectable films are **unaltered source footage** from Pexels, not MenoSwap output. The concept film is an illustration. Keep these labels and the source attribution in `THIRD_PARTY_NOTICES.md` when reusing the page. Videos require a user action to play; the page remains understandable while paused.

The floating `meno-signal` SVG is an original geometric motion companion. It is separate from the approved Meno product mark. The mark itself only moves on hover or keyboard focus; its shape is never altered.

# Meno stack and project skills

The package manifests are the source of truth for exact versions. This map explains which tools own each part of the experience.

| Area | Libraries and tools in use | Project location |
|---|---|---|
| Studio and product UI | React, TypeScript, Vite, Tailwind, Radix, Kokonut UI components, Lucide and Hugeicons | `web/src/`, `web/studio/` |
| Public website | Hand-authored home page and generated editorial content | `web/index.html`, `web/landing/`, `scripts/site-pages.mjs` |
| Animation | GSAP with ScrollTrigger for landing sequences; Motion for React state and chart transitions; CSS for brief Studio and static-site interactions | `web/landing/site.js`, `web/landing/motion.js`, `web/src/components/`, `web/src/style.css` |
| Media and live camera | Native HTML video and MediaDevices, Decart SDK for Lucy 2.6, WebRTC; virtual-camera bridge in Tauri/Rust | `web/src/realtime.ts`, `web/src/use-camera-session.ts`, `web/src/virtual-output.ts`, `native/tauri-app/`, `native/win-meno-camera/` |
| Charts | D3 data, scale and shape utilities with Motion transitions | `web/src/components/charts/`, `admin/` |
| Admin and backend | Next.js, React, Zod and Redis; Rust Axum, SQLx, PostgreSQL and Tokio | `admin/`, `backend/` |
| Verification | TypeScript build, Playwright browser flows, Node integration tests, Rust tests | `tests/`, `scripts/`, `backend/` |

## Installed skills

- `stageshow`: guided Studio product demonstrations.
- `meno-motion-system`: Meno-specific motion and media workflow.
- `vercel-react-best-practices`: React performance and bundle review.
- `vercel-composition-patterns`: reusable component interfaces.
- `vercel-react-view-transitions`: React route and state transitions when they improve navigation.
- `web-design-guidelines`: accessibility and interaction review.

Third-party skills are pinned in `skills-lock.json`; the Meno motion skill is maintained in this repository. Restore pinned skills with `npx skills experimental_install --frozen-lockfile`. Review a skill before applying it to a new surface.

## Motion assets

- Logo motion: small transform and shadow on the approved product mark. The image shape is not redrawn.
- Vector companion: `meno-signal`, an original geometric SVG in the landing illustration and `web/src/Brand.tsx` for Studio onboarding. CSS pauses it for reduced motion.

The implementation follows [Motion's SVG guidance](https://motion.dev/docs/react-svg-animation) and [GSAP's ScrollTrigger guidance](https://gsap.com/docs/v3/Plugins/ScrollTrigger/) while reusing the installed motion stack. React Bits Aurora was evaluated for the hero, but its WebGL dependency and MIT + Commons Clause distribution terms were a poor fit for the public source archive. The shipped assets are original and do not require that package.

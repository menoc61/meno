# MenoSwap 1.0 First Look

A standalone early-interest app by MenoCorp. Visitors can explore short source-footage clips and submit a launch-list email with optional feedback. There are no camera permissions, analytics or automated email sends. The public page does not present source footage as MenoSwap model output.

The page reuses short, unaltered Pexels source-footage clips from the main Meno project. They depict people on camera; they are not MenoSwap or Lucy output. The page labels the footage accordingly. The clips remain subject to the [Pexels license](https://www.pexels.com/license/) and its [commercial-use guidance](https://help.pexels.com/hc/en-us/articles/360042295214-Can-I-use-the-photos-and-videos-for-a-commercial-project). The user-provided `live-swap-1476.mp4` served as a private motion reference and is not published because usage and likeness rights were not established. Forge Automotive was used as a visual reference for editorial typography, dark media composition, and section pacing; its assets and copy were not reused.

## Run locally

Use Node 24 or later. Run `npm start` in this directory and open http://localhost:4174. No npm dependencies are needed. Run `npm test` for the integration tests. Local records persist in data/launch.sqlite between restarts. For self-hosting set HOST, PORT and PUBLIC_ORIGIN to match the HTTPS reverse proxy, mount data/ on a protected persistent disk, and back it up. Restrict access to the database and its backups. The public origin must be exact for form submission.

From the repo root, use `npm run preview:first-look` (same app, same default port). The main studio app runs separately with `npm run dev` at http://localhost:4173.

## Read and remove submissions

For the local server, run `node leads.mjs list` on the host to read records as newline-delimited JSON. For a verified removal request run `node leads.mjs remove person@example.com`. DATABASE_FILE selects the SQLite file. The CLI refuses to open a missing database. Avoid putting exports in the web root or sharing them publicly. Before contacting the list, verify addresses and process removal requests through the linked MenoCorp Telegram contact.

## Hosted version

The Worker built by npm run build uses a D1 binding named DB. Include the migration in drizzle/ when deploying. In the Sites owner database view, launch_interest contains unique normalized addresses, consent version and join date. launch_feedback stores distinct comments separately. No public read endpoint exists. Local SQLite and hosted D1 are separate datasets. For a verified removal in hosted D1 delete feedback then the interest row using a bound email parameter in one transaction.

PROMPT.md is the reusable design brief adapted from the supplied Lucent prompt.


## Motion and footer (November 2026)
The first-look page uses locally served GSAP and ScrollTrigger (GSAP Standard License,
https://gsap.com/community/standard-license/). The Forge Automotive reference was studied
through its public page and delivered scripts: hero parallax, staggered navigation,
scroll-scrubbed media, text reveals, and its oversized closing CTA informed the motion.
Meno uses its own copy, footage, logo and layout. No Forge assets or code are included.

Native scroll remains available. ScrollTrigger effects are scoped through matchMedia and
revert when reduced motion is enabled. Source videos pause when offscreen, the tab is
hidden, the menu opens, or the user presses Pause videos. The film player remains under
native user controls. Page navigation resets its curtain on pageshow (including bfcache).
The footer offers early access, section navigation, the model, project download, brand
assets, contact/privacy requests and back-to-top navigation.

## Mission, contact and verification
`/mission` explains the product approach; `/contact` saves messages in the D1
`contact_messages` table. Both forms have consent, bounded fields, a hidden honeypot,
and animated pending/success states. Configure Cloudflare Turnstile with the Sites
runtime variables `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY`, both from a widget
created for `menoswap-first-look.sunnymedal.chatgpt.site`. The browser obtains only
the site key from `/api/site-config`; the Worker verifies tokens server-side with
Cloudflare before saving either form. Set both values together. When they are absent,
the forms continue to work without claiming Turnstile protection. After configuration,
verify a successful submission and a missing-token rejection on the live site.

## Collaboration and Studio preview
The first-look page invites product partners and sponsors, linking to `/contact` with
`topic=partnership` or `topic=sponsorship`. Contact preselects the matching topic and
stores it with the message. The Studio walkthrough is modeled on the public Meno
Studio preview at `https://meno-studio-by-menocorp.sunnymedal.chatgpt.site/studio/`:
workspace sidebar, capability tabs, camera preview, effects, prompt and ready state.
Its video remains labeled as unaltered source footage, and the CTA opens the live
preview Studio.

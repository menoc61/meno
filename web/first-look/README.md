# MenoSwap First Look

The standalone marketing site lives inside `web/first-look`. It contains the first-look campaign, mission, model and contact pages. It is separate from the React studio and shares no database or backend runtime with it.

## Run locally

Use Node 24 or later. Copy `.env.example` to `.env` and set `CONTACT_EMAIL` to the address that should receive visitor messages. From this directory run `npm start` and open http://localhost:4174. Run `npm test` for the built Worker and page checks.

From the repository root, `npm run preview:first-look` starts the same site. The main website and studio run separately with `npm run dev` at http://localhost:4173.

The forms open the visitor’s default email app with a prepared draft. The visitor reviews and sends the email; the website does not store or send form contents. If `CONTACT_EMAIL` is empty, the forms explain that email submission has not been configured.

## Deploy

`npm run build` creates the static asset Worker at `dist/server/index.js`. Set the public runtime variable `CONTACT_EMAIL` in the host. There is no SQLite or D1 binding, Drizzle migration, database, or mail provider dependency.

## Media

The page uses locally served GSAP and ScrollTrigger under the GSAP Standard License. Pexels source footage is unaltered and labeled as illustrative, not MenoSwap output. The private `live-swap-1476.mp4` reference is not published because usage and likeness rights were not established. See the root `THIRD_PARTY_NOTICES.md` for asset attribution.

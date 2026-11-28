# Meno · MenoCorp

**Start here: [Démarrer Meno](DEMARRER.md)** — ZIP handoff, local stack, owner account, configuration and test commands. See [production readiness](docs/PRODUCTION-READINESS.md) for the explicit release blockers.

Visual preview: https://meno-studio-by-menocorp.sunnymedal.chatgpt.site

Hosted studio app: append `/studio/` to the hosted preview. The hosted preview is static: Rust services, credentials, accounts and payments run locally. The functional admin is the separate Next.js app at `http://localhost:3001`, not the hosted Site. For local run commands, see [Local apps](#local-apps).

A reference-photo-first creative studio, a marketing website, Meno Control, and a Rust backend. **This is a development build, not a finished signed virtual camera product.**

## What works and what is pending

| Component | Status |
|---|---|
| React/Tauri studio, camera preview, presets, prompt + reference image, mirror, original comparison | Implemented; browser tested with a fake camera |
| Lucy 2.6 realtime via official Decart SDK 0.2.14 | Integrated; requires a temporary token or configured broker; no live Decart session was available for testing |
| Rust capture → mocked HTTP transform → output sink | Integration tested, including slow transform and insufficient credit response |
| Latest-frame backpressure | Single pending frame in Rust; one outstanding frame conversion / binary IPC write in Linux bridge |
| Linux virtual camera | RGB24 negotiation + nonblocking v4l2loopback sink, binary WebRTC-to-Rust bridge implemented; real kernel/device and call-app testing pending |
| Windows / macOS virtual output | Explicit unsupported errors. Signed native components **not implemented** |
| Next.js + shadcn/ui admin | Separate App Router app, encrypted server sessions in Redis, HttpOnly cookies, CSRF checks and server-enforced administrator role; built and integration tested |
| Rust backend | Axum, tonic REST/gRPC, Postgres SQLx compile-checked ledger, Redis auth/rate limits, Stripe verification and checkout |
| Credits | Concurrent reservations, idempotent trusted settlement, verified payment credits, push via WebSocket/gRPC; integration with actual Decart usage **pending** |
| Desktop credentials/history | OS keyring; SQLCipher with random 256-bit key in OS keychain. No plaintext fallback |
| Installers | Build/sign workflows provided. No signed binaries claimed or included |
| Certificate pinning | **Pending**. Standard TLS verification is enabled; production backend mode and release desktop key minting are blocked |
| Updater | Not enabled until an actual verification key and HTTPS endpoint are supplied; no unsigned update channel |

## Product and business surfaces

- **Studio** at `/`: MenoSwap 1.0, reference-photo import with consent, seven edit categories, model-native WebRTC capture, atomic image/prompt updates, local preview, comparison, settings and guided onboarding.
- **Website** at `/landing/`: follows the supplied editorial reference with full-screen looks, a Swiss grid, MenoCorp blue, GSAP/ScrollTrigger motion, interactive comparison, keyboard controls and reduced-motion handling. No artificial loading screen or hidden native cursor.
- **Meno Control** at `http://localhost:3001`: separate **Next.js + shadcn/ui** app with server-rendered protected pages, administrator-only account/credit/licence actions, write-only encrypted provider key, pricing packs, prompt templates and audit log. The studio `/?admin=1` entry opens this console. See `admin/README.md` and `docs/SERVICES.md`; no default password exists.
- **Business plan**: `docs/BUSINESS-PLAN.md`; brand rules: `docs/BRAND.md`; provider rights: `docs/PROVIDER-LICENSING.md`; customer legal drafts: `docs/legal/`.

The customer-facing engine name is **MenoSwap 1.0**. Required provider disclosures remain in legal notices; the product does not claim to own the underlying model.

## Run the studio

Requires Node 24 LTS for build tooling, the Next.js admin and web preview. The backend is Rust. The admin server is outside the video path.

```sh
npm ci
npm run dev
# http://localhost:4173
```

Local demo requests your webcam only after **Start camera**. It applies CSS color filters, not AI. Microphone access is intentionally off. Sample portrait and effect tiles are illustrations; they are not live model output.

For calls, Meno can open WhatsApp contacts/call links and Telegram contacts/call invite links. Contact links open the conversation; start a one-to-one call inside WhatsApp or Telegram. Meno does not capture call audio. Settings can check microphone permission on request and immediately stops the test stream.

Windows and macOS do not have a native Meno virtual-camera driver yet. To share Meno with a call app, install [OBS Studio](https://obsproject.com/download). On Windows, add Meno with **Window Capture**. On macOS, add **macOS Screen Capture** and grant OBS Screen Recording permission if prompted. Then click **Start Virtual Camera** in OBS and select **OBS Virtual Camera** in WhatsApp Desktop or Telegram Desktop video settings. If OBS does not show the start button, follow its [Virtual Camera troubleshooting guide](https://obsproject.com/kb/virtual-camera-troubleshooting). Choose the microphone in WhatsApp or Telegram; Meno and OBS Virtual Camera send video only. The optional [DroidCam OBS plugin](https://droidcam.app/obs/) and phone app bring phone video into OBS before OBS publishes the final scene.

If WhatsApp Desktop does not list OBS Virtual Camera on Windows, Dev47's separate [DroidCam Virtual Output](https://obsproject.com/forum/resources/droidcam-virtual-output.1580/) plugin is an alternative. It requires both the OBS plugin and a separate signed Windows camera driver; it is optional, needs OS approval, and is distinct from the [DroidCam OBS source plugin](https://droidcam.app/obs/), which only brings a phone camera into OBS. Review the driver requirements before installing.

To evaluate cloud processing: select **MenoSwap 1.0**, open Settings, enter a **short-lived Decart client token** in the evaluation session-token field, and start. The token is held only in memory. Never put a permanent Decart API key in that field. Image/prompt changes are applied with **Apply look**. Fast mode requests the SDK's higher-compute tier, described by Decart as 2× standard billing. Check current pricing in your Decart account.

**Cloud video is transmitted directly from the webview to Decart using WebRTC/LiveKit.** No video passes through the Rust REST API. SDK telemetry is disabled and fonts/images are bundled locally. Decart service data handling remains governed by its policies. SDK error messages are not logged to prevent token leakage.

## Local apps

| App | Command | URL |
|---|---|---|
| Studio (main app) | `npm run dev` | http://localhost:4173 |
| First-look marketing site | `npm run preview:first-look` | http://localhost:4174 |

`npm run preview` serves the built studio app on http://localhost:4175 (use after `npm run build`).

## Run the Rust backend

For the complete local stack and generated secrets, use `npm run setup` then `npm run stack -- up` and `npm run owner`. The commands below are an alternative data-only developer setup. Do not run the two profiles against the same volumes or ports.

Requires stable Rust, Docker or local PostgreSQL 17 and Redis 7. On Linux keyring compilation uses vendored DBus; it still requires a running unlocked Secret Service at runtime for the desktop cache.

```sh
docker compose -p meno-dev -f compose.data.yaml up -d
export DATABASE_URL=postgres://postgres:meno_dev_only@127.0.0.1:54329/meno
export REDIS_URL=redis://127.0.0.1:56379
export JWT_SECRET="$(openssl rand -hex 32)"
cargo run -p meno-backend
```

Migrations run automatically. REST binds to **127.0.0.1:4318**, gRPC to **127.0.0.1:4319**. These listeners are development-only and unencrypted on loopback. `MENO_ENV=production` deliberately refuses to start until the remaining security/provider integration work is finished. PostgreSQL pool: minimum 2, maximum 16, 3-second acquire/statement timeout, 2-second lock timeout. These are initial measured-development settings, not a universal production recommendation.

The optional personal token broker uses the same Rust backend:

```sh
export MENO_LOCAL_TOKEN_BROKER=1
# Obtain DECART_API_KEY through your secret manager or a shell read; do not commit it.
read -rs DECART_API_KEY; export DECART_API_KEY
cargo run -p meno-backend
```

The broker accepts only the Vite origin `http://localhost:4173`, caps minting at four per minute, and mints 60-second Lucy-only tokens with a 120-second maximum session duration. It is a **personal development broker**, not a hosted multi-user authorization service. Vite proxies `/api` to Rust. Desktop development can instead mint through Rust after a permanent key is saved in the OS keychain. Release desktop minting is blocked pending certificate pin provisioning; temporary client tokens remain usable for evaluation.

### Backend API

- `POST /api/v1/auth/register` / `login`: `{email,password}` → JWT access token + refresh token. Passwords: Argon2id on bounded blocking workers. No free credits on registration.
- `POST /api/v1/auth/logout`: `{refresh_token}` atomically revokes the refresh token; repeat logout is harmless. Access JWTs expire after 15 minutes; suspension is checked server-side.
- `POST /api/v1/auth/refresh`: `{refresh_token}`. Redis stores only hashed refresh keys and atomically consumes them using GETDEL.
- `GET /api/v1/balance`: Bearer auth → `{available,reserved,version}`.
- `GET /api/v1/balance/stream`: authenticated WebSocket; initial snapshot and committed changes only. Native clients can set Bearer headers; browser callers should use gRPC through the native shell or a future authenticated cookie adapter, never query-string tokens.
- `POST /api/v1/reservations`: Bearer auth, `Idempotency-Key`, `{model:"lucy-2.6",seconds:30,fast:false}`.
- `GET /api/v1/reservations/{id}`: ownership checked.
- `POST /api/v1/purchases`: Bearer auth + `Idempotency-Key`. A selected server-priced pack (`{pack_id:"creator"}`): proposed $15/500, $39/1500, $99/4000. Real Stripe keys are rejected in this preview. Requires `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, and a public HTTPS origin in `MENO_PUBLIC_ORIGIN`. Checkout returns through `/billing/success` or `/billing/cancel`. Credit only becomes available after a verified webhook.
- `POST /api/v1/stripe/webhook`: raw HMAC-SHA256 signature, 300-second timestamp tolerance; credits only a paid matching checkout, matching amount/currency. Event and purchase transition both idempotent. Requires `STRIPE_WEBHOOK_SECRET` and accepts Stripe test events only.
- `GET /api/v1/admin/accounts?q=&limit=&cursor=`: admin-only case-insensitive email-prefix search with opaque keyset pagination. `limit` defaults to 25 and is capped at 100; the cursor is returned as `next_cursor`. Meno Control forwards the same filters through its authenticated BFF. A pattern-operator index keeps account lookup indexable, and the browser loads one page at a time.
- tonic `meno.v1.Studio`: GetBalance, WatchBalance, Reserve. Schema: `shared/proto/meno.proto`.

REST and gRPC use the same ledger implementation. Redis provides an atomic sliding-window rate limiter and refresh-session store. **Postgres is the balance authority**; Redis is intentionally not used for potentially stale authorization balances. A shared PostgreSQL LISTEN connection broadcasts committed wallet changes to bounded streams; each push fetches the authoritative version. A production durable changefeed/outbox and reconnect snapshot reconciliation remain necessary across listener outages.

`ledger::settle` is trusted-server code, not a public endpoint. A client cannot claim zero usage to refund itself. Reserve/settle lock the wallet before its reservation; reservation uses one SQL function call to reduce database round trips; no external network call runs inside a ledger transaction. Reservations remain reserved across crashes until a trusted reconciler settles them. A Decart usage reconciliation contract is still required before connecting Meno credit billing to streamed video. The current Lucy UI bills the supplied Decart account directly and does not invent a Meno wallet balance.

## Desktop builds

```sh
npm ci
npm run desktop
# Build native bundles:
npm run tauri -- build
```

The Tauri app is in `tauri-app/`, isolated from the portable Rust workspace so backend/core tests do not require GUI libraries. It uses the OS webview; React is a control surface. SDK/LiveKit and frame workers load on demand. All camera/network/driver work runs outside React rendering. Native SQLCipher/keychain/driver calls run on blocking workers. Cold-start and live end-to-end latency need measurement on target hardware.

### Linux

Debian/Ubuntu dependencies:

```sh
sudo apt install build-essential pkg-config libwebkit2gtk-4.1-dev libxdo-dev librsvg2-dev libssl-dev libdbus-1-dev libv4l-dev libayatana-appindicator3-dev patchelf
```

A running graphical session, camera permissions, Secret Service/keyring, and PipeWire/portal configuration may be necessary. Build `.deb` and `.AppImage` with Tauri. AppImage needs the host's supported Linux ABI and WebKit/system libraries; it does not include a kernel module.

**Administrator step, performed by the user:**

```sh
sudo apt install v4l2loopback-dkms v4l2loopback-utils
sudo modprobe v4l2loopback video_nr=10 card_label="Meno Virtual Camera" exclusive_caps=1
```

Secure Boot may require signing/enrolling the DKMS module. Meno never runs modprobe or elevates itself. Grant your user write access via your distribution's normal video-device policy (do not chmod the device world-writable).

First prove Rust synthetic output:

```sh
cargo run -p meno-demo -- --device /dev/video10
```

This emits a 640×480 RGB24 animated test pattern for three seconds. Then start a studio camera session, open **Set up virtual camera**, enter `/dev/video10`, and enable Linux output. In your call app choose **Meno Virtual Camera**. Driver capability is checked and RGB24 configured through ioctl. Camera apps may negotiate formats differently; test OBS/Zoom/Meet/Teams/Discord before calling this compatible. No real v4l2loopback device was available in this build environment.

The compatibility bridge reads decoded WebRTC video into an OffscreenCanvas worker and sends binary RGBA IPC to Rust for RGB24 conversion. At most one frame is in flight. **This is not zero-copy** and introduces readback/copy cost; a native GPU texture / platform shared-surface bridge is the next latency optimization. Preview mirror/CSS local filters are display-only; the virtual sink reads the underlying video. Prompt bypass switches preview to the original camera; cloud billing continues until Stop.

### macOS

Install Xcode command line tools. Build on macOS using an Apple Developer team. `Info.plist` includes camera usage and entitlements include camera/network/JIT. WebRTC support and permission behavior must be validated in WKWebView.

A modern **CoreMediaIO Camera Extension** is required, with its own native system-extension target, IPC contract, provisioning, entitlements and user approval. Legacy DAL plugins and Camera Extensions are distinct approaches. No extension is included yet. Signing the app does not create a virtual camera. Notarized `.dmg` requires the Apple signing/notarization secrets described in the release workflow.

### Windows

Install MSVC Build Tools, Rust's MSVC toolchain, Node and WebView2 (Tauri can bootstrap WebView2). Run `npm run build:msi` on Windows to build the installer at `tauri-app/target/release/bundle/msi/`. The MSI is unsigned unless Windows signing credentials are configured. A single installer per OS/architecture is the goal; one binary cannot install on every OS. Native virtual output is still absent: choose a Windows 11 Media Foundation virtual camera component or a signed driver/DirectShow approach after validating required OS support. Any driver installer needs its own certificate, OS approval and narrowly scoped elevation.

## Tests and measurements

```sh
# Compile SQL queries against a migrated database, run concurrent ledger tests:
DATABASE_URL=postgres://postgres:meno_dev_only@127.0.0.1:54329/meno cargo test --workspace
# Build without a database using checked-in SQLx query metadata:
SQLX_OFFLINE=true cargo check --workspace
# Update query metadata after migrations/query edits:
mkdir -p .sqlx
SQLX_OFFLINE_DIR="$PWD/.sqlx" DATABASE_URL=... cargo test -p meno-backend --no-run
# Camera feature requires native capture dependencies:
cargo check -p meno-core --features camera
npm run build
# Full browser suite: build admin/backend first and use a dedicated test DB.
# Set DATABASE_URL, REDIS_URL and MENO_TEST_DB_CONTAINER.
npm run admin:build
npm --prefix admin test
cargo build --locked -p meno-backend --bin meno-backend
npm run test:integration
# UI-only alternative: start Vite, then npx playwright test (3 service tests skip).
```

The Playwright configuration uses its managed Chromium by default. Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to a system Chrome/Edge path when needed. The integration runner allocates free loopback ports for the API, admin, gRPC and studio preview; optional `MENO_TEST_API_PORT`, `MENO_TEST_ADMIN_PORT`, `MENO_TEST_GRPC_PORT` and `MENO_TEST_WEB_PORT` values can pin them. It can run alongside the normal development stack. Use a dedicated PostgreSQL test database and Redis service because scenarios create accounts and exercise payments. On Windows the runner detects installed Chrome or Edge when no browser path is supplied. Tests cover camera cleanup, UI state, prompt selection, no localStorage credential persistence, narrow-screen layout, slow mocked HTTP transforms, frame validation, payment exhaustion, concurrent credit reservations, idempotency conflicts, settlement/refund, webhook HMAC tampering/replay rejection and duplicate credits.

See `docs/VALIDATION.md` for measurements and limitations. Measured RTT is never labelled model end-to-end latency. UI displays SDK glass-to-glass data only when present. Initial targets for validation: **≤250 ms steady-state glass-to-glass at model-native resolution**, **<2 seconds cold start to usable UI** on a recent desktop. These are engineering targets, not observed live service promises. Fast mode costs more and network RTT/model compute remain outside Meno's control.

## Architecture decisions

- **Tauri over egui/iced:** preserves the polished interface and the official browser WebRTC SDK, reuses OS webviews, avoids a bundled Chromium runtime. A pure Rust media engine needs Decart signaling/LiveKit protocol validation and is not claimed in this version. User approved the temporary official-SDK path.
- **Axum over actix-web:** integrates directly with Tokio, Tower and tonic, reducing adapter/runtime complexity. Framework microbenchmarks do not dominate ledger row contention or remote inference.
- **WebRTC over per-frame HTTP:** official low-latency transport; the HTTP RGB client is an explicitly proposed/mock protocol for exercising Rust backpressure, not an assertion about the Lucy API.
- **Shared Bytes + latest-frame mailbox:** cheap ownership transfers in Rust, bounded memory and deliberate frame drops. Actual network/codec/readback boundaries can copy data; “zero-copy everywhere” is not claimed.
- **Postgres locks + uniqueness:** correct balances and idempotency before speculative caching. SQLx macros verify hand-written queries against migrations; metadata supports offline compilation.
- **gRPC streaming for controls, no video proxy:** protobuf avoids JSON on native control paths; control messages are infrequent, so this is not expected to materially reduce remote inference latency.
- **No apalis yet:** no durable transform jobs are dispatched. Ledger records are durable; crash reconciliation must be implemented before commercial operation.

## Signing, updates and production gates

CI compiles/tests source. The release workflow is manual and requires secrets; it must fail if required signing material is absent, rather than label an unsigned artifact as signed. Windows Authenticode, macOS notarization and updater signing are separate mechanisms. Do not commit PFX/P12 files, keys, tokens or database credentials. The full local stack generates random secrets; the separate data-only test profile uses known local fixtures. Neither is an Internet production deployment.

Pending production requirements: provider/backend certificate pins with rotation, signed updater endpoint and public key, OS native camera components, actual Decart usage settlement/reconciliation, durable push recovery, distributed authentication abuse controls, production TLS for REST/gRPC/Postgres/Redis, deployment/observability and hardware/network profiling. None can be replaced by an invented latency result or fake driver status.

Generated effect sheet: original project illustration, served locally and cropped with CSS without altering the source. Local camera demo effects are CSS filters; cloud edits require actual model access. Test portrait source: https://images.unsplash.com/photo-1506794778202-cad84cf45f1d. See THIRD_PARTY_NOTICES.md.

The [3D and interactive component guide](docs/MOTION-COMPONENTS.md) covers the portrait deck, studio tools, and Stripe review flow.

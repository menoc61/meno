# Meno service and credential inventory

| Service | Purpose | Provisioning / storage | Preview state |
|---|---|---|---|
| Axum + tonic backend | Auth, credit ledger, API controls, Stripe hooks, admin | Rust executable, private deployment | Runs locally; production startup gated |
| Next.js + shadcn/ui admin | Server-rendered protected console, BFF token isolation | `MENO_API_ORIGIN`, `MENO_ADMIN_ORIGIN`, `MENO_ADMIN_SESSION_KEY`, `REDIS_URL` | Standalone build + 3 real-service browser scenarios verified |
| PostgreSQL 17 | Users, ledger, purchases, licence seats, encrypted secrets, templates, audit | `DATABASE_URL`, managed backups and TLS in production | Compose / SQLx migrations |
| Redis 7 | Hashed refresh sessions and atomic sliding-window rate limiting | `REDIS_URL`; private network + TLS/auth in production | Compose |
| Video processing provider | MenoSwap cloud transformations | Admin writes encrypted key; backend decrypts just in time | SDK integrated; live credentials not supplied |
| Stripe | Hosted test checkout and signed webhook | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `MENO_PUBLIC_ORIGIN` in secret manager | Real keys rejected; no charges made |
| Secret encryption | AES-256-GCM provider credential storage | `MENO_SECRETS_MASTER_KEY`: 32 random bytes encoded as 64 hex characters | Required before admin key storage |
| Licence signing | Ed25519 device-bound 24-hour licence envelopes | `MENO_LICENSE_SIGNING_KEY`: 32-byte seed in server secret manager | Development support |
| Licence verification | Desktop verifies signed licence and device/expiry | `MENO_LICENSE_PUBLIC_KEY`: base64url 32-byte public key at desktop compile time | Needs actual release key provisioning |
| OS keychain | Desktop access/refresh tokens, cache key, licence, installation ID | Keychain / Credential Manager / Secret Service | No plaintext fallback |
| SQLCipher | Encrypted local job history | Random cache key only in OS keychain | Native source support; GUI runtime test pending |
| Windows signing | App Authenticode + separate camera component requirements | PFX/managed signing service, CI secrets | Not supplied |
| Apple signing/notarization | App + separate Camera Extension | Apple Developer team and CI secrets | Not supplied |
| Signed updater | Verified app updates | Tauri updater signing secret and public trust key | Channel disabled pending provisioning |
| Domain + support mailbox | Brand, customer help, rights requests | MenoCorp-controlled domain/mail provider | Not provisioned; no fake contact details |
| Transactional email | Verification, password reset, receipts/support | Future provider adapter + DNS authentication | Not implemented; no messages sent |
| Error reporting/metrics | Operations and performance | Redacted self-hosted metrics; user telemetry opt-in only | No user telemetry enabled |

## First administrator

For the full local Compose stack run `npm run owner`; it prompts for credentials without writing the password. For an existing account, create/identify it through the development API. On the trusted deployment console, promote only the intended account:

```sql
UPDATE users SET role='admin' WHERE email='the-real-owner@example.com';
```

There is no default admin password and no public self-promotion route. Replace the example email; do not run blindly. Before production add administrator MFA, scoped roles and recovery procedures. Authentication has a bounded Argon2 worker pool and an initial global anti-abuse cap; edge per-IP controls and password-reset/email-verification flows are still needed.

Open the separate Next.js admin at `http://localhost:3001`. Sign in as the promoted account. Integrations accepts a replacement video API key only when the server master key is configured. The browser never retrieves the old key. AES-GCM ciphertext, nonce, rotation actor/time and a key-free audit event are stored in a single transaction. Keep backups of the encryption key in the secret manager; losing it loses access to stored credentials. A rotation migration is required to replace the master encryption key.

Admin browser sessions use an opaque HttpOnly/SameSite=Strict cookie. Rust access/refresh tokens are AES-GCM encrypted in Redis with the separate `MENO_ADMIN_SESSION_KEY` (64 hex characters); the browser cannot read them. The admin never receives the provider encryption master or licence private key in the Compose environment. See `admin/README.md` for origin/HTTPS and session boundaries.

## Developer environment

Use `.env.example` as a variable inventory, not as production secrets. The backend reads environment variables; it does not automatically load an `.env` file. Inject secrets with your shell/secret manager. Never use `VITE_` for a server API key or signing secret. Example random key generation: `openssl rand -hex 32`. Do not paste generated keys in chat, commit them or print them in CI.

The hosted Site is a **static visual preview**. It does not expose this local Rust API, databases or credentials. Account/admin UI there cannot reach a production business backend. A real deployment needs Rust service hosting, TLS, the actual domain and a configured native backend transport; Cloudflare static hosting alone does not run this Rust server.

## Local handoff

`npm run setup` generates independent random server secrets in `.local/meno.env`; preserve that file securely and never add it to source control. `npm run stack -- up` starts the full local stack. `compose.data.yaml` is a separate data-only developer fixture. Never share volumes or apply fixture credentials to an existing full-stack database. The backend and admin do not auto-load `.env` files.

## Runbooks still required for launch

- Rotate provider credentials and revoke outstanding application sessions.
- Reconcile reserved credit after disconnects, crashes and provider failures.
- Process Stripe refunds/disputes and adjust credit liability safely.
- Restore PostgreSQL and recover encrypted credentials from a tested backup.
- Recover an administrator and audit privilege changes.
- Sign/ship/revoke updater releases and OS camera components.
- Handle customer deletion/export requests and likeness-abuse reports.

These are operating requirements, not claims that the preview already implements them.

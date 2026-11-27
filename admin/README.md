# Meno Control — Next.js + shadcn/ui

Separate server-rendered admin application using Next.js 16 App Router and actual shadcn registry components (Radix, Tailwind). It consumes the Rust API; it does not connect directly to the financial database.

## Start

```sh
npm ci
npm run build
# Inject environment variables from .env.example via your secret manager.
npm start
```

The standalone build is packed with its static assets. Default bind: 127.0.0.1:3001. Docker sets a private-container bind. No Google font fetch is needed for a build.

## Security boundaries

- Browser cookie: opaque random session ID, HttpOnly, SameSite=Strict, 8-hour lifetime; Secure and __Host- prefix in production.
- Rust access/refresh tokens: encrypted with AES-256-GCM in Redis. Only the Node server handles them. No browser localStorage token and no JWT response to the login client.
- Mutating BFF routes enforce the configured Origin and JSON body limits. Every route checks the administrator against the Rust API; hiding a menu is never the permission boundary.
- Catch-all BFF routes use an explicit method/path allowlist. User input cannot choose an arbitrary upstream host.
- Refresh uses a short distributed Redis lock to avoid consuming a rotating refresh token twice across concurrent requests.
- Logout deletes the server session, expires the cookie and requests backend refresh-token revocation.
- CSP nonces, frame denial, no-store responses, referrer protection and restricted permissions are included. System secrets and licence private keys are not returned or editable here.

`MENO_LOCAL_EVALUATION=1` permits HTTP only for local testing; it must never be used to bypass HTTPS in a real deployment. Without it production requires HTTPS API/admin origins. The encryption key is mandatory; no plaintext session fallback exists.

## Pages

Overview, accounts/credits/licence/suspension, encrypted video credential rotation, credit pack pricing, prompt template management and audit events. Tables explicitly show the current 100-record limit. A production operator still needs MFA/identity policy, backup/restore, provider and payment credentials and complete release acceptance; this README does not certify the whole desktop/video product.

## Tests

`npm test` tests authenticated session encryption and input validation. The repository scenario `tests/control-next.spec.ts` runs against the real local Rust/Postgres/Redis stack and checks anonymous/regular-user denial, CSRF rejection, HttpOnly cookies, no browser token storage, key rotation, credit adjustment, audit, logout and mobile layout.
